const inventory = window.shapeInventory;
const byId = id => document.getElementById(id);
const profileButton = byId("open-profile");
const dialog = byId("profile-dialog");
const heading = byId("auth-heading");
const authStatus = byId("auth-status");
const profileStatus = byId("profile-status");
const form = byId("profile-auth");
const email = byId("account-email");
const code = byId("account-code");
const recover = byId("recover-password");
const password = byId("account-password");
const passwordReveal = byId("password-reveal");
const submit = byId("submit-auth");
const switchMode = byId("switch-auth");
const savedLabel = byId("profile-saved-label");
const viewSaved = byId("view-saved");
const signOut = byId("sign-out");
const saveButton = byId("save-results");
const pdfButton = byId("download-results");
const resultsStatus = byId("results-status");
const root = document.documentElement;
const profileChanges = typeof window.BroadcastChannel === "function" && new BroadcastChannel("shape-profile");

const modes = {
    signIn: ["Sign in to your profile", "Sign in", "Signing in…"],
    create: ["Create your profile", "Create account", "Creating your profile…"],
    request: ["Forgot your password?", "Send code", "Requesting a code…"],
    reset: ["Reset your password", "Reset password", "Resetting your password…"]
};
let mode = "signIn";
let activeUser = null;
let inventoryProfileId = null;
let pendingSave = null;
let savedResult = null;
let visit = 0;
let authClient;

async function getAuth() {
    if (!authClient) {
        const { createAuthClient } = await import("@neon/auth");
        authClient ??= createAuthClient(new URL("/api/auth", location.origin).href);
    }
    return authClient;
}

async function getSessionUser(auth) {
    const { data, error } = await auth.getSession();
    if (error && error.status !== 401) throw error;
    return data?.user?.id ? data.user : null;
}

async function getResult(profileId, submission) {
    const headers = { "X-SHAPE-Profile": profileId };
    const response = await fetch(submission ? "/api/profile/results/v3" : "/api/profile/results", submission ? {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(submission)
    } : { headers });
    const data = await response.json();
    if (!response.ok) {
        const error = new Error(data.error || "Your results are temporarily unavailable.");
        error.status = response.status;
        throw error;
    }
    return submission ? data : data.result;
}

function setMode(next, message = "", focus = true) {
    mode = next;
    const resetting = mode === "reset";
    const requesting = mode === "request";
    const newPassword = mode === "create" || resetting;
    password.value = "";
    code.value = "";
    setPasswordVisibility(false);
    [heading.textContent, submit.textContent] = modes[mode];
    authStatus.textContent = message;
    switchMode.textContent = mode === "signIn" ? "Create an account" : "Back to sign in";
    recover.hidden = mode === "create" || requesting;
    recover.textContent = resetting ? "Request another code" : "Forgot password?";
    email.readOnly = resetting;
    byId("code-field").hidden = code.disabled = !resetting;
    byId("account-password-field").hidden = password.disabled = requesting;
    byId("account-password-label").textContent = resetting ? "New password" : "Password";
    password.autocomplete = newPassword ? "new-password" : "current-password";
    password.minLength = newPassword ? 8 : 0;
    if (!focus) return;
    if (resetting) code.focus();
    else if (email.value && !requesting) password.focus();
    else email.focus();
}

function setPasswordVisibility(visible) {
    password.type = visible ? "text" : "password";
    passwordReveal.setAttribute("aria-pressed", String(visible));
    passwordReveal.title = visible ? "Hide password" : "Show password";
    passwordReveal.setAttribute("aria-label", passwordReveal.title);
}

function showSignIn(message = "", focus = false) {
    form.hidden = false;
    setMode("signIn", message, focus);
}

function selectInventoryProfile(profileId) {
    if (inventoryProfileId === profileId) return;
    inventoryProfileId = profileId;
    inventory.selectProfile(profileId);
    window.dispatchEvent(new Event("shape-profile-changed"));
}

function unlockInventory(user) {
    selectInventoryProfile(user.id);
    activeUser = user;
    form.hidden = true;
    root.dataset.signedIn = "";
    window.dispatchEvent(new CustomEvent("shape-workshop-profile", { detail: user.id }));
    window.dispatchEvent(new Event("shape-session-change"));
}

function lockInventory(message, clearInventory = false) {
    activeUser = null;
    delete root.dataset.signedIn;
    window.dispatchEvent(new CustomEvent("shape-workshop-profile", { detail: null }));
    if (clearInventory) {
        selectInventoryProfile(null);
        pendingSave = null;
        email.value = "";
    }
    if (dialog.open) dialog.close();
    byId("instructions-dialog").close();
    byId("install-dialog").close();
    showSignIn(message);
    window.dispatchEvent(new Event("shape-session-change"));
}

function showAuthError(error) {
    if (!navigator.onLine) {
        authStatus.textContent = "Connect to the internet to sign in or create a profile.";
    } else if (error?.status === 429) {
        authStatus.textContent = "There have been too many attempts. Wait a few minutes before trying again.";
    } else if (mode === "request") {
        authStatus.textContent = "We couldn’t request a code. Check the email address and try again.";
    } else if (mode === "reset" && error?.status >= 400 && error.status < 500) {
        authStatus.textContent = "Check the code and use at least 8 characters for your password. If the code expired, request another.";
        code.select();
    } else if (!error || (error.status >= 400 && error.status < 500)) {
        authStatus.textContent = mode === "create"
            ? "Your profile couldn’t be created. Check the email and use a password with at least 8 characters. If you already have a profile, sign in."
            : "Sign-in failed. Check your email and password and try again.";
    } else {
        authStatus.textContent = "The request didn’t finish. Please try again.";
    }
}

async function openProfile() {
    const user = activeUser;
    if (!user) return;
    const currentVisit = ++visit;
    savedResult = null;
    window.shapeWorkshops?.profileResult(null);
    byId("profile-email-label").textContent = user.email;
    savedLabel.textContent = "Checking for saved results…";
    viewSaved.hidden = true;
    profileStatus.textContent = "";
    if (!dialog.open) dialog.showModal();
    try {
        const result = await getResult(user.id);
        if (currentVisit !== visit) return;
        savedResult = result;
        window.shapeWorkshops?.profileResult(result);
        savedLabel.textContent = result ? "Results saved " + new Date(result.updatedAt).toLocaleString() : "You haven’t saved any results yet.";
        viewSaved.hidden = !result;
    } catch (error) {
        if (currentVisit !== visit) return;
        if (error.status === 401) lockInventory("Your session ended. Sign in again to open your profile.");
        else savedLabel.textContent = "Saved results are temporarily unavailable. Open your profile again to retry.";
    }
}

async function saveResults(submission) {
    const user = activeUser;
    if (!user) return;
    resultsStatus.textContent = "Saving your results…";
    saveButton.disabled = true;
    try {
        const saved = await getResult(user.id, submission);
        if (user === activeUser) {
            resultsStatus.textContent = saved.workshop?.shared ? "Results saved and shared with workshop leaders."
                : saved.workshop ? "Results saved privately." : "Results saved to your profile.";
            if (saved.workshop) window.shapeWorkshops?.saved(saved.workshop);
        }
    } catch (error) {
        if (user !== activeUser) return;
        if (error.status === 401) {
            resultsStatus.textContent = "";
            pendingSave = { profileId: user.id, submission };
            lockInventory("Your session ended. Sign in again to save your results.");
        } else {
            resultsStatus.textContent = error.status === 400 || error.status === 404 || error.status === 409
                ? error.message : "Your results couldn’t be saved. Please try again.";
            if (error.status === 409 && submission.workshop) window.shapeWorkshops?.saved();
        }
    } finally {
        saveButton.disabled = !navigator.onLine;
    }
}

async function restoreSession() {
    setBusy(true);
    try {
        if (!navigator.onLine) {
            showSignIn("Connect to the internet to open your profile.");
            return;
        }
        const user = await getSessionUser(await getAuth());
        if (user) unlockInventory(user);
        else showSignIn();
    } catch {
        showSignIn("We couldn’t check your session. Sign in to continue.");
    } finally {
        setBusy(false);
    }
}

function setBusy(busy) {
    submit.disabled = switchMode.disabled = recover.disabled = busy;
    email.readOnly = busy || mode === "reset";
    code.readOnly = password.readOnly = busy;
}

form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled || activeUser) return;
    setBusy(true);
    authStatus.textContent = modes[mode][2];
    try {
        const address = email.value.trim();
        const auth = await getAuth();
        if (mode === "request" || mode === "reset") {
            const requesting = mode === "request";
            const { data, error } = requesting
                ? await auth.emailOtp.requestPasswordReset({ email: address })
                : await auth.emailOtp.resetPassword({ email: address, otp: code.value, password: password.value });
            if (error || !data?.success) {
                showAuthError(error ?? new Error());
                return;
            }
            if (requesting) {
                setMode("reset", "If you have a profile, check your email for a code. Choose a password with at least 8 characters.");
            } else {
                setMode("signIn", "Password reset. Sign in with your new password.");
            }
            return;
        }
        const credentials = { email: address, password: password.value };
        const request = mode === "create"
            ? auth.signUp.email({ ...credentials, name: "SHAPE participant" })
            : auth.signIn.email(credentials);
        const { data, error } = await request;
        if (error || !data?.user?.id) {
            showAuthError(error);
            return;
        }
        password.value = "";
        setPasswordVisibility(false);
        const user = await getSessionUser(auth);
        if (user?.id !== data.user.id) {
            showSignIn(mode === "create"
                ? "Your profile was created. Sign in to continue."
                : "We couldn’t open your session. Sign in again.", true);
            return;
        }
        const save = pendingSave;
        pendingSave = null;
        unlockInventory(user);
        if (profileChanges) profileChanges.postMessage(user.id);
        if (save?.profileId === user.id) await saveResults(save.submission);
    } catch (error) {
        showAuthError(error);
    } finally {
        setBusy(false);
    }
});

switchMode.addEventListener("click", () => {
    if (mode === "signIn") setMode("create", "Use at least 8 characters for your password.");
    else showSignIn("", true);
});

recover.addEventListener("click", () => {
    setMode("request", "Enter your profile email and we’ll send you a 6-digit code.");
});

signOut.addEventListener("click", async () => {
    if (signOut.disabled || !activeUser) return;
    if ((Object.keys(inventory.answers()).length || !byId("paper-review").hidden) &&
        !confirm("Signing out clears unsaved answers and scans. Sign out?")) return;
    signOut.disabled = true;
    try {
        const auth = await getAuth();
        const { error } = await auth.signOut();
        if (error) throw error;
        lockInventory("You’re signed out.", true);
        if (profileChanges) profileChanges.postMessage(null);
    } catch {
        profileStatus.textContent = "Sign-out didn’t finish. Please try again.";
    } finally {
        signOut.disabled = false;
    }
});

dialog.addEventListener("close", () => {
    if (dialog.open) return;
    visit += 1;
    savedResult = null;
});

if (profileChanges) profileChanges.onmessage = event => {
    if (activeUser && event.data !== activeUser.id) lockInventory("Your session changed. Sign in to continue.", true);
};

passwordReveal.addEventListener("click", () => setPasswordVisibility(password.type === "password"));
passwordReveal.hidden = false;
profileButton.addEventListener("click", () => openProfile());
saveButton.addEventListener("click", () => saveResults({
    answers: inventory.answers(), participantName: inventory.visibleResult().participantName,
    workshop: window.shapeWorkshops?.selection()
}));
viewSaved.addEventListener("click", () => {
    const result = savedResult;
    if (!result) return;
    dialog.close();
    inventory.showSaved(result);
});

pdfButton.addEventListener("click", async () => {
    const user = activeUser;
    if (!user) return;
    const result = inventory.visibleResult();
    pdfButton.disabled = true;
    try {
        const { downloadResultsPdf } = await import("./results-pdf.mjs");
        if (user === activeUser) await downloadResultsPdf(result);
    } catch {
        resultsStatus.textContent = "The PDF couldn’t be prepared. Please try again.";
    } finally {
        pdfButton.disabled = false;
    }
});

profileButton.hidden = false;
byId("result-actions").hidden = false;
window.addEventListener("online", () => {
    if (!activeUser && !submit.disabled && !pendingSave && mode === "signIn" && !email.value && !password.value) {
        restoreSession();
    }
});
await restoreSession();
