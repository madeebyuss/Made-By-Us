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
  for (const id of ['gp', 'gp2']) {
    const input = $('#' + id), eye = w.document.querySelector(`[data-eye="${id}"]`);
    eye.click(); assert.equal(input.type, 'text'); assert.equal(eye.getAttribute('aria-pressed'), 'true');
    eye.click(); assert.equal(input.type, 'password'); assert.equal(eye.getAttribute('aria-pressed'), 'false');
  }
  $('#gp').value = 'correct-horse'; $('#gp2').value = 'wrong'; submit($('#gf')); await tick(); assert.match($('#gm').textContent, /do not match/); assert.equal($('#app').hidden, true);
  $('#gp2').value = 'correct-horse'; submit($('#gf')); await tick(150); assert.equal($('#app').hidden, false);
  for (const id of ['p-dash', 'p-web', 'p-clients', 'p-contact', 'p-client-history', 'p-projects', 'p-project-details', 'p-qt', 'p-qth', 'p-payments', 'p-advance-payments', 'p-inv', 'p-invh', 'p-reports', 'p-set', 'p-users']) assert.ok($('#' + id), id);
  assert.ok(w.document.querySelectorAll('#sb a').length >= 17); assert.match($('#p-dash').textContent, /No data yet/);
  // legacy client + new project/payment
  w.localStorage.setItem('mbu_clients', JSON.stringify([{ id: 'c1', name: 'Test Business', total: '1000', type: 'Website', amc: 'Expired' }]));
  w.location.hash = '#/projects'; await tick(); $('#add-projects').click(); $('#g-title').value = 'Site build'; $('#g-clientId').value = 'c1'; submit($('#gdf')); await tick();
  assert.match($('#t-projects').textContent, /Site build/); assert.match($('#t-projects').textContent, /Test Business/);
  w.location.hash = '#/project-details'; await tick(); $('#pd-q').value = 'test business'; $('#pd-q').dispatchEvent(new w.Event('input')); assert.match($('#pd-body').textContent, /Site build/);
  $('#pd-q').value = 'no matching project'; $('#pd-q').dispatchEvent(new w.Event('input')); assert.match($('#pd-body').textContent, /No projects found/);
  w.location.hash = '#/payments'; await tick(); $('#add-payments').click(); $('#g-clientId').value = 'c1'; $('#g-date').value = '2026-12-01'; $('#g-amount').value = '0'; submit($('#gdf')); await tick(); assert.match($('#gdm').textContent, /greater than 0/);
  $('#g-amount').value = '400'; submit($('#gdf')); await tick(); assert.match($('#x-payments').textContent, /600/);
  await w.__mbuHist('receipts', { no: 'MBU-INV-2026-001', clientId: 'c1', date: '2026-12-02', amount: 100, milestone: 'Other', mode: 'UPI', client: 'Test Business', status: 'PARTIAL PAYMENT' }); await w.__mbuHist('receipts', { no: 'MBU-INV-2026-001', clientId: 'c1', amount: 100 });
  assert.equal(JSON.parse(w.localStorage.getItem('mbu_receipts')).length, 1); assert.equal(JSON.parse(w.localStorage.getItem('mbu_payments')).length, 2);
  w.location.hash = '#/web/homepage'; await tick(); const inp = $('[data-k="hero.title"]'); inp.value = 'Edited heading'; inp.dispatchEvent(new w.Event('change')); await tick();
  assert.equal(JSON.parse(w.localStorage.getItem('mbu_web_draft')).values['hero.title'], 'Edited heading'); assert.equal(w.localStorage.getItem('mbu_web_pub'), null);
  w.location.hash = '#/web/testimonials'; await tick();
  assert.match($('#t-testimonials').textContent, /No testimonials yet/);
  $('#t-add').click(); await tick();
  $('#g-name').value = 'Test Client'; $('#g-designation').value = 'Local Test Company';
  $('#g-text').value = 'The project experience was clear and helpful.';
  $('#g-rating').value = '5'; $('#g-photo').value = ''; $('#g-order').value = '2';
  submit($('#gdf')); await tick();
  assert.match($('#t-testimonials').textContent, /Test Client/);
  assert.match($('#t-testimonials').textContent, /Unpublished/);
  $('#t-testimonials [data-test-toggle]').click(); await tick();
  assert.match($('#t-testimonials').textContent, /Published/);
  const recordId = JSON.parse(w.localStorage.getItem('mbu_testimonials'))[0].id;
  assert.equal(JSON.parse(w.localStorage.getItem('mbu_testimonials'))[0].visible, true);
  assert.ok(recordId);
  w.location.hash = '#/web/homepage'; await tick(); $('#w-pub').click(); $('#gcy').click(); await tick();
  assert.equal(JSON.parse(w.localStorage.getItem('mbu_web_pub')).testimonials[0].visible, true);
  $('#w-pub').click(); $('#gcy').click(); await tick(); assert.equal(JSON.parse(w.localStorage.getItem('mbu_web_pub')).values['hero.title'], 'Edited heading');
  w.location.hash = '#/advance-payments'; await tick(); $('#add-advance-payments').click(); $('#g-clientId').value = 'c1'; $('#g-date').value = '2026-12-03'; $('#g-amount').value = '250'; submit($('#gdf')); await tick(); assert.match($('#t-advance-payments').textContent, /250/);
  w.location.hash = '#/clients'; await tick(); $('#add').click(); $('#f-name').value = 'Local client'; submit($('#cf')); await tick(100);
  assert.match($('#ct').textContent, /Local client/); assert.equal(JSON.parse(w.localStorage.getItem('mbu_clients'))[0].name, 'Local client');
  assert.deepEqual(errs, []);
});

test('implicit-hash and PKCE recovery URLs remain on the dedicated password form', async () => {
  const out = await build({
    entryPoints: [root + 'src/main.js'], bundle: true, format: 'iife', write: false, outdir: 'out',
    loader: { '.css': 'empty' }, logLevel: 'silent',
    define: { 'import.meta.env': JSON.stringify({ VITE_SUPABASE_URL: 'https://unit-test.supabase.co', VITE_SUPABASE_ANON_KEY: 'test-anon-key', PROD: false }) },
    plugins: [{
      name: 'supabase-auth-test-double',
      setup(builder) {
        builder.onResolve({ filter: /^@supabase\/supabase-js$/ }, () => ({ path: 'supabase-auth-test-double', namespace: 'test' }));
        builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ loader: 'js', contents: `
          export function createClient() {
            globalThis.__authListeners = [];
            globalThis.__authCalls = [];
            return { auth: {
              getSession: async () => ({ data: { session: null }, error: null }),
              onAuthStateChange: callback => { globalThis.__authListeners.push(callback); return { data: { subscription: { unsubscribe() {} } } }; },
              updateUser: async ({ password }) => { globalThis.__authCalls.push(['updateUser', password]); return { error: null }; },
              signOut: async () => { globalThis.__authCalls.push(['signOut']); return { error: null }; },
            } };
          }
        ` }));
      },
    }],
  });
  const code = out.outputFiles.find((f) => f.path.endsWith('.js')).text;
  const html = fs.readFileSync(root + 'index.html', 'utf8').replace(/<script type="module"[^>]*><\/script>/, '');
  const legacy = fs.readFileSync(root + 'src/legacy.js', 'utf8');
  assert.equal((legacy.match(/onAuthStateChange/g) || []).length, 1, 'only one auth listener should be registered');
  const tick = (ms = 100) => new Promise(resolve => setTimeout(resolve, ms));
  for (const url of ['https://admin.test/#access_token=token&refresh_token=refresh&type=recovery', 'https://admin.test/?code=pkce-recovery-code']) {
    const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url });
    dom.window.HTMLCanvasElement.prototype.getContext = () => ({ setTransform() {}, beginPath() {}, rect() {}, clip() {}, strokeStyle: '', lineWidth: 0, lineJoin: '', stroke() {}, addImage() {}, measureText: () => ({ width: 0 }) });
    dom.window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';
    dom.window.eval(code);
    await tick(150);
    const $ = selector => dom.window.document.querySelector(selector);
    assert.equal($('#gt').textContent, 'Reset admin password');
    assert.equal($('#app').hidden, true);
    assert.equal($('#gel').hidden, true);
    assert.equal($('#gcl').hidden, false);
    assert.equal($('#gpl').textContent, 'New password');
    assert.equal($('#gp').autocomplete, 'new-password');
    assert.equal(dom.window.__authListeners.length, 1);
    if (url.includes('?code=')) {
      dom.window.__authListeners[0]('PASSWORD_RECOVERY', null);
      $('#gp').value = 'new-password-123'; $('#gp2').value = 'not-matching';
      $('#gf').dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true }));
      await tick();
      assert.match($('#gm').textContent, /do not match/);
      assert.equal(dom.window.__authCalls.length, 0);
      $('#gp2').value = 'new-password-123';
      $('#gf').dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true }));
      await tick();
      assert.deepEqual(Array.from(dom.window.__authCalls, call => Array.from(call)), [['updateUser', 'new-password-123'], ['signOut']]);
      assert.match($('#gt').textContent, /Sign in/);
      assert.equal($('#app').hidden, true);
      assert.equal($('#gcl').hidden, true);
      assert.equal($('#gforgot').hidden, false);
      assert.match($('#gm').textContent, /Password updated/);
      assert.equal(dom.window.location.search, '');
      assert.equal(dom.window.__authListeners.length, 1);
    }
    dom.window.close();
  }
});
