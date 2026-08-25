/* 参考图分析：把图缩成 60 列的文字地图
   符号：.透明  w白  H深发/暗  s肤色  t青碧绿  b蓝灰  g金  p粉红  o其他 */
const sharp = require('sharp');
const fs = require('fs');

function classify(r, g, b, a) {
  if (a < 60) return '.';
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (r > 200 && r - b > 18 && r - g > 4 && g < 250) return 's';   /* 暖肤色 */
  if (lum > 200) return 'w';                                        /* 白 */
  if (lum < 70) return 'H';                                         /* 深发/暗 */
  if (g > r * 1.08 && g >= b * 0.95) return 't';                    /* 青碧 */
  if (b > r * 1.05 && b > g * 1.02) return 'b';                     /* 蓝灰 */
  if (r > 150 && g > 110 && b < 120 && r - b > 60) return 'g';      /* 金 */
  if (r > g * 1.25 && r > b * 1.15) return 'p';                     /* 粉红 */
  return 'o';
}

async function mapImage(input, label) {
  const img = await sharp(input).resize({ width: 120 }).raw().toBuffer({ resolveWithObject: true });
  const { data, info } = img;
  const w = info.width, h = info.height;
  const cols = Math.floor(w / 2), rows = Math.floor(h / 4);
  let out = label + '  (' + w + 'x' + h + ' -> ' + cols + 'x' + rows + ')\n';
  for (let y = 0; y < rows; y++) {
    let line = '';
    for (let x = 0; x < cols; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const i = ((y * 4 + dy) * w + (x * 2 + dx)) * 4;
          r += data[i]; g += data[i + 1]; b += data[i + 2]; a += data[i + 3]; n++;
        }
      }
      line += classify(r / n, g / n, b / n, a / n);
    }
    out += line + '\n';
  }
  return out;
}

(async () => {
  console.log(await mapImage('chara1.png', '=== chara1 ==='));
  console.log(await mapImage('chara2.png', '=== chara2 ==='));
  console.log(await mapImage('xb1.png', '=== xb1(73) ==='));
  /* 提取我画的浮窗 SVG 并渲染成图，同样转文字地图 */
  const html = fs.readFileSync('../index.html', 'utf8');
  const m = html.match(/<div class="desk-pet"[\s\S]*?<\/svg>\s*<\/div>/);
  if (m) {
    const svgSrc = m[0].replace(/^<div[^>]*>/, '').replace(/<\/div>$/, '');
    await sharp(Buffer.from(svgSrc), { density: 72 }).resize({ width: 120 }).png().toFile('_mysvg.png');
    console.log(await mapImage('_mysvg.png', '=== 我的SVG渲染 ==='));
  } else {
    console.log('SVG 提取失败');
  }
})();
