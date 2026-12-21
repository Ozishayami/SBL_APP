// Copies pdf.js (used in the browser to turn slide PDFs into page images) into public/pdfjs.
// Runs before dev and build; the copy is not committed.
import { cpSync, mkdirSync } from "node:fs";
const from = new URL("../node_modules/pdfjs-dist/build/", import.meta.url);
const to = new URL("../public/pdfjs/", import.meta.url);
mkdirSync(to, { recursive: true });
for (const f of ["pdf.min.mjs", "pdf.worker.min.mjs"]) cpSync(new URL(f, from), new URL(f, to));
console.log("pdf.js copied to public/pdfjs");
