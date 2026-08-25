/* 打包用：把运行所需文件拷贝到 dist/（排除 _ref、node_modules、src-tauri 等） */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const FILES = [
  'index.html',
  'widget.html',
  'main.css',
  'app.js',
  'microfx.js',
  'particles.js',
  'pet.js',
  'widget-main.js',
  'wenku.js',
  'wenku-poems.js'
];
const DIRS = ['assets', 'photos', 'sounds'];

function rm(p) {
  fs.rmSync(p, { recursive: true, force: true });
}
function cp(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}
function cpDir(srcDir, dstDir) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(dstDir, { recursive: true });
  for (const e of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, e.name);
    const d = path.join(dstDir, e.name);
    if (e.isDirectory()) cpDir(s, d);
    else cp(s, d);
  }
}

rm(DIST);
fs.mkdirSync(DIST, { recursive: true });
for (const f of FILES) {
  const s = path.join(ROOT, f);
  if (fs.existsSync(s)) cp(s, path.join(DIST, f));
  else console.warn('缺失:', f);
}
for (const d of DIRS) cpDir(path.join(ROOT, d), path.join(DIST, d));
console.log('dist 构建完成:', DIST);
