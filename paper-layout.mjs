import { createHash } from "node:crypto";
import pilot from "./pilot-results.js";

// All dimensions are in points from the upper left. Both print and capture use this layout.
const { questionOrder, questionText, itemTypes, legacyChoices: choices } = pilot;
const counts = Array(8).fill(11);
const rowsTop = 120;
if (new Set(questionOrder).size !== itemTypes.size || counts.reduce((a, b) => a + b) !== questionOrder.length) {
    throw new Error("Check the inventory order and paper page breaks.");
}
let index = 0;
export const layout = {
    width: 612, height: 792, inset: 33, marker: 15, rowsTop,
    barcode: { x: 370, y: 33, step: 6, length: 32 },
    columns: [64, 206, 276, 341, 423, 502], radius: 5.6,
    // The printed form and its scanner barcodes still use the original answer codes.
    scoringVersion: 2, choices,
    pages: counts.map((count, i) => ({
        number: i + 1,
        rows: Array.from({ length: count }, (_, row) => {
            const id = questionOrder[index++];
            if (!questionText[id] || choices[itemTypes.get(id)]?.length !== 6) throw new Error("Invalid item " + id);
            const bottom = rowsTop + (736 - rowsTop) * (row + 1) / count;
            return { number: index, key: "q" + id, type: itemTypes.get(id), text: questionText[id], y: bottom - 14 };
        })
    }))
};
const hash = value => createHash("sha256").update(value).digest("hex");
layout.revision = hash(JSON.stringify(layout)).slice(0, 16);
for (const page of layout.pages) {
    const hex = hash(layout.revision + "/" + page.number).slice(0, 8);
    page.code = parseInt(hex, 16).toString(2).padStart(layout.barcode.length, "0");
}
