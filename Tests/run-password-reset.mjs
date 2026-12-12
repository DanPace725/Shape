// Exercise the profile event handlers and the installed Neon SDK without sending mail.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const page = await readFile(new URL("../spiritual-gifts-pilot.html", import.meta.url), "utf8");
const fields = new Map();
function field(id) {
    assert.ok(page.includes('id="' + id + '"'), "Missing control " + id);
    if (!fields.has(id)) fields.set(id, {
        value: "",
        addEventListener(event, handler) { this["on" + event] = handler; },
        setAttribute() {}, focus() {}, select() {},
        showModal() { this.open = true; },
        close() { if (this.open) { this.open = false; this.onclose?.(); } }
    });
    return fields.get(id);
}

const result = { answers: { q1: "4" }, participantName: "Example" };
const dataset = {};
const profiles = [];
globalThis.document = { getElementById: field, documentElement: { dataset } };
globalThis.location = { origin: "https://shape.example.test" };
globalThis.window = Object.assign(new EventTarget(), {
    location: new URL(location.origin),
    shapeInventory: {
        answers: () => result.answers,
        visibleResult: () => result,
        selectProfile: id => profiles.push(id)
    }
});
Object.defineProperty(globalThis, "navigator", { value: { onLine: true } });
globalThis.confirm = () => true;
const requests = [];
let reply;
let session = null;
globalThis.fetch = async (url, init) => {
    const path = new URL(url, location.origin).pathname;
    if (path === "/api/auth/get-session") return Response.json(session && { user: session });
    requests.push({ path, body: init?.body ? JSON.parse(init.body) : undefined, profile: init?.headers?.["X-SHAPE-Profile"] });
    return reply();
};
await import("../profile-client.mjs");
const email = field("account-email");
const password = field("account-password");
const code = field("account-code");
const recover = field("recover-password");
const status = field("auth-status");
const dialog = field("profile-dialog");
const save = field("save-results");
async function submit(body, httpStatus = 200) {
    reply = () => Response.json(body, { status: httpStatus });
    await field("profile-auth").onsubmit({ preventDefault() {} });
    assert.equal(field("submit-auth").disabled, false);
}

assert.equal(field("profile-auth").hidden, false);
assert.ok(!("signedIn" in dataset));
await save.onclick();
assert.equal(requests.length, 0);

field("switch-auth").onclick();
assert.ok(recover.hidden);
field("switch-auth").onclick();
assert.equal(recover.hidden, false);
email.value = "participant@example.test";
password.value = "forgotten";
recover.onclick();
assert.equal(password.value, "");
assert.ok(password.disabled && code.disabled);
await submit({ message: "Too many attempts" }, 429);
assert.match(status.textContent, /too many attempts/i);
await submit({ success: true });
assert.equal(requests.at(-1).path, "/api/auth/email-otp/request-password-reset");
assert.deepEqual(requests.at(-1).body, { email: email.value });
assert.ok(email.readOnly && !code.disabled && !password.disabled);
assert.equal(password.autocomplete, "new-password");
code.value = "123456";
password.value = "test-new-password";
await submit({ code: "OTP_EXPIRED" }, 400);
assert.match(status.textContent, /expired/);
recover.onclick();
assert.ok(!email.readOnly && code.disabled);
assert.equal(code.value + password.value, "");
await submit({ success: true });
code.value = "012345";
password.value = "test-new-password";
await submit({ success: true });
assert.equal(requests.at(-1).path, "/api/auth/email-otp/reset-password");
assert.deepEqual(requests.at(-1).body, { email: email.value, otp: "012345", password: "test-new-password" });
assert.equal(code.value + password.value, "");
assert.match(status.textContent, /reset.*sign in/i);
assert.equal(password.autocomplete, "current-password");
password.value = "test-new-password";
session = { id: "test", email: email.value };
await submit({ user: session });
assert.ok("signedIn" in dataset);
assert.deepEqual(profiles, ["test"]);

reply = () => Response.json({}, { status: 401 });
await save.onclick();
assert.ok(!("signedIn" in dataset));
assert.match(status.textContent, /sign in.*save/i);
password.value = "test-new-password";
await submit({ user: session });
assert.deepEqual(requests.at(-1), { path: "/api/profile/results/v3", body: result, profile: "test" });
assert.match(field("results-status").textContent, /results saved/i);
assert.deepEqual(profiles, ["test"]);

// A pending result belongs to the profile that answered the inventory.
reply = () => Response.json({}, { status: 401 });
await save.onclick();
session = { id: "other", email: "other@example.test" };
email.value = session.email;
password.value = "test-password";
await submit({ user: session });
assert.equal(requests.at(-1).path, "/api/auth/sign-in/email");
assert.deepEqual(profiles, ["test", "other"]);

// A response arriving after the account dialog closes cannot update it.
const started = Promise.withResolvers();
const delayed = Promise.withResolvers();
reply = () => {
    started.resolve();
    return delayed.promise;
};
const firstVisit = field("open-profile").onclick();
await started.promise;
assert.ok(dialog.open);
dialog.close();
delayed.resolve(Response.json({ result: { updatedAt: "2026-12-12" } }));
await firstVisit;
assert.ok(!dialog.open && field("view-saved").hidden);

reply = () => Response.json({ success: true });
await field("sign-out").onclick();
assert.ok(!("signedIn" in dataset));
assert.deepEqual(profiles, ["test", "other", null]);
assert.equal(field("submit-auth").textContent, "Sign in");

session = null;
field("switch-auth").onclick();
email.value = "new@example.test";
password.value = "test-password";
await submit({ user: { id: "new", email: email.value } });
assert.ok(!("signedIn" in dataset));
assert.match(status.textContent, /profile was created.*sign in/i);
console.log("Passed account gating, code request, throttling, expiry, resend, reset, sign-in, profile-bound saves, dialog cancellation and sign-out.");
