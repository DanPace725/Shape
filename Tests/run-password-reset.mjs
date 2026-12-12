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
        close() { this.open = false; this.onclose(); }
    });
    return fields.get(id);
}
const result = { answers: [1, 2, 3], participantName: "Example" };
globalThis.document = { getElementById: field };
globalThis.location = { origin: "https://shape.example.test" };
globalThis.window = { shapeInventory: { answers: () => result.answers, visibleResult: () => result } };
const requests = [];
let reply;
globalThis.fetch = async (url, init) => {
    const path = new URL(url, location.origin).pathname;
    requests.push([path, JSON.parse(init.body)]);
    return reply();
};
await import("../profile-client.mjs");
const email = field("account-email");
const password = field("account-password");
const code = field("account-code");
const recover = field("recover-password");
const status = field("profile-status");
const dialog = field("profile-dialog");
async function submit(body, httpStatus = 200) {
    reply = () => Response.json(body, { status: httpStatus });
    await field("profile-auth").onsubmit({ preventDefault() {} });
    assert.equal(field("submit-auth").disabled, false);
}

reply = () => Response.json({}, { status: 401 });
await field("save-results").onclick();
assert.ok(dialog.open);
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
assert.deepEqual(requests.at(-1), ["/api/auth/email-otp/request-password-reset", { email: email.value }]);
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
assert.deepEqual(requests.at(-1), ["/api/auth/email-otp/reset-password",
    { email: email.value, otp: "012345", password: "test-new-password" }]);
assert.equal(code.value + password.value, "");
assert.match(status.textContent, /sign in.*save/i);
assert.equal(password.autocomplete, "current-password");
password.value = "test-new-password";
await submit({ user: { id: "test" } });
assert.equal(dialog.open, false);
assert.deepEqual(requests.at(-1), ["/api/profile/results/v3", result]);
assert.match(field("results-status").textContent, /results saved/i);

// Closing the dialog while waiting for mail must not reopen it or advance a new visit.
reply = () => Response.json({}, { status: 401 });
await field("save-results").onclick();
recover.onclick();
const started = Promise.withResolvers();
const delayed = Promise.withResolvers();
reply = () => {
    started.resolve();
    return delayed.promise;
};
const firstVisit = field("profile-auth").onsubmit({ preventDefault() {} });
await started.promise;
assert.ok(field("submit-auth").disabled);
dialog.close();
reply = () => Response.json({}, { status: 401 });
await field("save-results").onclick();
delayed.resolve(Response.json({ success: true }));
await firstVisit;
assert.ok(dialog.open && code.disabled && !field("submit-auth").disabled);
assert.equal(field("submit-auth").textContent, "Sign in");
console.log("Passed code request, throttling, expiry, resend, reset, sign-in, pending save and dialog cancellation.");
