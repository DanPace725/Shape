import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { build } from "esbuild";

await mkdir("dist/assets", { recursive: true });
const source = (await readFile("spiritual-gifts-pilot.html", "utf8")).replace(/\r\n/g, "\n");
const pilotScript = (await readFile("pilot-results.js", "utf8")).replace(/\r\n/g, "\n");
const pilotHash = createHash("sha256").update(pilotScript).digest("hex").slice(0, 12);
const { metafile } = await build({
    entryPoints: ["profile-client.mjs"],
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
if (!profileEntry) throw new Error("The profile entry point is missing from the build.");
const page = source
    .replace('src="pilot-results.js"', `src="/pilot-results.js?v=${pilotHash}"`)
    .replace("</body>", `    <script type="module" src="/assets/${basename(profileEntry)}"></script>\n</body>`);

await Promise.all([
    writeFile("dist/index.html", page),
    writeFile("dist/spiritual-gifts-pilot.html", page),
    writeFile("dist/pilot-results.js", pilotScript),
    copyFile("gift-guide.html", "dist/gift-guide.html"),
    copyFile("theme.css", "dist/theme.css"),
    copyFile("theme.js", "dist/theme.js")
]);
