import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

await mkdir("dist/assets", { recursive: true });
const source = (await readFile("spiritual-gifts-pilot.html", "utf8")).replace(/\r\n/g, "\n");
const page = source.replace("</body>", '    <script type="module" src="/assets/profile-client.js"></script>\n</body>');

await Promise.all([
    writeFile("dist/index.html", page),
    writeFile("dist/spiritual-gifts-pilot.html", page),
    copyFile("pilot-results.js", "dist/pilot-results.js"),
    build({
        entryPoints: ["profile-client.mjs"],
        outdir: "dist/assets",
        bundle: true,
        splitting: true,
        minify: true,
        format: "esm",
        platform: "browser",
        target: "es2022"
    })
]);
