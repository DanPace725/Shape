import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { Hono } from "hono";
import { PDFDocument } from "pdf-lib";
import { registerWorkshops, saveWorkshopResult } from "../workshops.mjs";
import pilot from "../pilot-results.js";
import { generateResultsPdf } from "../results-pdf.mjs";

const pg = new PGlite();
await pg.exec("CREATE ROLE shape_app");
await pg.exec(`CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user" (id text PRIMARY KEY, email text UNIQUE NOT NULL)`);
for (const path of ["001_profile_results", "002_weighted_evidence_answers", "003_workshops", "004_link_saved_results"]) {
    await pg.exec(await readFile(new URL("../migrations/" + path + ".sql", import.meta.url), "utf8"));
}
const { rows: workshops } = await pg.query("INSERT INTO shape_workshops (church_name, title, owner_user_id) VALUES ('Church A','Spring','owner'),('Church B','Fall','other') RETURNING id, invite_code");
const [workshop, outside] = workshops;
const path = "/api/profile/workshops/" + workshop.id;
const base = "/api/profile/workshops";
const withProfile = (id, operation) => pg.transaction(async tx => {
    await tx.exec("SET LOCAL ROLE shape_app");
    await tx.query("SELECT set_config('shape.user_id', $1, true)", [id]);
    return operation(tx);
});
const app = new Hono();
app.use("/api/profile/*", async (ctx, next) => {
    const userId = ctx.req.header("X-Test-User");
    if (!userId) return ctx.json({ error: "Sign in" }, 401);
    ctx.set("userId", userId);
    await next();
});
registerWorkshops(app, pg, withProfile);
async function call(userId, url, body, status = 200) {
    const headers = {};
    if (userId) headers["X-Test-User"] = userId;
    if (body !== undefined) headers["content-type"] = "application/json";
    const response = await app.request(url, { method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify({ url, result }));
    return result;
}
const code = workshop.invite_code;
const firstItem = pilot.questionOrder[0];
const key = "q" + firstItem;
const value = pilot.choices[pilot.itemTypes.get(firstItem)][1][0];
const answers = new Map([[key, value]]);
const scope = who => withProfile(who, db => saveWorkshopResult(db, who,
    { code, shared: who === "shared", previousRevision: null }, "Example " + who, 3, pilot.calculateCategories(answers), answers));
assert.deepEqual(Object.keys(await call(null, "/api/workshop-invite/" + code)), ["id", "churchName", "title"]);
await call(null, path + "/roster", undefined, 401);
await call("unassigned", path + "/roster", undefined, 403);
await call("owner", path + "/staff", { profileId: "helper", role: "helper" });
await call("owner", path + "/staff", { profileId: "viewer", role: "leader" });
await call("helper", path + "/staff", { profileId: "unassigned", role: "helper" }, 403);
await call("helper", base + "/" + outside.id + "/roster", undefined, 403);
await scope("private");
await scope("shared");
const owned = await call("private", base);
assert.equal(owned.joined.length, 1);
assert.equal(owned.joined[0].shared, false);
const sharedProfile = (await call("shared", base)).joined[0];
const roster = (await call("viewer", path + "/roster")).participants;
assert.deepEqual(roster.map(row => row.participantName), ["Example shared"]);
const published = (await call("viewer", path + "/roster/" + sharedProfile.id)).result;
assert.ok(published.categories.length);
for (const family of published.categories.flatMap(category => category.families)) {
    assert.deepEqual(Object.keys(family).sort(), ["coverage", "name", "score"]);
}
assert.equal(published.answers, null);
assert.equal(published.canExportPdf, false);
const sharedPdfPath = path + "/roster/" + sharedProfile.id + "/pdf";
await call(null, sharedPdfPath, undefined, 401);
await call("viewer", sharedPdfPath, undefined, 404);
await call("helper", sharedPdfPath, undefined, 404);
await call("owner", path + "/roster/" + owned.joined[0].id + "/pdf", undefined, 404);
const ownerView = (await call("owner", path + "/roster/" + sharedProfile.id)).result;
assert.equal(ownerView.canExportPdf, true);
assert.equal(ownerView.answers, null);
const memberResult = (await call("shared", base + "/mine/" + sharedProfile.id)).result;
const ownerPdf = (await call("owner", sharedPdfPath)).result;
assert.deepEqual(ownerPdf, { categories: memberResult.categories, version: memberResult.version, participantName: memberResult.participantName });
const pdf = await PDFDocument.load(await generateResultsPdf(ownerPdf));
assert.equal(pdf.getTitle(), "SHAPE Spiritual Gifts Inventory Results");
assert.equal(pdf.getPageCount(), 2);
await call("owner", path + "/roster/" + owned.joined[0].id, undefined, 404);
await call("viewer", base + "/mine/" + sharedProfile.id, undefined, 404);
await call("viewer", path + "/roster", { participantName: "Paper", shared: true }, 403);
await call("helper", path + "/roster", { participantName: "Paper", shared: false }, 400);
const paper = await call("helper", path + "/roster", { participantName: "Paper", shared: true });
const form = await call("helper", path + "/roster/" + paper.id);
assert.deepEqual(form.result.answers, {});
await call("helper", path + "/roster/" + paper.id + "/pdf", undefined, 404);
await call("helper", path + "/roster/" + paper.id + "/answers", { answers: { [key]: value }, revision: form.result.revision });
await call("helper", path + "/roster/" + paper.id + "/pdf");
await call("helper", path + "/roster/" + paper.id + "/answers", { answers: {}, revision: form.result.revision }, 409);
const view = await call("viewer", path + "/roster/" + paper.id);
assert.equal(view.result.answers, null);
assert.equal(view.result.answered, 1);
await call("helper", path + "/roster/" + sharedProfile.id + "/answers", { answers: {}, revision: view.result.revision }, 404);
const claim = await call("helper", path + "/roster/" + paper.id + "/claim-code", {});
await call("claimant", base + "/claim", { code: claim.code, shared: false });
await call("claimant", base + "/claim", { code: claim.code, shared: false }, 404);
const claimed = await call("claimant", base + "/mine/" + paper.id);
assert.equal(claimed.result.shared, false);
assert.equal(claimed.result.answered, 1);
await call("helper", path + "/roster/" + paper.id, undefined, 404);
await call("shared", base + "/mine/" + sharedProfile.id + "/sharing", { shared: false, revision: sharedProfile.revision });
await call("owner", sharedPdfPath, undefined, 404);
await assert.rejects(withProfile("shared", db => saveWorkshopResult(db, "shared",
    { code, shared: true, previousRevision: sharedProfile.revision }, "Example shared", 3, [], answers)), /sharing choice changed/);
assert.deepEqual((await call("viewer", path + "/roster")).participants, []);
const help = await withProfile("help-member", db => saveWorkshopResult(db, "help-member",
    { code, shared: true, help: true, previousRevision: null }, "Help member", 3, [], answers));
assert.equal((await call("viewer", path + "/roster/" + help.resultId)).result.answers, null);
const helperDetail = (await call("helper", path + "/roster/" + help.resultId)).result;
assert.deepEqual(helperDetail.answers, { [key]: value });
const secondItem = pilot.questionOrder[1];
const secondKey = "q" + secondItem;
const secondValue = pilot.choices[pilot.itemTypes.get(secondItem)][0][0];
await call("helper", path + "/roster/" + help.resultId + "/answers",
    { answers: { ...helperDetail.answers, [secondKey]: secondValue }, revision: helperDetail.revision });
const corrected = (await call("help-member", base + "/mine/" + help.resultId)).result;
assert.equal(corrected.answered, 2);
await call("help-member", base + "/mine/" + help.resultId + "/sharing",
    { shared: true, stopHelp: true, revision: corrected.revision });
assert.equal((await call("helper", path + "/roster/" + help.resultId)).result.answers, null);
await call("helper", path + "/roster/" + help.resultId + "/answers",
    { answers: {}, revision: corrected.revision }, 404);
await call("owner", path + "/staff", { profileId: "viewer", role: "remove" });
await call("viewer", path + "/roster", undefined, 403);

const sharePath = base + "/share-saved";
const share = { code, participantName: "Saved member", shared: true };
await call(null, sharePath, share, 401);
await call("stranger", sharePath, { ...share, userId: "help-member" }, 404);
await call("stranger", sharePath, { ...share, shared: false }, 400);
await call("stranger", sharePath, { ...share, code: "broken" }, 404);

const legacyCategories = pilot.calculateCategories(new Map(), 1);
legacyCategories[0].families[0].score = 8;
const latestCategories = pilot.calculateCategories(answers);
await pg.query(`INSERT INTO shape_results (user_id, version, categories, answers, updated_at)
    VALUES ('legacy-saved', 1, $1, NULL, '2026-12-12'),
           ('recent-saved', 3, $2, $3, '2026-12-21'),
           ('private', 3, $2, $3, '2026-12-21')`,
[JSON.stringify(legacyCategories), JSON.stringify(latestCategories), JSON.stringify({ [key]: value, participantName: "Private name" })]);
await call("private", sharePath, share, 409);
assert.equal((await call("private", base)).joined[0].shared, false);

const legacyShared = await call("legacy-saved", sharePath, { ...share, participantName: "Legacy member" });
const legacyResult = (await call("owner", path + "/roster/" + legacyShared.resultId)).result;
assert.equal(legacyResult.version, 1);
assert.equal(legacyResult.answered, 0);
assert.equal(legacyResult.hasScores, true);
assert.equal(legacyResult.categories.flatMap(category => category.families).find(family => family.score === 8)?.score, 8);
assert.equal(legacyResult.updatedAt, "2026-12-12T00:00:00.000Z");
await call("legacy-saved", sharePath, share, 409);

const recentShared = await call("recent-saved", sharePath, share);
const recentResult = (await call("helper", path + "/roster/" + recentShared.resultId)).result;
assert.equal(recentResult.participantName, share.participantName);
assert.equal(recentResult.answered, 1);
assert.equal(recentResult.answers, null);
assert.equal(recentResult.canClaim, false);
for (const family of recentResult.categories.flatMap(category => category.families)) {
    assert.deepEqual(Object.keys(family).sort(), ["coverage", "name", "score"]);
}
await call("other", base + "/" + outside.id + "/roster/" + recentShared.resultId, undefined, 404);
await call("helper", path + "/roster/" + recentShared.resultId + "/answers", { answers: {}, revision: recentResult.revision }, 404);
await call("recent-saved", base + "/mine/" + recentShared.resultId + "/sharing", { shared: false, revision: recentShared.revision });
await call("owner", path + "/roster/" + recentShared.resultId, undefined, 404);
assert.equal((await pg.query("SELECT count(*)::int AS count FROM shape_results")).rows[0].count, 3);

await pg.exec(`INSERT INTO neon_auth."user" (id, email) VALUES
    ('legacy-saved', 'legacy@example.test'), ('recent-saved', 'recent@example.test'),
    ('private', 'private@example.test'), ('empty', 'empty@example.test'),
    ('first-match', 'dupe@example.test'), ('second-match', 'Dupe@example.test')`);
const linkPath = path + "/link-saved";
const outsidePath = base + "/" + outside.id + "/link-saved";
const link = { email: "  ReCent@EXAMPLE.test  " };
await call(null, linkPath, link, 401);
await call("helper", linkPath, link, 403);
await call("owner", path + "/staff", { profileId: "viewer", role: "leader" });
await call("viewer", linkPath, link, 403);
await call("owner", outsidePath, link, 403);
await assert.rejects(withProfile("helper", tx => tx.query(
    "SELECT * FROM shape_link_saved_result($1, $2, NULL)", [workshop.id, "recent@example.test"])), { code: "42501" });
await assert.rejects(withProfile("owner", tx => tx.query('SELECT email FROM neon_auth."user"')), { code: "42501" });
await call("owner", linkPath, { email: "typo@example.test" }, 404);
await call("owner", linkPath, { email: "empty@example.test" }, 404);
await call("owner", linkPath, { email: "dupe@example.test" }, 409);
await call("owner", linkPath, link, 409);
await call("owner", linkPath, { email: "private@example.test" }, 409);
assert.equal((await call("private", base)).joined[0].shared, false);

await pg.query("UPDATE shape_workshops SET accepting = false WHERE id = $1", [outside.id]);
const linked = await call("other", outsidePath, link);
assert.equal(linked.alreadyLinked, false);
assert.deepEqual(await call("other", outsidePath, link), { id: linked.id, alreadyLinked: true });
const linkedDetail = (await call("other", base + "/" + outside.id + "/roster/" + linked.id)).result;
assert.equal(linkedDetail.participantName, "Private name");
assert.equal(linkedDetail.answered, 1);
assert.equal(linkedDetail.answers, null);
assert.equal(linkedDetail.canClaim, false);
assert.equal((await call("recent-saved", base)).joined.find(row => row.id === linked.id).shared, true);
await call("owner", path + "/roster/" + linked.id, undefined, 404);
await call("other", outsidePath, { email: "legacy@example.test" }, 400);
const linkedLegacy = await call("other", outsidePath, { email: "legacy@example.test", participantName: "Legacy member" });
const linkedLegacyDetail = (await call("other", base + "/" + outside.id + "/roster/" + linkedLegacy.id)).result;
assert.equal(linkedLegacyDetail.hasScores, true);
assert.equal(linkedLegacyDetail.version, 1);
const legacyPdfPath = base + "/" + outside.id + "/roster/" + linkedLegacy.id + "/pdf";
const legacyExport = (await call("other", legacyPdfPath)).result;
assert.equal(legacyExport.version, 1);
assert.equal((await PDFDocument.load(await generateResultsPdf(legacyExport))).getPageCount(), 2);
await call("owner", legacyPdfPath, undefined, 403);
await pg.close();
console.log("Passed workshop permissions, owner links, PDF exports, and sharing revocation.");
