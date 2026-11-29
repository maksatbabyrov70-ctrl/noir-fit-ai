// Однофайловая демо-версия (без сервера): весь API работает в браузере, данные в localStorage.
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { execSync } from 'child_process';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const extra = ['/opt/npm-tools/node_modules'];
try { extra.push(execSync('npm root -g').toString().trim()); } catch { /* ignore */ }
let esbuild;
try { esbuild = require('esbuild'); } catch { esbuild = require(require.resolve('esbuild', { paths: extra })); }
const out = path.join(root, 'dist-demo');
await esbuild.build({
  entryPoints: { demo: path.join(root, 'client/src/demo-main.jsx') }, outdir: out, bundle: true, format: 'iife',
  target: ['es2020', 'safari15', 'chrome90', 'firefox90'], minify: true, jsx: 'automatic', loader: { '.js': 'jsx', '.woff': 'dataurl' },
  nodePaths: [path.join(root, 'node_modules'), ...extra], define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'none', logLevel: 'warning',
});
const js = fs.readFileSync(path.join(out, 'demo.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync(path.join(out, 'demo.css'), 'utf8').replace(/<\/style/gi, '<\\/style');
// официальные фото из папки photos/ встраиваются прямо в файл
const seedData = require(path.join(root, 'server/seed-data.js'));
const slugify = (x) => String(x).toLowerCase().replace(/'/g, '').replace(/&/g, '-and-').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const slugs = new Set(seedData.PRODUCTS.map((p) => slugify(p.en)));
const photos = {};
const photosDir = path.join(root, 'photos');
if (fs.existsSync(photosDir)) {
  for (const file of fs.readdirSync(photosDir).sort()) {
    const m = /^([a-z0-9-]+?)(?:-(\d+))?(-ar)?\.(jpe?g|png|webp)$/i.exec(file);
    if (!m) continue;
    let slug = m[1];
    if (m[2] && slugs.has(`${m[1]}-${m[2]}`)) slug = `${m[1]}-${m[2]}`;
    if (!slugs.has(slug)) continue;
    const ext = m[4].toLowerCase().replace('jpg', 'jpeg');
    (photos[slug] ||= []).push({ url: `data:image/${ext};base64,${fs.readFileSync(path.join(photosDir, file)).toString('base64')}`, ar: !!m[3] });
  }
}
const sig = Object.entries(photos).map(([k, v]) => k + v.length + v.map((x) => x.url.length).join('.')).join('|');
// логотипы брендов (server/brand-logos/*.svg) тоже встраиваются в файл
const logos = {};
const logoDir = path.join(root, 'server', 'brand-logos');
if (fs.existsSync(logoDir)) for (const f of fs.readdirSync(logoDir)) if (f.endsWith('.svg')) logos[f.slice(0, -4)] = fs.readFileSync(path.join(logoDir, f), 'utf8');
const photoScript = `<script>window.__NOIR_PHOTOS=${JSON.stringify(photos)};window.__NOIR_PHOTOS_SIG=${JSON.stringify(String(sig.length) + '-' + Object.keys(photos).length)};window.__NOIR_LOGOS=${JSON.stringify(logos).replace(/<\//g, '<\\/')};</script>`;
const html = `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="theme-color" content="#f6f4f8" />
<title>NOIR FIT AI</title>
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script>(function(){function show(m){var r=document.getElementById('root');if(r&&r.children.length)return;document.body.innerHTML='<div style="font:16px/1.5 system-ui;padding:32px;color:#fff;background:#111;min-height:100vh"><h2>NOIR FIT AI не запустился</h2><p>Ошибка: <code style="color:#ff8">'+String(m).replace(/</g,'&lt;')+'</code></p><p>Откройте файл в Chrome или Edge (двойной клик по файлу или VS Code → правой кнопкой → Open with Live Server). Пришлите скриншот этого экрана.</p></div>';}window.addEventListener('error',function(e){show(e.message||e);});setTimeout(function(){var r=document.getElementById('root');if(!r||!r.children.length)show('страница пустая через 6 секунд');},6000);})();</script>
${photoScript}
<script>${js}</script>
</body>
</html>
`;
fs.writeFileSync(path.join(out, 'index.html'), html);
// копия для GitHub Pages (Settings → Pages → main /docs)
const docs = path.join(root, 'docs');
fs.mkdirSync(docs, { recursive: true });
fs.writeFileSync(path.join(docs, 'index.html'), html);
fs.writeFileSync(path.join(docs, '.nojekyll'), '');
console.log('dist-demo/index.html', (html.length / 1024).toFixed(0) + ' KB', '· официальных фото:', Object.values(photos).flat().length, '· логотипов брендов:', Object.keys(logos).length);
