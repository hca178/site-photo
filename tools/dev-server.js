// 本機測試：node tools/dev-server.js  → http://localhost:8787
// 用同一份 server/Code.gs（Google 服務換成替身），資料只在記憶體，關掉就沒了。
const http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..');
require('../test/gas-shim.js');
vm.runInThisContext(fs.readFileSync(path.join(root, 'server/Code.gs'), 'utf8') + ';globalThis.SRV={初始化,doPost}');
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json' };
const port = +process.argv[2] || 8787;
http.createServer((q, r) => {
  const p = new URL(q.url, 'http://x').pathname;
  if (q.method === 'POST' && p === '/exec') { const b = []; q.on('data', d => b.push(d)).on('end', () => { r.setHeader('Content-Type', 'application/json'); r.end(SRV.doPost({ postData: { contents: Buffer.concat(b).toString() } }).getContent()); }); return; }
  if (p === '/js/config.js') { r.setHeader('Content-Type', TYPE.js); return r.end(`globalThis.SP={version:'測試',config:{server:'http://localhost:${port}/exec'}};`); }
  const f = path.join(root, p === '/' ? 'index.html' : decodeURIComponent(p));
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); }
  r.setHeader('Content-Type', TYPE[f.split('.').pop()] || 'application/octet-stream'); fs.createReadStream(f).pipe(r);
}).listen(port, () => console.log('設定碼 ' + SRV.初始化() + '\nhttp://localhost:' + port));
