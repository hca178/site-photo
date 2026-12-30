// 產生示範版：node tools/build-demo.js <輸出資料夾> <有 demo-data.json 和 plans/ 的資料夾>
// 平面圖不放進這個公開的儲存庫，所以要另外給。
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), [out, src] = process.argv.slice(2);
const read = f => fs.readFileSync(path.join(root, f), 'utf8'), put = (f, s) => { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), s); };
fs.rmSync(out, { recursive: true, force: true });
for (const f of fs.readdirSync(path.join(root, 'js'))) if (f !== 'start.js') put('js/' + f, read('js/' + f));
put('js/config.js', "// 示範版設定\nglobalThis.SP = { version: '2.0 示範', config: { demo: true, server: '' } };\n");
put('css/app.css', read('css/app.css')); put('js/gas-shim.js', read('test/gas-shim.js')); put('js/server.js', read('server/Code.gs')); put('js/start.js', read('tools/demo-start.js'));
put('index.html', read('index.html').replace(/<link rel="(manifest|apple-touch-icon|icon)".*\n/g, '').replace(/<meta name="(theme-color|apple-[^"]+)".*\n/g, '')
  .replace('<title>工地定點拍照</title>', '<title>工地定點拍照 三種登入示範</title>\n<meta name="claude:search" content="A demo of a construction site photo tool with a login page and three modes: field user, inspector and administrator. People tap numbered points on a floor plan to add photos, the inspector marks each photo passed or retake, and the administrator manages accounts and plans. Safety-yellow header, white plan drawings, red markers. Also: 工地拍照, 登入, 使用端, 檢查員, 管理員. Data resets on reload.">')
  .replace('<script src="js/start.js">', '<script src="js/gas-shim.js"></script>\n<script src="js/server.js"></script>\n<script src="js/start.js">'));
fs.cpSync(src, out, { recursive: true });
