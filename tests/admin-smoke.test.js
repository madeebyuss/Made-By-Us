// Boots the real admin bundle in jsdom: password setup, sidebar, project CRUD, payments, history hook, website draft/publish.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { JSDOM } from 'jsdom'; import { build } from 'esbuild'; import { webcrypto } from 'node:crypto';
const root = new URL('../apps/admin/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
test('admin boots and core flows work', async () => {
  const out = await build({ entryPoints: [root + 'src/main.js'], bundle: true, format: 'iife', write: false, outdir: 'out', loader: { '.css': 'empty' }, logLevel: 'silent' });
  const code = out.outputFiles.find((f) => f.path.endsWith('.js')).text;
  const html = fs.readFileSync(root + 'index.html', 'utf8').replace(/<script type="module"[^>]*><\/script>/, '');
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://admin.test/' }); const w = dom.window;
  Object.defineProperty(w, 'crypto', { value: webcrypto }); w.TextEncoder = TextEncoder;
  w.HTMLCanvasElement.prototype.getContext = () => ({ setTransform() {}, beginPath() {}, rect() {}, clip() {}, strokeStyle: '', lineWidth: 0, lineJoin: '', stroke() {}, addImage() {}, measureText: () => ({ width: 0 }) });
  w.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); }; w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  const errs = []; w.addEventListener('error', (e) => errs.push(e.message)); w.eval(code);
  const $ = (q) => w.document.querySelector(q), tick = (ms = 60) => new Promise((r) => setTimeout(r, ms)), submit = (el) => el.dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(150);
  $('#gp').value = 'correct-horse'; $('#gp2').value = 'wrong'; submit($('#gf')); await tick(); assert.match($('#gm').textContent, /do not match/); assert.equal($('#app').hidden, true);
  $('#gp2').value = 'correct-horse'; submit($('#gf')); await tick(150); assert.equal($('#app').hidden, false);
  for (const id of ['p-dash', 'p-web', 'p-clients', 'p-contact', 'p-client-history', 'p-projects', 'p-project-details', 'p-qt', 'p-qth', 'p-payments', 'p-advance-payments', 'p-inv', 'p-invh', 'p-reports', 'p-set', 'p-users']) assert.ok($('#' + id), id);
  assert.ok(w.document.querySelectorAll('#sb a').length >= 17); assert.match($('#p-dash').textContent, /No data yet/);
  // legacy client + new project/payment
  w.localStorage.setItem('mbu_clients', JSON.stringify([{ id: 'c1', name: 'Test Business', total: '1000', type: 'Website', amc: 'Expired' }]));
  w.location.hash = '#/projects'; await tick(); $('#add-projects').click(); $('#g-title').value = 'Site build'; $('#g-clientId').value = 'c1'; submit($('#gdf')); await tick();
  assert.match($('#t-projects').textContent, /Site build/); assert.match($('#t-projects').textContent, /Test Business/);
  w.location.hash = '#/payments'; await tick(); $('#add-payments').click(); $('#g-clientId').value = 'c1'; $('#g-date').value = '2026-12-01'; $('#g-amount').value = '0'; submit($('#gdf')); await tick(); assert.match($('#gdm').textContent, /greater than 0/);
  $('#g-amount').value = '400'; submit($('#gdf')); await tick(); assert.match($('#x-payments').textContent, /600/);
  await w.__mbuHist('receipts', { no: 'MBU-INV-2026-001', clientId: 'c1', date: '2026-12-02', amount: 100, milestone: 'Other', mode: 'UPI', client: 'Test Business', status: 'PARTIAL PAYMENT' }); await w.__mbuHist('receipts', { no: 'MBU-INV-2026-001', clientId: 'c1', amount: 100 });
  assert.equal(JSON.parse(w.localStorage.getItem('mbu_receipts')).length, 1); assert.equal(JSON.parse(w.localStorage.getItem('mbu_payments')).length, 2);
  w.location.hash = '#/web/homepage'; await tick(); const inp = $('[data-k="hero.title"]'); inp.value = 'Edited heading'; inp.dispatchEvent(new w.Event('change')); await tick();
  assert.equal(JSON.parse(w.localStorage.getItem('mbu_web_draft')).values['hero.title'], 'Edited heading'); assert.equal(w.localStorage.getItem('mbu_web_pub'), null);
  $('#w-pub').click(); $('#gcy').click(); await tick(); assert.equal(JSON.parse(w.localStorage.getItem('mbu_web_pub')).values['hero.title'], 'Edited heading');
  w.location.hash = '#/advance-payments'; await tick(); $('#add-advance-payments').click(); $('#g-clientId').value = 'c1'; $('#g-date').value = '2026-12-03'; $('#g-amount').value = '250'; submit($('#gdf')); await tick(); assert.match($('#t-advance-payments').textContent, /250/);
  w.location.hash = '#/clients'; await tick(); $('#add').click(); $('#f-name').value = 'Local client'; submit($('#cf')); await tick(100);
  assert.match($('#ct').textContent, /Local client/); assert.equal(JSON.parse(w.localStorage.getItem('mbu_clients'))[0].name, 'Local client');
  assert.deepEqual(errs, []);
});
