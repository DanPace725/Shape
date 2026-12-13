import { readPage } from "./paper-reader.mjs";

export function scanCanvas(canvas, layout) {
    const { width, height } = canvas;
    const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
    const gray = new Uint8Array(width * height);
    for (let i = 0; i < gray.length; i++) gray[i] = (data[i * 4] + 2 * data[i * 4 + 1] + data[i * 4 + 2]) / 4;
    return readPage(gray, width, height, layout);
}

export async function scanImage(file, layout) {
    let image;
    try {
        image = await createImageBitmap(file);
    } catch {
        throw new Error("Couldn’t open that photo. Try a JPEG or PNG file.");
    }
    try {
        const scale = Math.min(1, 2000 / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        const context = canvas.getContext("2d");
        context.fillStyle = "white";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        return scanCanvas(canvas, layout);
    } finally {
        image.close();
    }
}

export function scanPreview(sample, row, start, end) {
    const canvas = document.createElement("canvas");
    const width = canvas.width = (end - start) * 2;
    const height = canvas.height = 40;
    const context = canvas.getContext("2d");
    const pixels = context.createImageData(width, height);
    for (let i = 0; i < width * height; i++) {
        const gray = sample(start + (i % width) / 2, row.y - 10 + Math.floor(i / width) / 2);
        pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = gray;
        pixels.data[i * 4 + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Scanned marks for question " + row.number);
    return canvas;
}
