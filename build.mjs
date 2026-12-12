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
const paperFile = "SHAPE-inventory-" + layout.revision + ".pdf";
const source = (await readFile("spiritual-gifts-pilot.html", "utf8")).replace(/\r\n/g, "\n");
const pilotScript = (await readFile("pilot-results.js", "utf8")).replace(/\r\n/g, "\n");
const pilotHash = createHash("sha256").update(pilotScript).digest("hex").slice(0, 12);
const { metafile } = await build({
    entryPoints: ["profile-client.mjs", "paper-client.mjs"],
    define: { PAPER_LAYOUT: JSON.stringify(layout) },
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
const paperEntry = Object.keys(metafile.outputs).find(path => metafile.outputs[path].entryPoint === "paper-client.mjs");
if (!paperEntry) throw new Error("The paper entry point is missing from the build.");
if (!profileEntry) throw new Error("The profile entry point is missing from the build.");
const page = source
    .replace('href="output/pdf/SHAPE-inventory.pdf"', `href="/assets/${paperFile}"`)
    .replace("</body>", `    <script type="module" src="/assets/${basename(paperEntry)}"></script>\n</body>`)
    .replace('src="pilot-results.js"', `src="/pilot-results.js?v=${pilotHash}"`)
    .replace("</body>", `    <script type="module" src="/assets/${basename(profileEntry)}"></script>\n</body>`);

await Promise.all([
    writeFile("dist/assets/" + paperFile, inventoryPdf),
    writeFile("dist/index.html", page),
    writeFile("dist/spiritual-gifts-pilot.html", page),
    writeFile("dist/pilot-results.js", pilotScript),
    copyFile("gift-guide.html", "dist/gift-guide.html"),
    copyFile("theme.css", "dist/theme.css"),
    copyFile("theme.js", "dist/theme.js")
]);
