// Requires Poppler's pdftoppm. Exercise the actual PDF, including its printed rims.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { layout } from "../paper-layout.mjs";
import { readPage } from "../paper-reader.mjs";
import pilot from "../pilot-results.js";

const w = layout.width*2, h = layout.height*2;
const inventory = "output/pdf/SHAPE-inventory.pdf";
function render(n, input) {
    const bytes = execFileSync("pdftoppm", ["-r", "144", "-gray", "-singlefile", "-f", String(n),
        input ? "-" : inventory], { input, maxBuffer: 4000000, stdio: ["pipe", "pipe", "ignore"] });
    assert.match(bytes.toString("ascii", 0, 20), /^P5\s+1224\s+1584\s+255\s/);
    return bytes.subarray(-w*h);
}
function mark(image, row, index, radius = 9, covers = () => true) {
    const x = 2 * layout.columns[index], y = Math.round(row.y * 2);
    for (let i = -radius; i <= radius; i++) for (let j = -radius; j <= radius; j++) {
        if (i*i + j*j <= radius*radius && covers(i, j)) image[(y+j)*w + x+i] = 38;
    }
}

// Simulate a phone at a slight angle, with uneven lighting and quarter turns.
function photo(image, turn) {
    const width = w+180, height = h+180;
    const result = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const z = 1 + 0.00006 * (y-height/2);
        const u = Math.round((x-width/2 + 0.06*(y-height/2))/z + w/2);
        const v = Math.round((y-height/2 - 0.04*(x-width/2))/z + h/2);
        const index = [y*width+x, x*height+height-1-y, result.length-1-y*width-x, (width-1-x)*height+y][turn];
        result[index] = u < 0 || v < 0 || u >= w || v >= h ? 93 : (0.68 + 0.29*x/width)*image[v*w+u];
    }
    return readPage(result, turn%2 ? height : width, turn%2 ? width : height, layout);
}

// Check both the saved field values and what a printed, completed form would scan as.
const pdf = await PDFDocument.load(await readFile(inventory));
const form = pdf.getForm();
assert.equal(form.getFields().length, pilot.questionOrder.length + 1);
const name = form.getTextField("participantName");
assert.equal(name.isRequired(), false);
assert.ok(!name.getText());
assert.deepEqual(name.acroField.getWidgets().map(widget => widget.P()), pdf.getPages().map(page => page.ref));
name.setText("Jordan Rivera");
name.updateAppearances(await pdf.embedFont(StandardFonts.Helvetica));
for (const { rows } of layout.pages) for (const row of rows) {
    const group = form.getRadioGroup(row.key);
    const options = layout.choices[row.type].map(([value]) => value);
    assert.deepEqual(group.getOptions(), options);
    assert.equal(group.isRequired(), false);
    assert.equal(group.getSelected(), undefined);
    group.select(options[0]);
    group.select(options[row.number % options.length]);
}
const filled = await pdf.save({ updateFieldAppearances: false });
const saved = (await PDFDocument.load(filled)).getForm();
assert.equal(saved.getTextField("participantName").getText(), "Jordan Rivera");
const manual = new Map(), scanned = new Map();
for (const page of layout.pages) {
    const printed = readPage(render(page.number, filled), w, h, layout);
    for (const row of printed.rows) {
        const options = layout.choices[row.type];
        const expected = options[row.number % options.length][0];
        assert.equal(saved.getRadioGroup(row.key).getSelected(), expected);
        assert.equal(row.value, expected);
    }
    const pixels = render(page.number);
    assert.ok(readPage(pixels, w, h, layout).rows.every(row => row.value === ""));
    for (const row of page.rows) {
        const index = (row.number + Math.floor(row.number/6)) % 6;
        mark(pixels, row, index);
        const id = pilot.questionOrder[row.number - 1];
        manual.set("q" + id, pilot.choices[pilot.itemTypes.get(id)][index][0]);
    }
    const result = photo(pixels, page.number % 4);
    assert.equal(result.number, page.number);
    for (const row of result.rows) scanned.set(row.key, pilot.upgradeV2Answer(row.value));
}
assert.equal(scanned.size, 88);
assert.deepEqual(scanned, manual);
assert.deepEqual(pilot.calculateCategories(scanned), pilot.calculateCategories(manual));

const uneven = render(1);
const [mostlyFilled, justUnderHalf, competing, justOverHalf, compact] = layout.pages[0].rows;
mark(uneven, mostlyFilled, 1, 10, x => Math.abs(x) > 2);
mark(uneven, justUnderHalf, 3, 10, x => Math.abs(x) > 3);
mark(uneven, competing, 0, 10, x => Math.abs(x) > 2);
mark(uneven, competing, 2, 3);
mark(uneven, justOverHalf, 2, 10, x => x <= 0);
mark(uneven, compact, 0, 6, x => Math.abs(x) <= 4);
const expectedFill = [layout.choices[mostlyFilled.type][1][0], null, null,
    layout.choices[justOverHalf.type][2][0], layout.choices[compact.type][0][0], ""];
assert.deepEqual(readPage(uneven, w, h, layout).rows.slice(0, expectedFill.length).map(row => row.value), expectedFill);
assert.deepEqual(photo(uneven, 1).rows.slice(0, expectedFill.length).map(row => row.value), expectedFill);

const first = render(1);
const [a, b] = layout.pages[0].rows;
mark(first, a, 0);
mark(first, a, 2);
mark(first, b, 3, 3);
assert.deepEqual(readPage(first, w, h, layout).rows.slice(0, 2).map(row => row.value), [null, null]);
const noCode = first.slice();
for (let y = 48; y < 84; y++) noCode.fill(255, y*w+720, y*w+1130);
assert.throws(() => readPage(noCode, w, h, layout), /Page code/);
first.fill(255, 0, 90*w);
assert.throws(() => readPage(first, w, h, layout), /corners/);
console.log(`Passed all ${layout.pages.length} blank and filled pages, ${scanned.size} saved answers, scoring, uneven fills, ambiguous marks, missing code and cropped corners.`);
