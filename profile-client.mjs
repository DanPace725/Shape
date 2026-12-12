const inventory = window.shapeInventory;
const byId = id => document.getElementById(id);
const profileButton = byId("open-profile");
const dialog = byId("profile-dialog");
const heading = byId("profile-heading");
const profileStatus = byId("profile-status");
const form = byId("profile-auth");
const email = byId("account-email");
const code = byId("account-code");
const recover = byId("recover-password");
const password = byId("account-password");
const passwordReveal = byId("password-reveal");
const submit = byId("submit-auth");
const switchMode = byId("switch-auth");
const account = byId("profile-account");
const savedLabel = byId("profile-saved-label");
const viewSaved = byId("view-saved");
const signOut = byId("sign-out");
const saveButton = byId("save-results");
const pdfButton = byId("download-results");
const resultsStatus = byId("results-status");

const modes = {
    signIn: ["Sign in to your profile", "Sign in", "Signing in…"],
    create: ["Create your profile", "Create account", "Creating your profile…"],
    request: ["Forgot your password?", "Send code", "Requesting a code…"],
    reset: ["Reset your password", "Reset password", "Resetting your password…"]
};
let mode = "signIn";
let pendingSubmission = null;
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

async function getResult(submission) {
    const response = await fetch(submission ? "/api/profile/results/v3" : "/api/profile/results", submission ? {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(submission)
    } : undefined);
    const data = await response.json();
    if (!response.ok) {
        const error = new Error(data.error || "Your results are temporarily unavailable.");
        error.status = response.status;
        throw error;
    }
    return data.result;
}

function setMode(next, message = "") {
    mode = next;
    const resetting = mode === "reset";
    const requesting = mode === "request";
    const newPassword = mode === "create" || resetting;
    password.value = "";
    code.value = "";
    setPasswordVisibility(false);
    [heading.textContent, submit.textContent] = modes[mode];
    profileStatus.textContent = message;
    switchMode.textContent = mode === "signIn" ? "Create an account" : "Back to sign in";
    recover.hidden = mode === "create" || requesting;
    recover.textContent = resetting ? "Request another code" : "Forgot password?";
    email.readOnly = resetting;
    byId("code-field").hidden = code.disabled = !resetting;
    byId("account-password-field").hidden = password.disabled = requesting;
    byId("account-password-label").textContent = resetting ? "New password" : "Password";
    password.autocomplete = newPassword ? "new-password" : "current-password";
    password.minLength = newPassword ? 8 : 0;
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

function showSignIn() {
    account.hidden = true;
    form.hidden = false;
    setMode("signIn", pendingSubmission ? "Sign in or create an account to save your results." : "");
}

function showAuthError(error) {
    if (error?.status === 429) {
        profileStatus.textContent = "There have been too many attempts. Wait a few minutes before trying again.";
    } else if (mode === "request") {
        profileStatus.textContent = "We couldn’t request a code. Check the email address and try again.";
    } else if (mode === "reset" && error?.status >= 400 && error.status < 500) {
        profileStatus.textContent = "Check the code and use at least 8 characters for your password. If the code expired, request another.";
        code.select();
    } else if (!error || (error.status >= 400 && error.status < 500)) {
        profileStatus.textContent = mode === "create"
            ? "Your profile couldn’t be created. Check the email and use a password with at least 8 characters. If you already have a profile, sign in."
            : "Sign-in failed. Check your email and password and try again.";
    } else {
        profileStatus.textContent = "The request didn’t finish. Please try again.";
    }
}

async function showAccount(user, currentVisit) {
    heading.textContent = "Your profile";
    form.hidden = true;
    account.hidden = false;
    byId("profile-email-label").textContent = user.email;
    savedLabel.textContent = "Checking for saved results…";
    viewSaved.hidden = true;
    profileStatus.textContent = "";
    try {
        const result = await getResult();
        if (currentVisit !== visit) return;
        savedResult = result;
        savedLabel.textContent = result ? "Results saved " + new Date(result.updatedAt).toLocaleString() : "You haven’t saved any results yet.";
        viewSaved.hidden = !result;
    } catch (error) {
        if (currentVisit !== visit) return;
        if (error.status === 401) showSignIn();
        else savedLabel.textContent = "Saved results are temporarily unavailable. Open your profile again to retry.";
    }
}

async function saveResults(submission) {
    resultsStatus.textContent = "Saving your results…";
    saveButton.disabled = true;
    try {
        await getResult(submission);
        resultsStatus.textContent = "Results saved to your profile.";
    } catch (error) {
        if (error.status === 401) {
            resultsStatus.textContent = "";
            await openProfile(submission);
        } else {
            resultsStatus.textContent = "Your results couldn’t be saved. Please try again.";
        }
    } finally {
        saveButton.disabled = false;
    }
}

async function openProfile(submission = null) {
    pendingSubmission = submission;
    const currentVisit = ++visit;
    heading.textContent = "Your profile";
    form.hidden = true;
    account.hidden = true;
    profileStatus.textContent = "Opening your profile…";
    if (!dialog.open) dialog.showModal();
    if (submission) {
        showSignIn();
        return;
    }
    try {
        const auth = await getAuth();
        const { data, error } = await auth.getSession();
        if (currentVisit !== visit) return;
        if (error && error.status !== 401) throw error;
        if (!data?.user) {
            showSignIn();
        } else {
            await showAccount(data.user, currentVisit);
        }
    } catch {
        if (currentVisit === visit) profileStatus.textContent = "Your profile couldn’t open. Close this window and try again.";
    }
}

function setBusy(busy) {
    submit.disabled = switchMode.disabled = recover.disabled = busy;
    email.readOnly = busy || mode === "reset";
    code.readOnly = password.readOnly = busy;
}

form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const currentVisit = visit;
    setBusy(true);
    profileStatus.textContent = modes[mode][2];
    try {
        const address = email.value.trim();
        const auth = await getAuth();
        if (currentVisit !== visit || !dialog.open) return;
        if (mode === "request" || mode === "reset") {
            const requesting = mode === "request";
            const { data, error } = requesting
                ? await auth.emailOtp.requestPasswordReset({ email: address })
                : await auth.emailOtp.resetPassword({ email: address, otp: code.value, password: password.value });
            if (currentVisit !== visit || !dialog.open) return;
            if (error || !data?.success) {
                showAuthError(error ?? new Error());
                return;
            }
            if (requesting) {
                setMode("reset", "If you have a profile, check your email for a code. Choose a password with at least 8 characters.");
            } else {
                setMode("signIn", pendingSubmission
                    ? "Password reset. Sign in with your new password to save your results."
                    : "Password reset. Sign in with your new password.");
            }
            return;
        }
        const credentials = { email: address, password: password.value };
        const request = mode === "create"
            ? auth.signUp.email({ ...credentials, name: "SHAPE participant" })
            : auth.signIn.email(credentials);
        const { data, error } = await request;
        if (currentVisit !== visit || !dialog.open) return;
        if (error || !data?.user) {
            showAuthError(error);
            return;
        }
        password.value = "";
        if (pendingSubmission) {
            const submission = pendingSubmission;
            dialog.close();
            await saveResults(submission);
        } else {
            await showAccount(data.user, currentVisit);
        }
    } catch (error) {
        if (currentVisit === visit) showAuthError(error);
    } finally {
        if (currentVisit === visit) setBusy(false);
    }
});

switchMode.addEventListener("click", () => {
    if (mode === "signIn") setMode("create", "Use at least 8 characters for your password.");
    else showSignIn();
});

recover.addEventListener("click", () => {
    setMode("request", "Enter your profile email and we’ll send you a 6-digit code.");
});

signOut.addEventListener("click", async () => {
    signOut.disabled = true;
    try {
        const auth = await getAuth();
        const { error } = await auth.signOut();
        if (error) throw error;
        savedResult = null;
        inventory.hideSaved();
        if (dialog.open) {
            showSignIn();
            profileStatus.textContent = "You’re signed out.";
        }
    } catch {
        profileStatus.textContent = "Sign-out didn’t finish. Please try again.";
    } finally {
        signOut.disabled = false;
    }
});

dialog.addEventListener("close", () => {
    if (dialog.open) return;
    visit += 1;
    pendingSubmission = null;
    savedResult = null;
    setBusy(false);
    code.value = "";
    password.value = "";
    setPasswordVisibility(false);
});

passwordReveal.addEventListener("click", () => setPasswordVisibility(password.type === "password"));
passwordReveal.hidden = false;
profileButton.addEventListener("click", () => openProfile());
saveButton.addEventListener("click", () => saveResults({
    answers: inventory.answers(), participantName: inventory.visibleResult().participantName
}));
viewSaved.addEventListener("click", () => {
    if (!savedResult) return;
    dialog.close();
    inventory.showSaved(savedResult);
});

pdfButton.addEventListener("click", async () => {
    const result = inventory.visibleResult();
    pdfButton.disabled = true;
    try {
        const { downloadResultsPdf } = await import("./results-pdf.mjs");
        await downloadResultsPdf(result);
    } catch {
        resultsStatus.textContent = "The PDF couldn’t be prepared. Please try again.";
    } finally {
        pdfButton.disabled = false;
    }
});

profileButton.hidden = false;
byId("result-actions").hidden = false;
