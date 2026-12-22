import { button, managedWorkshops, refreshMemberships, request } from "./workshop-client.mjs";
import { scanImage, scanPreview } from "./paper-image.mjs";

const byId = id => document.getElementById(id);
const layout = PAPER_LAYOUT;
const pilot = window.ShapePilot;
const selectWorkshop = byId("leader-workshop");
const status = byId("leader-status");
const importStatus = byId("leader-import-status");
const roster = byId("leader-roster-view");
const search = byId("leader-search");
const linkSaved = byId("leader-link-saved");
const linkForm = byId("leader-link-saved-form");
const detail = byId("leader-detail");
const downloadPdf = byId("leader-download-pdf");
const workspace = byId("leader-workspace");
const answersForm = byId("leader-answers");
const questions = new Map();
const scannedPages = new Set();
const review = new Set();
let selectedWorkshop;
let current;
let viewRevision = 0;
let busy = false;
let edited = false;

const path = () => "/" + selectedWorkshop.id;
const personPath = () => path() + "/roster/" + current.id;

function setBusy(value) {
    busy = value;
    for (const button of byId("leader-intake").querySelectorAll("button")) button.disabled = value;
}

function resetDetail() {
    viewRevision += 1;
    current = null;
    detail.hidden = true;
    downloadPdf.hidden = true;
    downloadPdf.disabled = false;
    roster.hidden = false;
    byId("leader-person").textContent = "";
    byId("leader-summary").replaceChildren();
    byId("leader-questions").replaceChildren();
    byId("leader-edit-history").replaceChildren();
    byId("leader-edit-questions").open = false;
    byId("leader-claim-result").hidden = true;
    byId("leader-claim-value").textContent = "";
    questions.clear();
    scannedPages.clear();
    review.clear();
    importStatus.textContent = "";
    edited = false;
    setBusy(false);
}

function canLeave() {
    return !edited || confirm("Leave this participant and discard unsaved response edits?");
}

function listItem(text) {
    const item = document.createElement("li");
    item.textContent = text;
    return item;
}

function completion(result) {
    if (!result.answered) return result.hasScores ? "Saved results" : "Awaiting responses";
    return result.answered < pilot.questionOrder.length ? `Partial · ${result.answered} answered` : "Results ready";
}

function filterRoster() {
    const query = search.value.trim().toLocaleLowerCase();
    const items = Array.from(byId("leader-roster").children);
    for (const item of items) item.hidden = !item.dataset.participantName.includes(query);
    byId("leader-search-empty").hidden = !items.length || items.some(item => !item.hidden);
}

async function loadRoster() {
    if (!selectedWorkshop) return;
    const revision = viewRevision;
    const { participants, role } = await request(path() + "/roster");
    if (revision !== viewRevision) return;
    const list = byId("leader-roster");
    list.replaceChildren();
    byId("leader-add").hidden = role !== "owner" && role !== "helper";
    linkSaved.hidden = role !== "owner";
    byId("leader-roster-empty").hidden = Boolean(participants.length);
    byId("leader-search-field").hidden = !participants.length;
    for (const member of participants) {
        const item = listItem("");
        item.dataset.participantName = member.participantName.toLocaleLowerCase();
        item.append(button(`${member.participantName} · ${completion(member)}`, () => act(() => openParticipant(member.id))));
        list.append(item);
    }
    filterRoster();
}

async function loadStaff() {
    const revision = viewRevision;
    const { staff } = await request(path() + "/staff");
    if (revision !== viewRevision) return;
    const list = byId("leader-staff-list");
    list.replaceChildren(...staff.map(({ profileId, role }) => {
        const item = listItem(`${profileId} · ${role} `);
        item.append(button("Remove access", () => act(async () => {
            await request(path() + "/staff", { profileId, role: "remove" });
            await loadStaff();
        })));
        return item;
    }));
}

function showSummary(result) {
    const summary = byId("leader-summary");
    const ranked = pilot.rankResults(result.categories, result.version).filter(gift => gift.rank != null);
    const limit = pilot.scoreLimit(result.version);
    if (result.categories.length) {
        const heading = document.createElement("h3");
        heading.textContent = "Category averages";
        const list = document.createElement("ul");
        for (const category of result.categories) {
            const score = category.average == null ? "No average yet" : `${pilot.formatScore(category.average)} / ${limit}`;
            list.append(listItem(`${category.name} · ${score}`));
        }
        summary.append(heading, list);
    }
    if (!ranked.length) {
        const message = document.createElement("p");
        message.textContent = "No ranked gifts yet.";
        summary.append(message);
        return;
    }
    const heading = document.createElement("h3");
    heading.textContent = "Ranked gifts";
    const list = document.createElement("ul");
    for (const gift of ranked) {
        list.append(listItem(`${gift.rank}. ${gift.name} · ${pilot.formatFamilyScore(gift, result.version)} / ${limit}`));
    }
    summary.append(heading, list);
}

function renderQuestions(answers) {
    const container = byId("leader-questions");
    for (const [index, item] of pilot.questionOrder.entries()) {
        const key = "q" + item;
        const label = document.createElement("label");
        label.className = "profile-field";
        const prompt = document.createElement("span");
        prompt.textContent = `${index + 1}. ${pilot.questionText[item]}`;
        const select = document.createElement("select");
        select.name = key;
        select.add(new Option("Blank", ""));
        for (const [value, text] of pilot.choices[pilot.itemTypes.get(item)]) select.add(new Option(text, value));
        select.value = answers[key] ?? "";
        select.addEventListener("change", () => {
            edited = true;
            if (select.value === "review") return;
            review.delete(key);
            label.removeAttribute("data-review");
            select.querySelector('option[value="review"]')?.remove();
            label.querySelector("small")?.remove();
        });
        label.append(prompt, select);
        container.append(label);
        questions.set(key, { label, select });
    }
}

async function openParticipant(id) {
    resetDetail();
    const revision = viewRevision;
    const { result } = await request(path() + "/roster/" + id);
    if (revision !== viewRevision) return;
    current = result;
    byId("leader-person").textContent = result.participantName;
    byId("leader-completion").textContent = `${completion(result)} · ${new Date(result.updatedAt).toLocaleDateString()}`;
    downloadPdf.hidden = !result.canExportPdf;
    byId("leader-intake").hidden = !result.answers;
    if (result.answers) {
        renderQuestions(result.answers);
        byId("leader-claim-code").hidden = !result.answered || !result.canClaim;
        byId("leader-edit-history").replaceChildren(...result.edits.map(edit =>
            listItem(`Updated ${new Date(edit.changedAt).toLocaleString()} by profile ${edit.actorId}`)));
    }
    showSummary(result);
    roster.hidden = true;
    detail.hidden = false;
    byId("leader-person").focus();
}

function mergePage(page) {
    if (scannedPages.has(page.number)) return `Page ${page.number} was already imported in this review.`;
    scannedPages.add(page.number);
    for (const row of page.rows) {
        const { label, select } = questions.get(row.key);
        const detected = pilot.upgradeV2Answer(row.value) ?? "";
        const previous = select.value;
        if (row.value !== null && (!detected || !previous || previous === detected)) {
            if (detected) select.value = detected;
            continue;
        }
        review.add(row.key);
        label.setAttribute("data-review", "");
        const message = document.createElement("small");
        const previousText = select.selectedOptions[0]?.textContent || "Blank";
        const detectedText = Array.from(select.options).find(option => option.value === detected)?.textContent;
        message.textContent = row.value === null ? `Unclear mark. Current response is ${previousText}.`
            : `Current response is ${previousText}. Import found ${detectedText}.`;
        select.add(new Option("Choose a response…", "review"), 0);
        select.value = "review";
        label.append(message);
        if (page.sample) {
            const marks = document.createElement("div");
            marks.className = "paper-marks";
            const split = layout.columns[3] - 8;
            marks.append(scanPreview(page.sample, row, layout.columns[0] - 10, split),
                scanPreview(page.sample, row, split, layout.width - 4));
            label.append(marks);
        }
    }
    edited = true;
}

async function importFiles(input) {
    const files = Array.from(input.files);
    input.value = "";
    if (!files.length || busy || !current) return;
    const revision = viewRevision;
    setBusy(true);
    byId("leader-edit-questions").open = true;
    const errors = [];
    try {
        for (const file of files) {
            importStatus.textContent = `Reading ${file.name}…`;
            try {
                const pages = file.type === "application/pdf" || /\.pdf$/i.test(file.name)
                    ? (await import("./inventory-pdf-reader.mjs")).scanInventoryPdf(file, layout)
                    : [await scanImage(file, layout)];
                for await (const page of pages) {
                    if (revision !== viewRevision) return;
                    const issue = page.error || mergePage(page);
                    if (issue) errors.push(issue);
                }
            } catch (error) {
                if (revision !== viewRevision) return;
                errors.push(`${file.name} — ${error.message}`);
            }
        }
        importStatus.textContent = [`${scannedPages.size} of ${layout.pages.length} pages read · ${review.size} to review`, ...errors].join("\n");
        if (review.size) questions.get(review.values().next().value).select.focus();
    } finally {
        if (revision === viewRevision) setBusy(false);
    }
}

async function act(action) {
    try {
        await action();
    } catch (error) {
        status.textContent = error.message;
    }
}

async function chooseWorkshop(id) {
    resetDetail();
    status.textContent = "";
    selectedWorkshop = managedWorkshops().find(workshop => workshop.id === id);
    workspace.hidden = !selectedWorkshop;
    byId("leader-roster").replaceChildren();
    search.value = "";
    byId("leader-search-field").hidden = true;
    byId("leader-search-empty").hidden = true;
    byId("leader-staff-list").replaceChildren();
    byId("leader-add").reset();
    byId("leader-staff-form").reset();
    linkForm.reset();
    linkSaved.hidden = true;
    linkSaved.open = false;
    byId("leader-add").hidden = true;
    byId("leader-invite").hidden = !selectedWorkshop?.accepting;
    byId("leader-staff").hidden = selectedWorkshop?.role !== "owner";
    if (!selectedWorkshop) {
        status.textContent = "Your profile doesn’t have access to a leader dashboard.";
        return;
    }
    selectWorkshop.value = selectedWorkshop.id;
    await loadRoster();
    if (selectedWorkshop?.role === "owner") await loadStaff();
}

function showWorkshops() {
    const workshops = managedWorkshops();
    selectWorkshop.replaceChildren(...workshops.map(workshop => new Option(`${workshop.title} · ${workshop.churchName}`, workshop.id)));
    if (workshops.some(workshop => workshop.id === selectedWorkshop?.id && workshop.role === selectedWorkshop.role)) {
        workspace.hidden = false;
        selectWorkshop.value = selectedWorkshop.id;
        return;
    }
    act(() => chooseWorkshop(workshops[0]?.id));
}

export function openDashboard() {
    act(async () => {
        status.textContent = "Opening your workshop…";
        try {
            await refreshMemberships();
        } catch (error) {
            workspace.hidden = true;
            throw error;
        }
        if (selectedWorkshop) {
            status.textContent = "";
            if (!current) await loadRoster();
        }
    });
}

window.addEventListener("shape-workshop-memberships", showWorkshops);
window.addEventListener("shape-workshop-profile", () => {
    status.textContent = "";
    workspace.hidden = true;
    resetDetail();
});

search.addEventListener("input", filterRoster);

selectWorkshop.addEventListener("change", () => {
    if (!canLeave()) selectWorkshop.value = selectedWorkshop.id;
    else act(() => chooseWorkshop(selectWorkshop.value));
});

byId("leader-back").addEventListener("click", () => {
    if (!canLeave()) return;
    resetDetail();
    act(loadRoster);
});

downloadPdf.addEventListener("click", async () => {
    if (!current?.canExportPdf || downloadPdf.disabled) return;
    const revision = viewRevision;
    const url = personPath() + "/pdf";
    downloadPdf.disabled = true;
    status.textContent = "";
    try {
        const [{ downloadResultsPdf }, { result }] = await Promise.all([
            import("./results-pdf.mjs"), request(url)
        ]);
        if (revision === viewRevision) await downloadResultsPdf(result);
    } catch (error) {
        if (revision === viewRevision) status.textContent = error.message || "The PDF couldn’t be prepared. Please try again.";
    } finally {
        if (revision === viewRevision) downloadPdf.disabled = false;
    }
});

byId("leader-copy-link").addEventListener("click", () => act(async () => {
    const url = new URL("/", location.origin);
    url.searchParams.set("workshop", selectedWorkshop.inviteCode);
    await navigator.clipboard.writeText(url.href);
    status.textContent = "Workshop signup link copied.";
}));

byId("leader-staff-form").addEventListener("submit", event => {
    event.preventDefault();
    act(async () => {
        await request(path() + "/staff", { profileId: byId("staff-id").value.trim(), role: byId("staff-role").value });
        byId("leader-staff-form").reset();
        await loadStaff();
    });
});

linkForm.addEventListener("submit", async event => {
    event.preventDefault();
    const submit = linkForm.querySelector('button[type="submit"]');
    if (submit.disabled || linkSaved.hidden || !selectedWorkshop) return;
    submit.disabled = true;
    const revision = viewRevision;
    const workshopPath = path();
    status.textContent = "Looking up the saved result…";
    try {
        const { id, alreadyLinked } = await request(workshopPath + "/link-saved", {
            email: byId("leader-link-email").value.trim(),
            participantName: byId("leader-link-name").value.trim()
        });
        if (revision !== viewRevision) return;
        linkForm.reset();
        linkSaved.open = false;
        search.value = "";
        status.textContent = alreadyLinked ? "This result is already on the roster." : "Saved result linked to this workshop.";
        await act(() => openParticipant(id));
    } catch (error) {
        if (revision === viewRevision) status.textContent = error.message;
    } finally {
        submit.disabled = false;
    }
});

byId("leader-add").addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('button[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    const revision = viewRevision;
    act(async () => {
        try {
            const { id } = await request(path() + "/roster", { participantName: byId("leader-name").value, shared: byId("leader-consent").checked });
            if (revision !== viewRevision) return;
            form.reset();
            await openParticipant(id);
        } finally {
            submit.disabled = false;
        }
    });
});

for (const [controlId, inputId] of [["leader-camera", "leader-camera-file"], ["leader-upload", "leader-files"]]) {
    const input = byId(inputId);
    byId(controlId).addEventListener("click", () => input.click());
    input.addEventListener("change", () => importFiles(input));
}

answersForm.addEventListener("submit", event => {
    event.preventDefault();
    if (busy || !current) return;
    if (review.size) {
        importStatus.textContent = "Review the marked questions before saving.";
        byId("leader-edit-questions").open = true;
        questions.get(review.values().next().value).select.focus();
        return;
    }
    const revision = viewRevision;
    const id = current.id;
    const answers = Object.fromEntries(Array.from(new FormData(answersForm)).filter(([, value]) => value));
    setBusy(true);
    act(async () => {
        try {
            await request(personPath() + "/answers", { answers, revision: current.revision });
            if (revision !== viewRevision) return;
            await openParticipant(id);
            status.textContent = "Responses saved.";
        } finally {
            if (revision === viewRevision) setBusy(false);
        }
    });
});

byId("leader-claim-code").addEventListener("click", () => act(async () => {
    if (!current || busy) return;
    const revision = viewRevision;
    const { code } = await request(personPath() + "/claim-code", {});
    if (revision !== viewRevision) return;
    byId("leader-claim-value").textContent = code;
    byId("leader-claim-result").hidden = false;
}));

showWorkshops();
