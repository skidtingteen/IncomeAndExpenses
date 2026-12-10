import { build } from 'esbuild';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(root, 'src');
const out = path.join(root, 'docs');

fs.mkdirSync(out, { recursive: true });

// 1. Bundle the app (JSX compiled ahead of time — no Babel in the browser).
await build({
  entryPoints: [path.join(src, 'main.jsx')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2019'],
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.css': 'empty' }, // styles.css is compiled separately by Tailwind
  outfile: path.join(out, 'app.js'),
  legalComments: 'none',
});
console.log('✓ app.js bundled');

// 2. Compile Tailwind + our theme CSS.
execSync(
  `npx tailwindcss -c "${path.join(root, 'tailwind.config.js')}" ` +
  `-i "${path.join(src, 'styles.css')}" -o "${path.join(out, 'styles.css')}" --minify`,
  { stdio: 'inherit', cwd: root }
);
console.log('✓ styles.css compiled');

// 3. Copy static files.
for (const f of ['index.html', 'manifest.webmanifest']) {
  fs.copyFileSync(path.join(src, f), path.join(out, f));
}
// Stop GitHub Pages from running the files through Jekyll.
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log('✓ static files copied');

// 4. Build the precache list from what is actually on disk.
function walk(dir, base = '') {
  const entries = [];
  for (const name of fs.readdirSync(dir)) {
    if (name === 'sw.js' || name.startsWith('.')) continue;
    const full = path.join(dir, name);
    const rel = base ? `${base}/${name}` : name;
    if (fs.statSync(full).isDirectory()) entries.push(...walk(full, rel));
    else entries.push(rel);
  }
  return entries;
}
const assets = walk(out).sort();
const precache = ['./', ...assets.map((a) => `./${a}`)];

// 5. Version = hash of every precached file, so any content change ships a new SW.
const hash = createHash('sha256');
for (const a of assets) hash.update(fs.readFileSync(path.join(out, a)));
const version = hash.digest('hex').slice(0, 12);

const sw = fs.readFileSync(path.join(src, 'sw.template.js'), 'utf8')
  .replace('__VERSION__', () => version)
  .replace('__PRECACHE__', () => JSON.stringify(precache, null, 2));
fs.writeFileSync(path.join(out, 'sw.js'), sw);

console.log(`✓ sw.js generated (version ${version}, ${precache.length} entries)`);
console.log('\nBuild complete -> docs/');
