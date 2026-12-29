// Text in pictures, with Apple and with pretend model apps. Build the app first, then: node app/eyes.test.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { execFile } = require('child_process');
const asked = [], json = (r, x) => { r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify(x)) };
const MARKDOWN = '```markdown\n# Price list\n\n| Drink | Price |\n|---|---|\n| Tea | **10** |\n```', HTML = '<table><tr><td>Tea</td><td>10</td></tr><tr><td>Coffee</td><td>30</td></tr></table>';
const body = q => new Promise(done => { let s = ''; q.on('data', d => s += d).on('end', () => done(s ? JSON.parse(s) : {})) });
const isJpeg = b => Buffer.from(b || '', 'base64').subarray(0, 2).toString('hex') === 'ffd8';
const ollama = http.createServer(async (q, r) => {
  const b = await body(q);
  if (q.url === '/api/tags') return json(r, { models: ['glm-ocr:q8_0', 'blind', 'slow'].map(name => ({ name, size: 18e8 })) });
  if (q.url === '/api/show') return json(r, { capabilities: b.model === 'blind' ? ['completion'] : ['completion', 'vision'] });
  asked.push({ model: b.model, ask: b.messages[0].content, picture: isJpeg(b.messages[0].images?.[0]), format: b.format });
  if (b.model !== 'slow') json(r, { message: { content: MARKDOWN } });   // "slow" never answers
}).listen(18434, '127.0.0.1');
const other = http.createServer(async (q, r) => {
  const b = await body(q); if (q.url === '/v1/models') return json(r, { data: [{ id: 'eyes' }] }); if (q.url !== '/v1/chat/completions') { r.statusCode = 404; return r.end() }
  asked.push({ model: b.model, picture: isJpeg(b.messages[0].content[0].image_url.url.split(',')[1]) }); json(r, { choices: [{ message: { content: HTML } }] });
}).listen(18435, '127.0.0.1');

const inApp = `
const log = [], ok = (name, yes) => log.push((yes ? 'ok   ' : 'FAIL ') + name), near = 'http://127.0.0.1:18434', far = 'http://127.0.0.1:18435';
const c = document.createElement('canvas'); c.width = 900; c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 400); g.fillStyle = '#000'; g.font = '64px Helvetica'; g.fillText('Tea costs ten rupees', 60, 200);
const data = c.toDataURL('image/jpeg', .9).split(',')[1], add = (model, address) => ({ kind: 'eyes', where: 'local', model, name: model, address });
S.added = [add('glm-ocr:q8_0', near), add('blind', near), add('slow', near), add('eyes', far)]; $('wGo').click(); $('tG').click(); await refresh();
const rows = [...$('setEyes').children].map(r => r.textContent), pick = key => [...$('setEyes').children].find(r => r.dataset.key === key).querySelector('input').click();
ok('Apple comes first and is chosen', rows[0].startsWith('Apple') && S.eyes === 'apple' && $('setEyes').querySelector('input').checked); ok('two suggestions and the four added', rows.length === 7);
const open = (more = {}) => call('open', { name: 'Photo.jpg', data, eyes: eyesChoice(), ...more });
ok('Apple reads it', /Tea costs ten rupees/.test((await open()).text));
pick(near + ' glm-ocr:q8_0'); ok('the choice is kept', JSON.parse(localStorage.settings).eyes === near + ' glm-ocr:q8_0');
const ollamaText = (await open()).text; ok('Ollama model reads it, without signs: ' + JSON.stringify(ollamaText), ollamaText.replace(/\\n+/g, '/') === 'Price list/Drink, Price/Tea, 10');
pick(far + ' eyes'); const otherText = (await open()).text; ok('another model app reads it: ' + JSON.stringify(otherText), otherText === 'Tea, 10\\nCoffee, 30');
pick(near + ' blind'); ok('a model that cannot see says so', await open().then(() => false, e => /can.t see pictures/.test(say(e))));
S.added.push(add('gone', 'http://127.0.0.1:18436')); S.eyes = 'http://127.0.0.1:18436 gone'; ok('nothing running says so', await open().then(() => false, e => /go back to Apple/.test(say(e))));
// a scan: a PDF of two pages with only a picture on each
const jpg = atob(data), parts = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>', ...[0, 1].map(() => '<</Type/Page/Parent 2 0 R/MediaBox[0 0 900 400]/Contents 6 0 R/Resources<</XObject<</P 5 0 R>>>>>>'),
  '<</Type/XObject/Subtype/Image/Width 900/Height 400/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ' + jpg.length + '>>\\nstream\\n' + jpg + '\\nendstream', '<</Length 28>>\\nstream\\nq 900 0 0 400 0 0 cm /P Do Q\\nendstream'];
let pdf = '%PDF-1.4\\n'; const at = parts.map((p, i) => { const n = pdf.length; pdf += (i + 1) + ' 0 obj\\n' + p + '\\nendobj\\n'; return n }), xref = pdf.length;
pdf += 'xref\\n0 7\\n0000000000 65535 f \\n' + at.map(n => String(n).padStart(10, '0') + ' 00000 n \\n').join('') + 'trailer<</Size 7/Root 1 0 R>>\\nstartxref\\n' + xref + '\\n%%EOF'; const scan = { name: 'Scan.pdf', data: btoa(pdf) };
S.eyes = 'apple'; ok('Apple reads a scan', (await open(scan)).text.match(/ten rupees/g)?.length === 2);
S.eyes = near + ' glm-ocr:q8_0'; ok('the model reads both pages', (await open(scan)).text.match(/Price list/g)?.length === 2);
S.eyes = near + ' slow'; const start = Date.now(), waiting2 = open(scan).then(() => 'read', () => 'stopped'); await pause(700); goHome(); ok('Cancel stops a slow model', await Promise.race([waiting2, pause(3000)]) === 'stopped' && Date.now() - start < 3500);
S.added = []; ok('a removed model means Apple', eyesChoice().model === undefined); return log.join('\\n');`;
const file = path.join(os.tmpdir(), 'eyes-in-app.js'); fs.writeFileSync(file, inApp);
execFile(path.join(__dirname, '../Listen Brother.app/Contents/MacOS/TeachMe'), ['--check', 'js:' + file], { timeout: 90000 }, (e, out, err) => {
  const ok = (name, yes) => { out += (yes ? 'ok   ' : 'FAIL ') + name + '\n' }, of = m => asked.filter(a => a.model === m), glm = of('glm-ocr:q8_0');
  out = out.trimEnd() + '\n'; ok('GLM-OCR gets its own command and a picture each time', glm.length === 3 && glm.every(a => a.ask === 'Text Recognition:' && a.picture && !a.format)); ok('the other app gets the picture', of('eyes').length === 1 && of('eyes')[0].picture);
  ok('a blind model is never asked', !of('blind').length); ok('after Cancel, no second page', of('slow').length === 1);
  console.log(out + (e ? 'FAIL ' + e.message + err : '')); fs.unlinkSync(file); ollama.closeAllConnections(); ollama.close(); other.close(); process.exit(/FAIL/.test(out) || e || !/ok/.test(out) ? 1 : 0);
});
