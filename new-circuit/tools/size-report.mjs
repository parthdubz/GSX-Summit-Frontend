// Production bundle report: raw, gzip and brotli sizes of everything in dist/ against the PRD budgets (section 9.2).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const dist = 'dist';
const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    fs.statSync(p).isDirectory() ? walk(p) : files.push(p);
  }
})(dist);

const kb = (n) => (n / 1024).toFixed(2) + ' KB';
const groups = { js: 0, css: 0, html: 0, audio: 0, image: 0, font: 0, other: 0 };
const rows = [];
for (const f of files) {
  const buf = fs.readFileSync(f);
  const gz = zlib.gzipSync(buf, { level: 9 }).length;
  const br = zlib.brotliCompressSync(buf).length;
  const ext = path.extname(f).slice(1);
  const g = ext === 'js' ? 'js' : ext === 'css' ? 'css' : ext === 'html' ? 'html' : /mp3|ogg|wav/.test(ext) ? 'audio' : /png|jpe?g|webp|gif|svg|ico/.test(ext) ? 'image' : /woff2?|ttf/.test(ext) ? 'font' : 'other';
  groups[g] += gz;
  rows.push([f.replace(/\\/g, '/'), buf.length, gz, br]);
}
console.log('file'.padEnd(34), 'raw'.padStart(11), 'gzip'.padStart(11), 'brotli'.padStart(11));
for (const [f, raw, gz, br] of rows) console.log(f.padEnd(34), kb(raw).padStart(11), kb(gz).padStart(11), kb(br).padStart(11));
const total = Object.values(groups).reduce((a, b) => a + b, 0);
const check = (name, used, budget) => console.log(`${used <= budget * 1024 ? 'OK  ' : 'OVER'} ${name.padEnd(32)} ${kb(used).padStart(10)} / ${budget} KB`);
console.log('\nBudgets (gzip transfer):');
check('Initial JavaScript', groups.js, 100);
check('Initial CSS', groups.css, 30);
check('JS + CSS + HTML (excl. fonts/audio)', groups.js + groups.css + groups.html + groups.other + groups.image, 150);
check('Fonts', groups.font, 100);
check('Audio', groups.audio, 500);
check('Images', groups.image, 100);
check('Total initial transfer', total, 300);
