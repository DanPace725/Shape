const inventory = window.shapeInventory;
const byId = id => document.getElementById(id);
const profileButton = byId("open-profile");
const dialog = byId("profile-dialog");
const heading = byId("profile-heading");
const profileStatus = byId("profile-status");
const form = byId("profile-auth");
const email = byId("account-email");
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

let creating = false;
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

function setMode(createAccount) {
    creating = createAccount;
    setPasswordVisibility(false);
    heading.textContent = creating ? "Create your profile" : "Sign in to your profile";
    submit.textContent = creating ? "Create account" : "Sign in";
    switchMode.textContent = creating ? "Use an existing account" : "Create an account";
    password.autocomplete = creating ? "new-password" : "current-password";
    password.minLength = creating ? 8 : 0;
}

function setPasswordVisibility(visible) {
    password.type = visible ? "text" : "password";
    passwordReveal.setAttribute("aria-pressed", String(visible));
    passwordReveal.title = visible ? "Hide password" : "Show password";
}

function showSignIn() {
    setMode(false);
    account.hidden = true;
    form.hidden = false;
    profileStatus.textContent = pendingSubmission ? "Sign in or create an account to save your results." : "";
    email.focus();
}

function showAuthError(error) {
    if (error?.status === 429) {
        profileStatus.textContent = "There have been too many attempts. Wait a few minutes before trying again.";
    } else if (!error || (error.status >= 400 && error.status < 500)) {
        profileStatus.textContent = creating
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

form.addEventListener("submit", async event => {
    event.preventDefault();
    const currentVisit = visit;
    submit.disabled = true;
    switchMode.disabled = true;
    profileStatus.textContent = creating ? "Creating your profile…" : "Signing in…";
    try {
        const credentials = { email: email.value.trim(), password: password.value };
        const auth = await getAuth();
        if (currentVisit !== visit || !dialog.open) return;
        const request = creating
            ? auth.signUp.email({ ...credentials, name: "SHAPE participant" })
            : auth.signIn.email(credentials);
        const { data, error } = await request;
        if (currentVisit !== visit) return;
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
        submit.disabled = false;
        switchMode.disabled = false;
    }
});

switchMode.addEventListener("click", () => {
    password.value = "";
    profileStatus.textContent = creating ? "" : "Use at least 8 characters for your password.";
    setMode(!creating);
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
