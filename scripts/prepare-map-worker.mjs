import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const source = require.resolve("maplibre-gl/dist/maplibre-gl-worker.mjs");
const output = new URL("../public/map-assets/", import.meta.url);
await mkdir(output, { recursive: true });
const worker = await readFile(source, "utf8");
await writeFile(new URL("maplibre-gl-worker.mjs", output), worker.replace(/\n\/\/# sourceMappingURL=[^\n]*$/, ""));
await copyFile(resolve(source, "../../LICENSE.txt"), new URL("MAPLIBRE-LICENSE.txt", output));
