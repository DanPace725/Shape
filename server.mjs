import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import {
    createAuthServer, extractNeonAuthCookies, handleAuthProxyRequest, resolveNeonAuthLogging,
    serializeSetCookie, validateCookieConfig
} from "@neon/auth/server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { contextStorage, getContext } from "hono/context-storage";
import pg from "pg";
import pilot from "./pilot-results.js";
import { registerWorkshops, saveWorkshopResult, WorkshopError } from "./workshops.mjs";

const { DATABASE_URL, NEON_AUTH_BASE_URL, NEON_AUTH_COOKIE_SECRET, PORT = "3000" } = process.env;
const sites = (process.env.APP_ORIGINS || "http://localhost:" + PORT).split(",").map(site => new URL(site.trim()).origin);
if (!DATABASE_URL || !NEON_AUTH_BASE_URL) throw new Error("DATABASE_URL and NEON_AUTH_BASE_URL are required.");
const cookies = { secret: NEON_AUTH_COOKIE_SECRET, sameSite: "lax", sessionDataTtl: 60 };
validateCookieConfig(cookies);
const authConfig = {
    baseUrl: NEON_AUTH_BASE_URL,
    cookieSecret: cookies.secret,
    sameSite: cookies.sameSite,
    sessionDataTtl: cookies.sessionDataTtl,
    log: resolveNeonAuthLogging({ logLevel: "silent" })
};

const app = new Hono();
app.use(contextStorage());
const auth = createAuthServer({
    ...authConfig,
    context: () => {
        const c = getContext();
        return {
            getCookies: () => extractNeonAuthCookies(c.req.header("cookie") ?? ""),
            setCookie: (name, value, options) => {
                c.header("Set-Cookie", serializeSetCookie({ name, value, ...options }), { append: true });
            },
            getHeader: name => c.req.header(name) ?? null,
            getOrigin: () => c.req.header("origin") || sites[0],
            getFramework: () => "hono"
        };
    }
});

const pool = new pg.Pool({
    connectionString: DATABASE_URL,
    enableChannelBinding: true,
    max: 4,
    connectionTimeoutMillis: 10000
});
pool.on("error", () => console.error("PostgreSQL idle connection closed."));

const staticPage = await readFile("dist/index.html", "utf8");
const inline = staticPage.match(/<script>([\s\S]*?)<\/script>/)?.[1];
if (!inline) throw new Error("Build the pilot before starting the server.");
const scriptHash = createHash("sha256").update(inline).digest("base64");
const revalidate = new Set(["/", "/paper", "/leaders", "/index.html", "/spiritual-gifts-pilot.html", "/gift-guide.html",
    "/pilot-results.js", "/theme.css", "/theme.js", "/app.css", "/sw.js", "/manifest.webmanifest"]);

app.use(async (c, next) => {
    if (revalidate.has(c.req.path)) c.header("Cache-Control", "no-cache");
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "same-origin");
    c.header("Content-Security-Policy", [
        "default-src 'self'",
        "script-src 'self' 'sha256-" + scriptHash + "'",
        "style-src 'self' 'unsafe-inline'",
        "object-src 'none'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
        "form-action 'self'"
    ].join("; "));
    await next();
});

app.use("/api/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    if (c.req.method === "POST" && !sites.includes(c.req.header("origin"))) {
        return c.json({ error: "Open the Shape website to continue." }, 403);
    }
    await next();
});
app.use("/api/*", bodyLimit({ maxSize: 8192 }));

const authRoutes = new Map([
    ["get-session", "GET"],
    ["sign-in/email", "POST"],
    ["sign-up/email", "POST"],
    ["email-otp/request-password-reset", "POST"],
    ["email-otp/reset-password", "POST"],
    ["sign-out", "POST"]
]);
app.on(["GET", "POST"], "/api/auth/*", async c => {
    const path = c.req.path.slice("/api/auth/".length);
    if (authRoutes.get(path) !== c.req.method) return c.notFound();
    const response = await handleAuthProxyRequest({ ...authConfig, request: c.req.raw, path });
    response.headers.set("Cache-Control", "no-store");
    return response;
});

async function withProfile(userId, query) {
    const connection = await pool.connect();
    try {
        await connection.query("BEGIN");
        await connection.query("SELECT set_config('shape.user_id', $1, true)", [userId]);
        const result = await query(connection);
        await connection.query("COMMIT");
        return result;
    } catch (error) {
        await connection.query("ROLLBACK");
        throw error;
    } finally {
        connection.release();
    }
}

app.use("/api/profile/*", async (c, next) => {
    const { data, error } = await auth.getSession();
    if (!data?.user?.id) {
        if (error) return c.json({ error: "Profile sign-in is temporarily unavailable." }, 503);
        return c.json({ error: "Sign in to open your profile." }, 401);
    }
    const expectedProfile = c.req.header("X-SHAPE-Profile");
    if (expectedProfile && expectedProfile !== data.user.id) {
        return c.json({ error: "Sign in to the profile that started this inventory." }, 401);
    }
    c.set("userId", data.user.id);
    await next();
});

registerWorkshops(app, pool, withProfile);

// The saved response holds the optional name alongside the q-fields. Older rows have no name.
const resultColumns = `version, categories, updated_at AS "updatedAt",
    COALESCE(answers->>'participantName', '') AS "participantName"`;

app.get("/api/profile/results", async c => {
    const userId = c.get("userId");
    const { rows } = await withProfile(userId, connection => connection.query(
        "SELECT " + resultColumns + " FROM public.shape_results WHERE user_id = $1",
        [userId]
    ));
    const result = rows[0];
    if (!result) return c.json({ result: null });
    return c.json({ result: { ...result, categories: pilot.regroupSavedCategories(result.categories, result.version) } });
});

async function saveProfileResult(c, version, choices) {
    let submission;
    try {
        submission = await c.req.json();
    } catch {
        return c.json({ error: "The results could not be read." }, 400);
    }
    const { answers: values, participantName = "", workshop } = submission ?? {};
    if (typeof participantName !== "string" || participantName.length > 80 || /[\u0000-\u001f]/.test(participantName)) {
        return c.json({ error: "Enter a name of up to 80 characters." }, 400);
    }
    if (!values || typeof values !== "object" || Array.isArray(values)) {
        return c.json({ error: "The results could not be read." }, 400);
    }
    const answers = new Map();
    for (const [key, value] of Object.entries(values)) {
        const type = /^q[1-9]\d*$/.test(key) ? pilot.itemTypes.get(Number(key.slice(1))) : undefined;
        if (!type || !choices[type].some(([allowed]) => allowed === value)) {
            return c.json({ error: "One of the pilot answers was invalid." }, 400);
        }
        answers.set(key, value);
    }

    const userId = c.get("userId");
    const categories = pilot.calculateCategories(answers, version);
    try {
        const saved = await withProfile(userId, async connection => {
            const { rows } = await connection.query(
        `INSERT INTO public.shape_results (user_id, version, categories, answers)
         VALUES ($1, $2, $3::jsonb, $4::jsonb)
         ON CONFLICT (user_id) DO UPDATE
         SET version = EXCLUDED.version, categories = EXCLUDED.categories,
             answers = EXCLUDED.answers, updated_at = now()
         WHERE shape_results.version <= EXCLUDED.version
         RETURNING ${resultColumns}`,
        [userId, version, JSON.stringify(categories),
            JSON.stringify({ ...Object.fromEntries(answers), participantName: participantName.trim() })]);
            if (!rows.length) throw new WorkshopError(409, "Close and reopen the inventory to save with the latest scoring.");
            const shared = workshop === undefined ? undefined : await saveWorkshopResult(connection, userId, workshop,
                participantName.trim(), version, categories, answers);
            return { result: rows[0], workshop: shared };
        });
        return c.json(saved);
    } catch (error) {
        if (error instanceof WorkshopError) return c.json({ error: error.message }, error.status);
        throw error;
    }
}

// Cached tabs can still submit old codes. Give the new scale its own write route.
app.post("/api/profile/results", c => saveProfileResult(c, 2, pilot.legacyChoices));
app.post("/api/profile/results/v3", c => saveProfileResult(c, pilot.scoringVersion, pilot.choices));

app.get("/healthz", c => c.text("ok"));
app.get("/", serveStatic({ path: "./dist/index.html" }));
app.get("/paper", serveStatic({ path: "./dist/index.html" }));
app.get("/leaders", serveStatic({ path: "./dist/index.html" }));
app.get("/sw.js", serveStatic({ path: "./dist/sw.js" }));
app.get("/app.css", serveStatic({ path: "./dist/app.css" }));
app.get("/manifest.webmanifest", serveStatic({ path: "./dist/manifest.webmanifest" }));
app.get("/index.html", serveStatic({ path: "./dist/index.html" }));
app.get("/spiritual-gifts-pilot.html", serveStatic({ path: "./dist/spiritual-gifts-pilot.html" }));
app.get("/gift-guide.html", serveStatic({ path: "./dist/gift-guide.html" }));
app.get("/pilot-results.js", serveStatic({ path: "./dist/pilot-results.js" }));
app.get("/theme.css", serveStatic({ path: "./dist/theme.css" }));
app.get("/theme.js", serveStatic({ path: "./dist/theme.js" }));
app.get("/assets/*", serveStatic({ root: "./dist" }));
app.onError((error, c) => {
    console.error("Shape request failed.", error.code ?? error.name);
    return c.json({ error: "Something went wrong. Please try again." }, 503);
});
serve({ fetch: app.fetch, hostname: "0.0.0.0", port: Number(PORT) });
