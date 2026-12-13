import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { build } from "esbuild";
import { layout } from "./paper-layout.mjs";

await mkdir("dist/assets", { recursive: true });
const inventoryPdf = await readFile("output/pdf/SHAPE-inventory.pdf");
if (!inventoryPdf.includes("/Subject (" + layout.revision + ")")) {
    throw new Error("The inventory changed. Run python make-inventory.py and include the updated PDF.");
}
// Form changes need a fresh download URL even when the scanner layout stays the same.
const revision = data => createHash("sha256").update(data).digest("hex").slice(0, 12);
const paperFile = "SHAPE-inventory-" + revision(inventoryPdf) + ".pdf";
const pdfWorker = await readFile("node_modules/pdfjs-dist/build/pdf.worker.min.mjs");
const pdfWorkerFile = "pdf-worker-" + revision(pdfWorker) + ".mjs";
const source = (await readFile("spiritual-gifts-pilot.html", "utf8")).replace(/\r\n/g, "\n");
const guide = (await readFile("gift-guide.html", "utf8")).replace(/\r\n/g, "\n");
const pilotScript = (await readFile("pilot-results.js", "utf8")).replace(/\r\n/g, "\n");
const pilotHash = revision(pilotScript);
const { metafile } = await build({
    entryPoints: ["profile-client.mjs", "app-client.mjs"],
    define: { PAPER_LAYOUT: JSON.stringify(layout), PDF_WORKER_URL: JSON.stringify("/assets/" + pdfWorkerFile) },
    entryNames: "[name]-[hash]",
    metafile: true,
    outdir: "dist/assets",
    bundle: true,
    splitting: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2022"
});
const profileEntry = Object.keys(metafile.outputs).find(path => metafile.outputs[path].entryPoint === "profile-client.mjs");
const appEntry = Object.keys(metafile.outputs).find(path => metafile.outputs[path].entryPoint === "app-client.mjs");
if (!appEntry) throw new Error("The app entry point is missing from the build.");
if (!profileEntry) throw new Error("The profile entry point is missing from the build.");
let page = source
    .replace("    <!-- Gift Guide view -->", () => guide.trimEnd())
    .replaceAll('href="output/pdf/SHAPE-inventory.pdf"', `href="/assets/${paperFile}"`)
    .replace("</body>", `    <script type="module" src="/assets/${basename(appEntry)}"></script>\n</body>`)
    .replace('src="pilot-results.js"', `src="/pilot-results.js?v=${pilotHash}"`)
    .replace("</body>", `    <script type="module" src="/assets/${basename(profileEntry)}"></script>\n</body>`);

const staticFiles = ["theme.css", "theme.js", "app.css", "manifest.webmanifest"];
// A new document can load while the previous offline cache still controls the tab.
const staticUrls = await Promise.all(staticFiles.map(async file =>
    "/" + file + "?v=" + revision(await readFile(file))
));
staticFiles.forEach((file, index) => {
    page = page.replace('="' + file + '"', '="' + staticUrls[index] + '"');
});
const icons = ["shape-180.png", "shape-192.png", "shape-512.png"];
await Promise.all([
    writeFile("dist/assets/" + paperFile, inventoryPdf),
    writeFile("dist/assets/" + pdfWorkerFile, pdfWorker),
    writeFile("dist/index.html", page),
    writeFile("dist/spiritual-gifts-pilot.html", page),
    writeFile("dist/gift-guide.html", page),
    writeFile("dist/pilot-results.js", pilotScript),
    ...staticFiles.map(file => copyFile(file, "dist/" + file)),
    ...icons.map(file => copyFile("icons/" + file, "dist/assets/" + file))
]);

// Use only this build's outputs, even when dist contains older hashed bundles.
const assets = [
    "/", ...staticUrls, "/pilot-results.js?v=" + pilotHash,
    ...[paperFile, ...icons, ...Object.keys(metafile.outputs).map(path => basename(path))]
        .map(file => "/assets/" + file)
];
const worker = await readFile("sw.js", "utf8");
const hash = createHash("sha256").update(worker).update(JSON.stringify(assets));
for (const asset of assets) {
    const path = asset === "/" ? "/index.html" : asset.split("?")[0];
    hash.update(await readFile("dist" + path));
}
const cacheName = "shape-public-" + hash.digest("hex").slice(0, 16);
await writeFile("dist/sw.js", `const CACHE_NAME = "${cacheName}";\nconst ASSETS = ${JSON.stringify(assets)};\n${worker}`);
