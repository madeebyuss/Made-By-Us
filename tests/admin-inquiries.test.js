import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import { webcrypto } from 'node:crypto';
import { canRolePerform } from '../apps/admin/src/permissions.js';

const root = new URL('../apps/admin/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

test('callback inquiry permissions follow the owner/admin database policy', () => {
  assert.equal(canRolePerform('owner', 'read', 'website_requests'), true);
  assert.equal(canRolePerform('admin', 'edit', 'website_requests'), true);
  assert.equal(canRolePerform('accountant', 'read', 'website_requests'), false);
  assert.equal(canRolePerform('staff', 'edit', 'website_requests'), false);
});

test('inquiry sections load matching records, link phone numbers, and persist status changes locally', async () => {
  const out = await build({ entryPoints: [root + 'src/main.js'], bundle: true, format: 'iife', write: false, outdir: 'out', loader: { '.css': 'empty' }, logLevel: 'silent' });
  const html = fs.readFileSync(root + 'index.html', 'utf8').replace(/<script type="module"[^>]*><\/script>/, '');
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://admin.test/' });
  const w = dom.window;
  Object.defineProperty(w, 'crypto', { value: webcrypto });
  w.TextEncoder = TextEncoder;
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  w.HTMLCanvasElement.prototype.getContext = () => ({ setTransform() {}, beginPath() {}, rect() {}, clip() {}, strokeStyle: '', lineWidth: 0, lineJoin: '', stroke() {}, addImage() {}, measureText: () => ({ width: 0 }) });
  w.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';
  w.localStorage.setItem('mbu_website_requests', JSON.stringify([
    { id: 'callback-1', request_type: 'callback', name: 'Callback Person', phone: '+1 555 123 4567', email: 'callback@example.test', preferred_time: 'Afternoon', message: 'Please call.', status: 'new', created_at: '2026-12-30T10:00:00Z' },
    { id: 'not-callback', request_type: 'inquiry', name: 'Other Request', phone: '5550000', status: 'new', created_at: '2026-12-31T10:00:00Z' },
  ]));
  w.localStorage.setItem('mbu_contact_submissions', JSON.stringify([
    { id: 'project-1', name: 'Project Person', phone: '555 222 3333', email: 'project@example.test', company: 'Example Co', project_type: 'Website', message: 'A project enquiry message.', status: 'new', created_at: '2026-12-29T10:00:00Z' },
  ]));
  const errors = [];
  w.addEventListener('error', event => errors.push(event.message));
  w.eval(out.outputFiles.find(file => file.path.endsWith('.js')).text);
  const $ = selector => w.document.querySelector(selector);
  const tick = (ms = 80) => new Promise(resolve => setTimeout(resolve, ms));
  const submit = element => element.dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(150);
  $('#gp').value = 'correct-horse';
  $('#gp2').value = 'correct-horse';
  submit($('#gf'));
  await tick(150);

  assert.ok($('#p-phone-callback'));
  assert.ok($('#p-start-project'));
  assert.match($('#sb').textContent, /Inquiries[\s\S]*Phone Call Back[\s\S]*Start a Project[\s\S]*Meeting Requests/);
  w.location.hash = '#/phone-callback';
  await tick(150);
  assert.match($('#callback-table').textContent, /Callback Person/);
  assert.doesNotMatch($('#callback-table').textContent, /Other Request/);
  assert.equal($('#callback-table a').getAttribute('href'), 'tel:+1 555 123 4567');
  $('#callback-table [data-inquiry-status]').value = 'Contacted';
  $('#callback-table [data-inquiry-status]').dispatchEvent(new w.Event('change', { bubbles: true }));
  await tick(100);
  assert.equal(JSON.parse(w.localStorage.getItem('mbu_website_requests'))[0].status, 'in_progress');
  assert.equal(JSON.parse(w.localStorage.getItem('mbu_website_requests')).length, 2, 'non-callback request records remain untouched');
  w.location.hash = '#/start-project';
  await tick(100);
  w.location.hash = '#/phone-callback';
  await tick(120);
  assert.equal($('#callback-table [data-inquiry-status]').value, 'Contacted');

  w.location.hash = '#/start-project';
  await tick(150);
  assert.match($('#project-table').textContent, /Project Person/);
  assert.match($('#project-table').textContent, /Example Co/);
  assert.equal($('#project-table a').getAttribute('href'), 'tel:555 222 3333');
  $('#project-table [data-inquiry-status]').value = 'closed';
  $('#project-table [data-inquiry-status]').dispatchEvent(new w.Event('change', { bubbles: true }));
  await tick(100);
  assert.equal(JSON.parse(w.localStorage.getItem('mbu_contact_submissions'))[0].status, 'closed');

  w.location.hash = '#/contact';
  await tick(100);
  assert.ok($('#ci-phone'), 'Contact Information settings remain available');
  assert.doesNotMatch($('#p-contact').textContent, /Contact submissions/);
  assert.deepEqual(errors, []);
  dom.window.close();
});
