/* 字体本地化：抓取 LXGW WenKai 与演示悠然小楷的全部 woff2 子集，生成本地 css */
const fs = require('fs');
const path = require('path');
const https = require('https');

function get(url) {
  return new Promise(function (resolve, reject) {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, function (r) {
      if (r.statusCode !== 200) return reject(new Error('http ' + r.statusCode + ' ' + url));
      var b = [];
      r.on('data', function (c) { b.push(c); });
      r.on('end', function () { resolve(Buffer.concat(b)); });
    }).on('error', reject);
  });
}

async function main() {
  var families = [
    { name: 'lxgw', cssUrl: 'https://registry.npmmirror.com/lxgw-wenkai-webfont/1.7.0/files/style.css',
      base: 'https://registry.npmmirror.com/lxgw-wenkai-webfont/1.7.0/files/' },
    { name: 'yryx', cssUrl: 'https://cdn.jsdelivr.net/npm/cn-fontsource-slideyouran-regular@1.0.3/font.min.css',
      base: 'https://cdn.jsdelivr.net/npm/cn-fontsource-slideyouran-regular@1.0.3/' }
  ];
  for (var fi = 0; fi < families.length; fi++) {
    var f = families[fi];
    try {
      var css = (await get(f.cssUrl)).toString();
      var urls = [];
      var re = /url\(['"]?([^'")]+)\.woff2['"]?\)/g;
      var m;
      while ((m = re.exec(css)) !== null) urls.push(m[1] + '.woff2');
      console.log(f.name, '子集数:', urls.length);
      if (!urls.length) continue;
      fs.mkdirSync(path.join('assets/fonts', f.name), { recursive: true });
      for (var i = 0; i < urls.length; i++) {
        var name = urls[i].split('/').pop();
        try {
          var buf = await get(f.base + urls[i]);
          fs.writeFileSync(path.join('assets/fonts', f.name, name), buf);
        } catch (e) { console.warn(f.name, name, '下载失败'); }
        if ((i + 1) % 20 === 0) console.log(f.name, (i + 1) + '/' + urls.length);
      }
      var localCss = css.replace(/url\(['"]?([^'")]+)\.woff2['"]?\)/g, function (m0, p1) {
        return 'url(' + f.name + '/' + p1.split('/').pop() + '.woff2)';
      });
      fs.writeFileSync(path.join('assets/fonts', f.name + '.css'), localCss);
      console.log(f.name, '完成');
    } catch (e) {
      console.error(f.name, '失败:', e.message);
    }
  }
}
main();
