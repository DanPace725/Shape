import { readPage } from "./paper-reader.mjs";

const layout = PAPER_LAYOUT;
const byId = id => document.getElementById(id);
const pages = new Map();
const review = byId("paper-review");
const status = byId("paper-status");
const apply = byId("paper-apply");
const reset = byId("paper-reset");
const camera = byId("paper-camera");
const upload = byId("paper-upload");
const check = byId("paper-check");
const back = byId("paper-back");
const pageButtons = new Map();
let selectedPage;
let reading = false;
let scanRevision = 0;

for (const { number } of layout.pages) {
    const button = document.createElement("button");
    button.type = "button";
    button.append(String(number), document.createElement("small"));
    button.onclick = () => {
        selectedPage = number;
        update();
        const heading = pages.get(number).section.querySelector(".page-heading");
        heading.focus({ preventScroll: true });
        heading.scrollIntoView({ block: "start" });
    };
    pageButtons.set(number, button);
    byId("paper-index").append(button);
}

async function scan(file) {
    let image;
    try {
        image = await createImageBitmap(file);
    } catch {
        throw new Error("Couldn’t open that photo. Try a JPEG or PNG file.");
    }
    const scale = Math.min(1, 2000 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    const w = canvas.width = Math.round(image.width * scale);
    const h = canvas.height = Math.round(image.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(image, 0, 0, w, h);
    image.close();
    const { data } = ctx.getImageData(0, 0, w, h);
    const gray = new Uint8Array(w * h);
    for (let i = 0; i < gray.length; i++) {
        gray[i] = (data[i*4] + 2*data[i*4+1] + data[i*4+2]) / 4;
    }
    return readPage(gray, w, h, layout);
}

// Only retain small corrected strips in the review. Each shows the actual
// circles and labels, even when detection was confident.
function preview(sample, row, start, end) {
    const canvas = document.createElement("canvas");
    const w = canvas.width = (end - start) * 2;
    const h = canvas.height = 40;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(w, h);
    for (let i = 0; i < w*h; i++) {
        const gray = sample(start + (i % w)/2, row.y - 10 + Math.floor(i/w)/2);
        image.data[i*4] = image.data[i*4+1] = image.data[i*4+2] = gray;
        image.data[i*4+3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    canvas.setAttribute("aria-label", "Question " + row.number + (start < layout.columns[0] ? ", first three options" : ", last three options"));
    return canvas;
}

function update() {
    review.hidden = !pages.size;
    back.hidden = !selectedPage;
    let unresolved = 0, answered = 0;
    for (const [number, button] of pageButtons) {
        const page = pages.get(number);
        const rows = page?.rows ?? [];
        const count = rows.filter(row => row.value === null).length;
        unresolved += count;
        answered += rows.filter(row => row.value).length;
        const label = !page ? "Missing" : count ? count + " to check" : "Scanned";
        button.lastElementChild.textContent = label;
        button.disabled = !page;
        button.setAttribute("aria-label", "Page " + number + ", " + label);
        button.setAttribute("aria-pressed", String(number === selectedPage));
        button.toggleAttribute("data-unclear", count > 0);
        if (page) page.section.hidden = number !== selectedPage;
    }
    byId("paper-count").textContent = pages.size + " of " + layout.pages.length + " pages · " + answered +
        " answered" + (unresolved ? " · " + unresolved + " unclear" : "") +
        (!unresolved && !answered && pages.size ? ". Add an answer to see results." : "");
    check.hidden = unresolved === 0;
    check.textContent = "Check unclear marks (" + unresolved + ")";
    apply.hidden = unresolved > 0;
    apply.disabled = reading || unresolved > 0 || !answered;
    reset.disabled = upload.disabled = camera.disabled = reading;
    for (const button of byId("paper-pages").querySelectorAll("button")) button.disabled = reading;
}

function addPage({ number, rows, sample }) {
    if (pages.has(number)) throw new Error("Page " + number + " is already here. Remove it first to replace it.");
    const section = document.createElement("section");
    section.dataset.page = number;
    const header = document.createElement("div");
    header.className = "page-heading";
    header.tabIndex = -1;
    const title = document.createElement("h3");
    title.textContent = "Page " + number + " · Questions " + rows[0].number + "–" + rows.at(-1).number;
    header.append(title);
    section.append(header);
    for (const row of rows) {
        const container = document.createElement("div");
        container.className = "paper-row";
        const label = document.createElement("label");
        label.htmlFor = "scan-" + row.key;
        label.textContent = row.number + ". " + row.text;
        const select = document.createElement("select");
        select.id = label.htmlFor;
        select.required = true;
        if (row.value === null) select.add(new Option("Choose an answer…", "", true, true));
        select.add(new Option("Blank", "blank"));
        for (const [value, name] of layout.choices[row.type]) select.add(new Option(name, value));
        select.value = row.value === "" ? "blank" : row.value ?? "";
        select.onchange = () => {
            row.value = select.value === "blank" ? "" : select.value || null;
            update();
        };
        const marks = document.createElement("div");
        marks.className = "paper-marks";
        const split = layout.columns[3] - 8;
        marks.append(preview(sample, row, layout.columns[0]-10, split), preview(sample, row, split, layout.width-4));
        container.append(label, select, marks);
        section.append(container);
    }
    const remove = document.createElement("button");
    remove.className = "text-button";
    remove.textContent = "Remove page " + number;
    remove.onclick = () => {
        pages.delete(number);
        section.remove();
        selectedPage = undefined;
        status.textContent = "";
        update();
        camera.focus();
    };
    header.append(remove);
    pages.set(number, { rows, number, section });
    const next = layout.pages.find(p => p.number > number && pages.has(p.number));
    byId("paper-pages").insertBefore(section, pages.get(next?.number)?.section ?? null);
}

async function importPhotos(input) {
    const files = [...input.files];
    input.value = "";
    if (!files.length || reading) return;
    const revision = scanRevision;
    reading = true;
    update();
    const errors = [];
    for (const [i, file] of files.entries()) {
        status.textContent = "Reading photo " + (i+1) + " of " + files.length + "…";
        try {
            const page = await scan(file);
            if (revision !== scanRevision) return;
            addPage(page);
            update();
        } catch (error) {
            if (revision !== scanRevision) return;
            errors.push("Photo " + (i+1) + " — " + error.message);
        }
    }
    status.textContent = errors.join("\n");
    reading = false;
    update();
}

function discard() {
    scanRevision += 1;
    reading = false;
    pages.clear();
    selectedPage = undefined;
    byId("paper-pages").replaceChildren();
    status.textContent = "";
    update();
}

window.addEventListener("shape-profile-changed", discard);

for (const [button, input] of [[camera, byId("camera-file")], [upload, byId("paper-files")]]) {
    button.onclick = () => input.click();
    input.onchange = () => importPhotos(input);
}
check.onclick = () => {
    const pending = byId("paper-pages").querySelector("select:invalid");
    if (!pending) return;
    selectedPage = Number(pending.closest("section").dataset.page);
    update();
    pending.focus({ preventScroll: true });
    pending.scrollIntoView({ block: "center" });
};
back.onclick = () => {
    pageButtons.get(selectedPage).focus({ preventScroll: true });
    byId("paper-index").scrollIntoView({ block: "center" });
};
reset.onclick = () => {
    if (!confirm("Discard all scanned pages and corrections?")) return;
    discard();
    camera.focus();
};
apply.onclick = () => {
    const rows = [...pages.values()].flatMap(page => page.rows).map(({ key, value }) => ({
        key, value: window.ShapePilot.upgradeV2Answer(value) ?? ""
    }));
    const current = window.shapeInventory.answers();
    const changes = rows.filter(row => current[row.key] && current[row.key] !== row.value).length;
    const kept = Object.keys(current).filter(key => !rows.some(row => row.key === key)).length;
    const warnings = [];
    if (pages.size < layout.pages.length) warnings.push("Only " + pages.size + " of " + layout.pages.length + " pages scanned.");
    if (changes) warnings.push("Existing answers to replace or clear: " + changes + ".");
    if (kept) warnings.push("Answers kept from other pages: " + kept + ". Check that these are for the same person.");
    if (warnings.length && !confirm(warnings.join("\n") + "\nApply these answers?")) return;
    byId("paper").dispatchEvent(new CustomEvent("paper-applied", { detail: rows }));
    discard();
};
update();
