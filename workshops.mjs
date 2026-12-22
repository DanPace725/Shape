import { createHash, randomUUID } from "node:crypto";
import pilot from "./pilot-results.js";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const hash = code => createHash("sha256").update(code).digest("hex");
const summaryFields = `p.id, p.participant_name AS "participantName", p.answered,
    p.revision, p.source, p.version, p.updated_at AS "updatedAt"`;
const rosterFields = `${summaryFields},
    jsonb_path_exists(p.categories, '$[*].families[*].score ? (@.type() == "number")') AS "hasScores"`;
const rosterPdfAccess = `jsonb_array_length(p.categories) > 0
    AND ($4 OR ($3 AND (p.user_id IS NULL OR p.help_requested)))`;

export class WorkshopError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function requireValue(condition, status, message) {
    if (!condition) throw new WorkshopError(status, message);
}

function validParticipantName(name) {
    const trimmed = typeof name === "string" && name.trim();
    requireValue(trimmed && trimmed.length <= 80 && !/[\u0000-\u001f]/.test(trimmed),
        400, "Enter a participant name of up to 80 characters.");
    return trimmed;
}

function publicWorkshop({ id, churchName, title }) {
    return { id, churchName, title };
}

function leaderSummary(categories) {
    return categories.map(({ name, average, coverage, families }) => ({
        name, average, coverage,
        families: families.map(family => ({ name: family.name, score: family.score, coverage: family.coverage }))
    }));
}

async function findInvite(db, code) {
    requireValue(typeof code === "string" && uuid.test(code), 404, "This workshop link is unavailable.");
    const { rows } = await db.query(`SELECT id, church_name AS "churchName", title
        FROM public.shape_workshops WHERE invite_code = $1 AND accepting`, [code]);
    requireValue(rows.length, 404, "This workshop link is unavailable.");
    return rows[0];
}

export async function saveWorkshopResult(db, userId, workshop, participantName, version, categories, answers) {
    requireValue(workshop && typeof workshop.shared === "boolean" &&
        (workshop.previousRevision === null || (typeof workshop.previousRevision === "string" && uuid.test(workshop.previousRevision))),
    400, "Choose how to save your workshop results.");
    requireValue(answers.size > 0, 400, "Enter at least one answer to save workshop results.");
    requireValue(participantName, 400, "Enter your name before saving workshop results.");
    const { id } = await findInvite(db, workshop.code);
    const help = workshop.shared && workshop.help === true;
    const { rows } = await db.query(`INSERT INTO public.shape_workshop_participants AS p
            (workshop_id, user_id, participant_name, shared, source, categories, version, answered, help_requested, answers)
        VALUES ($1, $2, $3, $4, 'member', $5, $6, $7, $8, $9)
        ON CONFLICT (workshop_id, user_id) DO UPDATE SET participant_name = EXCLUDED.participant_name,
            shared = EXCLUDED.shared, categories = EXCLUDED.categories, version = EXCLUDED.version,
            answered = EXCLUDED.answered, help_requested = EXCLUDED.help_requested, answers = EXCLUDED.answers,
            revision = gen_random_uuid(), updated_at = now()
        WHERE p.source = 'member' AND p.version <= EXCLUDED.version AND p.revision = $10::uuid
        RETURNING id, revision`,
    [id, userId, participantName, workshop.shared, JSON.stringify(categories), version, answers.size,
        help, help ? JSON.stringify(Object.fromEntries(answers)) : null, workshop.previousRevision]);
    requireValue(rows.length, 409, "Your workshop record or sharing choice changed. Check your profile before saving again.");
    return { id, resultId: rows[0].id, revision: rows[0].revision, shared: workshop.shared, help };
}

function answersFrom(input) {
    requireValue(input && typeof input === "object" && !Array.isArray(input), 400, "The responses could not be read.");
    const answers = new Map();
    for (const [key, value] of Object.entries(input)) {
        const type = /^q[1-9]\d*$/.test(key) ? pilot.itemTypes.get(Number(key.slice(1))) : undefined;
        requireValue(type && pilot.choices[type].some(([choice]) => choice === value), 400, "One response was invalid.");
        answers.set(key, value);
    }
    return answers;
}

async function staffRole(db, workshopId, allowed) {
    requireValue(uuid.test(workshopId), 404, "Workshop unavailable.");
    const { rows } = await db.query("SELECT public.shape_workshop_role($1) AS role", [workshopId]);
    const role = rows[0]?.role;
    requireValue(allowed.includes(role), 403, "Your profile doesn’t have access to this workshop action.");
    return role;
}

const staff = ["owner", "leader", "helper"];
const helpers = ["owner", "helper"];

export function registerWorkshops(app, pool, withProfile) {
    function respond(handler) {
        return async c => {
            try {
                return c.json(await handler(c));
            } catch (error) {
                if (error instanceof WorkshopError) return c.json({ error: error.message }, error.status);
                throw error;
            }
        };
    }

    function member(handler) {
        return respond(async c => {
            const userId = c.get("userId");
            let data;
            if (c.req.method === "POST") {
                data = await c.req.json().catch(() => null);
                requireValue(data && typeof data === "object" && !Array.isArray(data), 400, "The request could not be read.");
            }
            return withProfile(userId, db => handler(db, userId, c.req.param(), data));
        });
    }

    app.get("/api/workshop-invite/:code", respond(async c => publicWorkshop(await findInvite(pool, c.req.param("code")))));

    app.get("/api/profile/workshops", member(async (db, userId) => {
        const { rows: managed } = await db.query(`SELECT w.id, w.church_name AS "churchName", w.title,
                w.invite_code AS "inviteCode", w.accepting, public.shape_workshop_role(w.id) AS role
            FROM public.shape_workshops w WHERE public.shape_workshop_role(w.id) IS NOT NULL ORDER BY w.title`);
        const { rows: joined } = await db.query(`SELECT p.id, p.workshop_id AS "workshopId", w.title,
                w.church_name AS "churchName", p.shared, p.help_requested AS help, p.revision
            FROM public.shape_workshop_participants p JOIN public.shape_workshops w ON w.id = p.workshop_id
            WHERE p.user_id = $1 ORDER BY p.updated_at DESC`, [userId]);
        return { managed, joined };
    }));

    app.get("/api/profile/workshops/mine/:id", member(async (db, userId, { id }) => {
        requireValue(uuid.test(id), 404, "Workshop result unavailable.");
        const { rows } = await db.query(`SELECT ${summaryFields}, p.categories, p.shared
            FROM public.shape_workshop_participants p WHERE p.id = $1 AND p.user_id = $2`, [id, userId]);
        requireValue(rows.length, 404, "Workshop result unavailable.");
        return { result: rows[0] };
    }));

    app.post("/api/profile/workshops/share-saved", member(async (db, userId, _params, { code, participantName, shared }) => {
        requireValue(shared === true, 400, "Confirm that you want to share your saved results.");
        const name = validParticipantName(participantName);
        const { id } = await findInvite(db, code);
        const { rows: [saved] } = await db.query(`SELECT version, categories, updated_at,
                (SELECT count(*)::int FROM jsonb_object_keys(answers) AS question(key)
                    WHERE question.key ~ '^q[1-9][0-9]*$') AS answered
            FROM public.shape_results WHERE user_id = $1`, [userId]);
        requireValue(saved, 404, "Save results to your profile before sharing them.");
        const categories = pilot.regroupSavedCategories(saved.categories, saved.version);
        const { rows } = await db.query(`INSERT INTO public.shape_workshop_participants
                (workshop_id, user_id, participant_name, shared, source, categories, version, answered, updated_at)
            VALUES ($1, $2, $3, true, 'member', $4, $5, $6, $7)
            ON CONFLICT (workshop_id, user_id) DO NOTHING
            RETURNING id, revision`, [id, userId, name, JSON.stringify(categories), saved.version, saved.answered, saved.updated_at]);
        requireValue(rows.length, 409, "You already have a result for this workshop. Open Workshop results in your profile to manage its sharing.");
        return { id, resultId: rows[0].id, revision: rows[0].revision, shared: true, help: false };
    }));

    app.post("/api/profile/workshops/mine/:id/sharing", member(async (db, userId, { id }, { shared, stopHelp, revision }) => {
        requireValue(uuid.test(id) && typeof shared === "boolean" && typeof revision === "string" && uuid.test(revision),
            400, "Choose a sharing setting from your current profile.");
        const { rowCount } = await db.query(`UPDATE public.shape_workshop_participants SET shared = $1,
            help_requested = help_requested AND $1 AND NOT $4,
            answers = CASE WHEN source = 'member' AND (NOT $1 OR $4) THEN NULL ELSE answers END,
            revision = gen_random_uuid()
            WHERE id = $2 AND user_id = $3 AND revision = $5`, [shared, id, userId, stopHelp === true, revision]);
        requireValue(rowCount, 409, "This workshop record changed. Reopen your profile before updating sharing.");
        return { shared };
    }));

    app.post("/api/profile/workshops/claim", member(async (db, userId, _params, { code, shared }) => {
        requireValue(typeof code === "string" && uuid.test(code) && typeof shared === "boolean", 400, "Enter the claim code and choose how to save.");
        await db.query("SELECT set_config('shape.claim_hash', $1, true)", [hash(code.toLowerCase())]);
        const { rows } = await db.query(`SELECT id, workshop_id FROM public.shape_workshop_participants
            WHERE claim_hash = current_setting('shape.claim_hash') AND claim_expires_at > now() AND user_id IS NULL FOR UPDATE`);
        requireValue(rows.length, 404, "This claim code has expired or is unavailable.");
        const { id, workshop_id: workshopId } = rows[0];
        const existing = await db.query(`SELECT id FROM public.shape_workshop_participants
            WHERE workshop_id = $1 AND user_id = $2`, [workshopId, userId]);
        requireValue(!existing.rowCount, 409, "You already have a result saved for this workshop.");
        try {
            await db.query(`UPDATE public.shape_workshop_participants SET user_id = $1, shared = $2,
                claim_hash = NULL, claim_expires_at = NULL, revision = gen_random_uuid() WHERE id = $3`, [userId, shared, id]);
        } catch (error) {
            if (error.code === "23505") throw new WorkshopError(409, "You already have a result saved for this workshop.");
            throw error;
        }
        return { id };
    }));

    app.get("/api/profile/workshops/:workshopId/roster", member(async (db, _userId, { workshopId }) => {
        const role = await staffRole(db, workshopId, staff);
        const { rows } = await db.query(`SELECT ${rosterFields},
                p.source = 'assisted' AND p.user_id IS NULL AS "paperIntake", p.help_requested AS help
            FROM public.shape_workshop_participants p WHERE p.workshop_id = $1 AND p.shared
            ORDER BY p.participant_name, p.id`, [workshopId]);
        return { role, participants: rows };
    }));

    app.post("/api/profile/workshops/:workshopId/link-saved", member(async (db, _userId, { workshopId }, { email, participantName }) => {
        await staffRole(db, workshopId, ["owner"]);
        const accountEmail = typeof email === "string" && email.trim();
        requireValue(accountEmail && accountEmail.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(accountEmail),
            400, "Enter the email the member used to sign in.");
        const name = participantName === undefined || participantName === "" ? null : validParticipantName(participantName);
        const { rows: [{ outcome, participant_id: id }] } = await db.query(
            "SELECT outcome, participant_id FROM public.shape_link_saved_result($1, $2, $3)", [workshopId, accountEmail, name]);
        const errors = {
            "no-account": [404, "No SHAPE account matches that email."],
            "ambiguous-account": [409, "More than one account matches that email. Verify which account belongs to the member."],
            "no-result": [404, "This account has no saved assessment."],
            "need-name": [400, "Enter the member’s name for the workshop roster."],
            unavailable: [409, "This account has a workshop record with a sharing setting that can’t be changed here."]
        };
        if (errors[outcome]) throw new WorkshopError(...errors[outcome]);
        return { id, alreadyLinked: outcome === "already-linked" };
    }));

    app.get("/api/profile/workshops/:workshopId/roster/:id", member(async (db, _userId, { workshopId, id }) => {
        const role = await staffRole(db, workshopId, staff);
        requireValue(uuid.test(id), 404, "Participant unavailable.");
        const canHelp = helpers.includes(role);
        const { rows } = await db.query(`SELECT ${rosterFields}, p.categories,
                CASE WHEN $3 AND (p.user_id IS NULL OR p.help_requested) THEN p.answers END AS answers,
                (${rosterPdfAccess}) AS "canExportPdf",
                p.source = 'assisted' AND p.user_id IS NULL AS "canClaim"
            FROM public.shape_workshop_participants p WHERE p.workshop_id = $1 AND p.id = $2 AND p.shared`,
        [workshopId, id, canHelp, role === "owner"]);
        requireValue(rows.length, 404, "Participant unavailable.");
        const result = rows[0];
        result.categories = leaderSummary(result.categories);
        if (result.answers) {
            const { rows: edits } = await db.query(`SELECT actor_user_id AS "actorId", changed_at AS "changedAt"
                FROM public.shape_workshop_edits WHERE participant_id = $1 ORDER BY changed_at DESC`, [id]);
            result.edits = edits;
        }
        return { result };
    }));

    app.get("/api/profile/workshops/:workshopId/roster/:id/pdf", member(async (db, _userId, { workshopId, id }) => {
        const role = await staffRole(db, workshopId, staff);
        requireValue(uuid.test(id), 404, "Participant unavailable.");
        const { rows: [result] } = await db.query(`SELECT p.participant_name AS "participantName", p.version, p.categories
            FROM public.shape_workshop_participants p
            WHERE p.workshop_id = $1 AND p.id = $2 AND p.shared
                AND ${rosterPdfAccess}`, [workshopId, id, helpers.includes(role), role === "owner"]);
        requireValue(result, 404, "The full results PDF is unavailable for this participant.");
        return { result: { ...result, categories: pilot.regroupSavedCategories(result.categories, result.version) } };
    }));

    app.post("/api/profile/workshops/:workshopId/roster", member(async (db, _userId, { workshopId }, data) => {
        await staffRole(db, workshopId, helpers);
        const name = validParticipantName(data.participantName);
        requireValue(data.shared === true, 400, "Confirm that the participant agreed to share the results.");
        const { rows } = await db.query(`INSERT INTO public.shape_workshop_participants
            (workshop_id, participant_name, shared, source, answers, version)
            VALUES ($1, $2, true, 'assisted', '{}', $3) RETURNING id`, [workshopId, name, pilot.scoringVersion]);
        return rows[0];
    }));

    app.post("/api/profile/workshops/:workshopId/roster/:id/answers", member(async (db, userId, { workshopId, id }, data) => {
        await staffRole(db, workshopId, helpers);
        requireValue(uuid.test(id) && typeof data.revision === "string" && uuid.test(data.revision), 400, "Reload the participant before editing.");
        const answers = answersFrom(data.answers);
        const { rows } = await db.query(`SELECT answers, revision, version FROM public.shape_workshop_participants
            WHERE workshop_id = $1 AND id = $2 AND shared
            AND ((source = 'assisted' AND user_id IS NULL) OR help_requested) FOR UPDATE`, [workshopId, id]);
        requireValue(rows.length, 404, "This submission isn’t open for assisted entry.");
        const current = rows[0];
        requireValue(current.revision === data.revision, 409, "This submission changed. Reopen it before saving corrections.");
        requireValue(current.version === pilot.scoringVersion, 409, "This paper result uses another scoring version.");
        await db.query(`INSERT INTO public.shape_workshop_edits (participant_id, revision, actor_user_id, previous_answers)
            VALUES ($1, $2, $3, $4)`, [id, current.revision, userId, JSON.stringify(current.answers)]);
        const categories = pilot.calculateCategories(answers, pilot.scoringVersion);
        await db.query(`UPDATE public.shape_workshop_participants SET answers = $1, categories = $2, answered = $3,
            revision = gen_random_uuid(), updated_at = now() WHERE id = $4`,
        [JSON.stringify(Object.fromEntries(answers)), JSON.stringify(categories), answers.size, id]);
        return { saved: true };
    }));

    app.post("/api/profile/workshops/:workshopId/roster/:id/claim-code", member(async (db, _userId, { workshopId, id }) => {
        await staffRole(db, workshopId, helpers);
        requireValue(uuid.test(id), 404, "Participant unavailable.");
        const code = randomUUID();
        const { rowCount } = await db.query(`UPDATE public.shape_workshop_participants
            SET claim_hash = $1, claim_expires_at = now() + interval '7 days'
            WHERE workshop_id = $2 AND id = $3 AND shared AND source = 'assisted' AND user_id IS NULL AND answered > 0`,
        [hash(code), workshopId, id]);
        requireValue(rowCount, 404, "Save the participant’s answers before generating a personal claim code.");
        return { code };
    }));

    app.get("/api/profile/workshops/:workshopId/staff", member(async (db, _userId, { workshopId }) => {
        await staffRole(db, workshopId, ["owner"]);
        const { rows } = await db.query(`SELECT user_id AS "profileId", role FROM public.shape_workshop_staff
            WHERE workshop_id = $1 ORDER BY user_id`, [workshopId]);
        return { staff: rows };
    }));

    app.post("/api/profile/workshops/:workshopId/staff", member(async (db, userId, { workshopId }, data) => {
        await staffRole(db, workshopId, ["owner"]);
        const { profileId, role } = data;
        requireValue(typeof profileId === "string" && idPattern.test(profileId) && profileId !== userId &&
            ["leader", "helper", "remove"].includes(role), 400, "Enter a valid profile ID and access level.");
        if (role === "remove") await db.query("DELETE FROM public.shape_workshop_staff WHERE workshop_id = $1 AND user_id = $2", [workshopId, profileId]);
        else await db.query(`INSERT INTO public.shape_workshop_staff (workshop_id, user_id, role) VALUES ($1, $2, $3)
            ON CONFLICT (workshop_id, user_id) DO UPDATE SET role = EXCLUDED.role`, [workshopId, profileId, role]);
        return { saved: true };
    }));
}
