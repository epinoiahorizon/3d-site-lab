// Build a fully self-contained single-file 3D site: zero network at runtime.
// Usage: node build.mjs <src.html> <src.js> <out.html> [--minify]
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const [srcHtml, srcJs, outHtml, ...flags] = process.argv.slice(2);
if (!srcHtml || !srcJs || !outHtml) {
  console.error('usage: node build.mjs <src.html> <src.js> <out.html> [--minify]');
  process.exit(1);
}
const minify = flags.includes('--minify');

// 1. bundle three + addons + app code into one ES module string
const result = await build({
  entryPoints: [srcJs],
  bundle: true,
  format: 'esm',
  target: ['es2020', 'chrome100', 'safari15', 'firefox100'],
  write: false,
  minify,
  legalComments: 'none',
  loader: { '.js': 'js' },
});
const bundleJs = result.outputFiles[0].text;

// 2. inline it into the HTML, dropping the <script type="module" src=...> tag
let html = await readFile(srcHtml, 'utf8');
const tagRe = new RegExp(
  `\\s*<script[^>]*type=["']module["'][^>]*src=["'][^"']*${path
    .basename(srcJs)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>\\s*</script>`,
  'i'
);
if (!tagRe.test(html)) {
  console.error(`ERROR: could not find <script type="module" src="...${path.basename(srcJs)}"> in ${srcHtml}`);
  process.exit(1);
}
// Escape any closing script tag inside the bundle to avoid premature termination
const safeJs = bundleJs.replace(/<\/script/gi, '<\\/script');
// Use a replacer FUNCTION: `$&`, `$'`, `$1` inside minified code would otherwise be
// interpreted as replacement patterns and silently splice the document into itself.
html = html.replace(tagRe, () => `\n  <script type="module">\n${safeJs}\n  </script>`);

// 3. hard refusal: a shareable build must not FETCH anything at runtime.
// Comment/doc URLs inside three.js are harmless, so only real load sites count:
// script/link/img src or href, module specifiers, fetch(), import(), new URL(), Worker().
const loadRe = new RegExp(
  [
    String.raw`<script[^>]+src=["'](?!data:)([^"']+)`,
    String.raw`<link[^>]+href=["'](?!data:)([^"']+)`,
    String.raw`<img[^>]+src=["'](?!data:)([^"']+)`,
    String.raw`(?:import|fetch|importScripts)\s*\(\s*["']([^"']+)["']`,
    String.raw`from\s*["']([^"']+)["']`,
    String.raw`new\s+URL\s*\(\s*["']([^"']+)["']`,
    String.raw`url\(\s*["']?(?!data:|#)([^"')]+)`,
  ].join('|'),
  'gi'
);
const external = new Set();
for (const m of html.matchAll(loadRe)) {
  const url = m.slice(1).find((v) => v !== undefined);
  if (!url) continue;
  if (/^(data:|#|blob:|javascript:)/i.test(url)) continue;
  if (/^https?:\/\//i.test(url)) external.add(url);
}
if (external.size) {
  console.error('ERROR: build is NOT self-contained, external runtime loads remain:');
  for (const u of external) console.error('  ' + u);
  process.exit(2);
}
// Also catch any bare `import ... from 'pkg'` or `fetch('https://...')` escapes in the bundle
if (/(^|[\s;(])fetch\s*\(\s*["']https?:/i.test(html)) {
  console.error('ERROR: bundle contains a hardcoded fetch() to an external host.');
  process.exit(2);
}

await mkdir(path.dirname(outHtml), { recursive: true });
await writeFile(outHtml, html, 'utf8');
const kb = (Buffer.byteLength(html) / 1024).toFixed(1);
console.log(`OK ${outHtml}  ${kb} kB  (self-contained, 0 external URLs)`);
