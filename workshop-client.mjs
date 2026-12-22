const byId = id => document.getElementById(id);
const initialInvite = new URLSearchParams(location.search).get("workshop");
const privateChoice = byId("workshop-private");
const sharing = byId("workshop-sharing");
const save = byId("save-results");
const saveNote = byId("save-results-note");
const privateNote = saveNote.textContent;
const profileStatus = byId("profile-workshop-status");
const shareSaved = byId("workshop-share-saved");
const shareSavedForm = byId("workshop-share-saved-form");
const shareSavedName = byId("workshop-share-saved-name");
let invitation;
let userId;
let hasSavedResult = false;
let memberships = { managed: [], joined: [] };
let membershipRequest = 0;
let membershipLoaded = false;
let choiceChanged = false;

async function request(path, data) {
    const profile = userId;
    if (!profile) throw new Error("Sign in to continue.");
    const headers = { "X-SHAPE-Profile": profile };
    const options = data === undefined ? { headers } : {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(data)
    };
    const response = await fetch("/api/profile/workshops" + path, options);
    if (profile !== userId) throw new Error("Your profile changed. Open your workshop again.");
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Workshop details couldn’t load. Please try again.");
    return result;
}

function updateSave() {
    sharing.hidden = !invitation || !userId || !membershipLoaded;
    byId("participant-name-note").textContent = sharing.hidden ? "(optional)" : "(for workshop results)";
    save.textContent = sharing.hidden ? "Save to profile" : privateChoice.checked ? "Save privately" : "Save and share results";
    saveNote.textContent = sharing.hidden || privateChoice.checked ? privateNote
        : "Share your scores with workshop leaders and your detailed PDF with the workshop owner.";
}

function updateChoice() {
    const saved = memberships.joined.find(row => row.workshopId === invitation?.id);
    if (!choiceChanged) {
        privateChoice.checked = saved ? !saved.shared : false;
    }
    shareSaved.hidden = !invitation || !membershipLoaded || !hasSavedResult || Boolean(saved);
    updateSave();
}

async function loadInvite() {
    if (!initialInvite) return;
    const notices = [byId("login-workshop-notice"), byId("inventory-workshop-notice")];
    for (const notice of notices) {
        notice.hidden = false;
        notice.textContent = "Checking your workshop link…";
    }
    try {
        const response = await fetch("/api/workshop-invite/" + encodeURIComponent(initialInvite));
        if (!response.ok) throw new Error();
        invitation = await response.json();
        const disclosure = `When you share, ${invitation.churchName} leaders for ${invitation.title} can see your scores. The workshop owner can also download your full results PDF, including experience, interest, and feedback ratings. You can keep your results private and share them later.`;
        for (const notice of notices) notice.textContent = disclosure;
        byId("workshop-share-saved-description").textContent =
            `Share your saved scores with the ${invitation.churchName} leaders for ${invitation.title}. The workshop owner can download your full results PDF, including experience, interest, and feedback ratings.`;
        byId("workshop-paper-help").hidden = false;
        updateChoice();
    } catch {
        for (const notice of notices) notice.textContent = "This workshop link is unavailable. You can use SHAPE and save your results privately.";
    }
}

function button(label, handler) {
    const control = document.createElement("button");
    control.className = "secondary";
    control.type = "button";
    control.textContent = label;
    control.addEventListener("click", handler);
    return control;
}

function renderProfile() {
    const list = byId("profile-workshop-list");
    list.replaceChildren();
    for (const record of memberships.joined) {
        const item = document.createElement("li");
        const heading = document.createElement("strong");
        heading.textContent = `${record.title} · ${record.churchName}`;
        const access = document.createElement("p");
        access.textContent = record.shared ? "Scores shared with workshop leaders · PDF available to the workshop owner" : "Private";
        const actions = document.createElement("div");
        actions.className = "profile-actions";
        actions.append(button("View result", () => profileAction(async () => {
            const { result } = await request("/mine/" + record.id);
            if (!byId("profile-dialog").open) return;
            byId("profile-dialog").close();
            window.dispatchEvent(new CustomEvent("shape-workshop-result", { detail: result }));
        })));
        actions.append(button(record.shared ? "Keep private" : "Share scores and PDF", () => profileAction(async () => {
            await request("/mine/" + record.id + "/sharing", { shared: !record.shared, revision: record.revision });
            if (invitation?.id === record.workshopId) choiceChanged = false;
            await refreshMemberships();
            profileStatus.textContent = record.shared ? "Workshop access was removed." : "Shared with workshop leaders.";
        })));
        if (record.help) actions.append(button("End helper access", () => profileAction(async () => {
            await request("/mine/" + record.id + "/sharing", { shared: record.shared, stopHelp: true, revision: record.revision });
            if (invitation?.id === record.workshopId) choiceChanged = false;
            await refreshMemberships();
            profileStatus.textContent = "Helper access to individual answers was removed.";
        })));
        item.append(heading, access, actions);
        list.append(item);
    }
}

async function profileAction(action) {
    profileStatus.textContent = "";
    try {
        await action();
    } catch (error) {
        profileStatus.textContent = error.message;
    }
}

async function refreshMemberships() {
    const serial = ++membershipRequest;
    const data = await request("");
    if (serial !== membershipRequest) return;
    memberships = data;
    membershipLoaded = true;
    byId("leaders-link").hidden = !data.managed.length;
    byId("profile-workshops").hidden = false;
    byId("workshop-profile-id").textContent = userId;
    renderProfile();
    updateChoice();
    window.dispatchEvent(new Event("shape-workshop-memberships"));
}

window.addEventListener("shape-workshop-profile", event => {
    const next = event.detail;
    if (userId === next) return;
    userId = next;
    membershipRequest += 1;
    membershipLoaded = false;
    choiceChanged = false;
    hasSavedResult = false;
    memberships = { managed: [], joined: [] };
    byId("leaders-link").hidden = true;
    byId("profile-workshops").hidden = true;
    byId("workshop-profile-id").textContent = "";
    byId("workshop-claim").reset();
    shareSavedForm.reset();
    shareSaved.open = false;
    profileStatus.textContent = "";
    renderProfile();
    updateChoice();
    window.dispatchEvent(new Event("shape-workshop-memberships"));
    if (userId) refreshMemberships().catch(() => {});
});

byId("open-profile").addEventListener("click", () => {
    if (userId && navigator.onLine) refreshMemberships().catch(() => {});
});

byId("workshop-claim").addEventListener("submit", event => {
    event.preventDefault();
    profileAction(async () => {
        await request("/claim", {
            code: byId("workshop-claim-input").value.trim(), shared: !byId("workshop-claim-private").checked
        });
        byId("workshop-claim").reset();
        await refreshMemberships();
        profileStatus.textContent = "The paper result is linked to your profile.";
    });
});

shareSavedForm.addEventListener("submit", event => {
    event.preventDefault();
    const submit = shareSavedForm.querySelector('button[type="submit"]');
    if (submit.disabled || shareSaved.hidden) return;
    submit.disabled = true;
    profileAction(async () => {
        try {
            const shared = await request("/share-saved", {
                code: initialInvite, participantName: shareSavedName.value, shared: true
            });
            window.shapeWorkshops.saved(shared);
            shareSavedForm.reset();
            shareSaved.open = false;
            profileStatus.textContent = "Your saved result is now on the workshop dashboard.";
        } finally {
            submit.disabled = false;
        }
    });
});

privateChoice.addEventListener("change", () => {
    choiceChanged = true;
    updateSave();
});

window.shapeWorkshops = {
    profileResult(result) {
        hasSavedResult = Boolean(result);
        shareSavedName.value = result?.participantName ?? "";
        shareSaved.open = false;
        updateChoice();
    },
    selection() {
        if (invitation && userId && membershipLoaded) {
            const saved = memberships.joined.find(row => row.workshopId === invitation.id);
            return { code: initialInvite, shared: !privateChoice.checked,
                previousRevision: saved?.revision ?? null };
        }
    },
    saved(record) {
        choiceChanged = false;
        if (record && record.id === invitation?.id) {
            const existing = memberships.joined.find(row => row.workshopId === invitation.id);
            const updated = { shared: record.shared, help: record.help, revision: record.revision };
            if (existing) Object.assign(existing, updated);
            else memberships.joined.push({ id: record.resultId, workshopId: record.id, title: invitation.title,
                churchName: invitation.churchName, ...updated });
            renderProfile();
            updateChoice();
        }
        refreshMemberships().catch(() => {});
    }
};

loadInvite();

export { request, refreshMemberships, button };
export const managedWorkshops = () => memberships.managed;
