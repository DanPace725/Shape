import { PDFDocument } from "pdf-lib";
import { scanCanvas } from "./paper-image.mjs";

export async function filledInventory(bytes, layout) {
    const document = await PDFDocument.load(bytes);
    if (document.getSubject() !== layout.revision || document.getPageCount() !== layout.pages.length) return null;
    const form = document.getForm();
    if (!form.getFields().length) return null;
    return layout.pages.map(page => ({
        number: page.number,
        rows: page.rows.map(row => {
            const value = form.getRadioGroup(row.key).getSelected() ?? "";
            if (value && !layout.choices[row.type].some(([choice]) => choice === value)) throw new Error("This PDF has an unrecognized answer.");
            return { ...row, value };
        })
    }));
}

export async function* scanInventoryPdf(file, layout) {
    if (file.size > 40 * 1024 * 1024) throw new Error("This PDF is larger than 40 MB. Scan fewer pages at a time.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const filled = await filledInventory(bytes, layout).catch(() => null);
    if (filled) {
        yield* filled;
        return;
    }

    const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
    GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
    const task = getDocument({ data: bytes, isEvalSupported: false, enableXfa: false, useWasm: false });
    try {
        const pdf = await task.promise;
        if (pdf.numPages > layout.pages.length) throw new Error("Upload up to eight pages for one participant at a time.");
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
            try {
                const page = await pdf.getPage(pageNumber);
                const size = page.getViewport({ scale: 1 });
                const viewport = page.getViewport({ scale: 1800 / Math.max(size.width, size.height) });
                const canvas = document.createElement("canvas");
                canvas.width = Math.ceil(viewport.width);
                canvas.height = Math.ceil(viewport.height);
                await page.render({ canvas, viewport, background: "white" }).promise;
                const scan = scanCanvas(canvas, layout);
                yield scan;
            } catch (error) {
                yield { error: `PDF page ${pageNumber} — ${error.message}` };
            }
        }
    } finally {
        await task.destroy();
    }
}
