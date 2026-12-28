import { gzipSync } from "node:zlib";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { TUNING } from "../lib/intro/tuning";

// Usage: NEXT_DIST_DIR=.next-x next build, then: npx tsx scripts/check-intro-budget.ts .next-x
// The intro lives in lazy chunks. This used to count only the chunk with the stage marker, which hid the debris, props and sound chunks and let them slip into the main page chunk unnoticed. Now:
//  1. every chunk with any intro marker, apart from the eager page chunk, counts against the lazy budget;
//  2. the eager page chunk must hold none of the heavy intro code (debris, props, sound schedule).
const dist = process.argv[2] ?? ".next";
const chunks = path.join(dist, "static", "chunks");
const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => (statSync(path.join(dir, name)).isDirectory() ? walk(path.join(dir, name)) : [path.join(dir, name)]));

const LAZY_MARKERS = ["data-intro-stage", "hexNut", "dscrape", "__introRender"];
const HEAVY_MARKERS = ["hexNut", "dscrape", "__introRender"];
const files = walk(chunks).filter((file) => file.endsWith(".js"));
const text = new Map(files.map((file) => [file, readFileSync(file, "utf8")]));
const isPage = (file: string) => /[\\/]app[\\/]page-/.test(file);

const intro = files.filter((file) => !isPage(file) && LAZY_MARKERS.some((m) => text.get(file)!.includes(m)));
const gzipKB = intro.reduce((sum, file) => sum + gzipSync(readFileSync(file)).length, 0) / 1024;
const leaked = files.filter((file) => isPage(file) && HEAVY_MARKERS.some((m) => text.get(file)!.includes(m)));
const pageKB = files.filter(isPage).reduce((sum, file) => sum + gzipSync(readFileSync(file)).length, 0) / 1024;

console.log(`intro lazy chunks: ${intro.map((file) => path.basename(file)).join(", ") || "none found"}`);
console.log(`intro lazy JS gzipped: ${gzipKB.toFixed(2)} KB (budget ${TUNING.budgetJsGzipKB} KB)`);
console.log(`eager page chunk gzipped: ${pageKB.toFixed(2)} KB, intro code in it: ${leaked.length ? "YES (" + leaked.map((file) => path.basename(file)).join(", ") + ")" : "none"}`);
if (intro.length === 0 || gzipKB > TUNING.budgetJsGzipKB || leaked.length > 0) process.exit(1);
