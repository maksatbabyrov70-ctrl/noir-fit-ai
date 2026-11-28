// Сборка фронтенда: client/src -> public/assets (esbuild)
import { createRequire } from 'module';
import path from 'path';
import { execSync } from 'child_process';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const extra = [];
try { extra.push(execSync('npm root -g').toString().trim()); } catch { /* ignore */ }
extra.push('/opt/npm-tools/node_modules');
let esbuild;
try { esbuild = require('esbuild'); } catch { esbuild = require(require.resolve('esbuild', { paths: extra })); }
const watch = process.argv.includes('--watch');
const opts = {
  entryPoints: { app: path.join(root, 'client/src/main.jsx') },
  outdir: path.join(root, 'public/assets'),
  bundle: true, format: 'esm', target: ['es2020', 'safari15', 'chrome90', 'firefox90'], minify: !watch, sourcemap: watch,
  jsx: 'automatic', loader: { '.js': 'jsx', '.woff': 'file' }, assetNames: 'fonts/[name]-[hash]',
  nodePaths: [path.join(root, 'node_modules'), ...extra],
  define: { 'process.env.NODE_ENV': watch ? '"development"' : '"production"' },
  logLevel: 'info', legalComments: 'none',
};
if (watch) { const ctx = await esbuild.context(opts); await ctx.watch(); console.log('watching…'); }
else await esbuild.build(opts);
