// New unified-admin modules: router/sidebar, dashboard, website management, projects, payments,
// history, reports, users. Existing features (clients, quotation, receipt, settings) live in legacy.js.
import { store } from './store.js';
import { num, sum, pendingFor, monthKey, toCSV } from '../../../shared/calc.js';
import { SCHEMA, SECTION_IDS, diffContent } from '../../../shared/website-schema.js';
import { exportLegacyData, migrateLegacyData, restoreLegacySnapshot } from './migration.js';
import { initAppointments } from './appointments.js';
import { initInquiries } from './inquiries.js';
const $ = (q, c = document) => c.querySelector(q), $$ = (q, c = document) => [...c.querySelectorAll(q)];
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const clients = () => store.list('clients'), cname = (id) => clients().find((c) => c.id === id)?.name || '—';
const toast = (t, ok = true) => { let b = $('#toast'); if (!b) { b = document.createElement('div'); b.id = 'toast'; b.setAttribute('role', 'status'); document.body.append(b); } b.textContent = t; b.className = ok ? 'ok' : 'er'; b.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (b.hidden = true), 4500); };
const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
const today = () => new Date().toISOString().slice(0, 10);
// ---- dialogs
function ensureDialogs() {
  if ($('#gdlg')) return;
  document.body.insertAdjacentHTML('beforeend', `<dialog id="gdlg"><form id="gdf" novalidate><div class="dh"><h2 id="gdt"></h2><button type="button" class="b o s" id="gdx">Close</button></div><div class="db" id="gdb"></div><div class="df"><p class="msg e" id="gdm" style="margin:0 auto 0 0" role="alert"></p><button class="b" type="submit">Save</button></div></form></dialog>
<dialog id="gcf"><div class="dh"><h2>Please confirm</h2></div><div class="db" style="grid-template-columns:1fr"><p id="gct"></p></div><div class="df"><button class="b o" id="gcn" type="button">Cancel</button><button class="b r" id="gcy" type="button">Confirm</button></div></dialog>
<dialog id="gvw"><div class="dh"><h2 id="gvt"></h2><button class="b o s" id="gvx">Close</button></div><div class="db" id="gvb" style="grid-template-columns:1fr"></div></dialog>`);
  $('#gdx').onclick = () => $('#gdlg').close(); $('#gvx').onclick = () => $('#gvw').close();
}
const ask = (t, fn) => { $('#gct').textContent = t; $('#gcy').onclick = async () => { $('#gcf').close(); try { await fn(); } catch (error) { toast(error.message, false); } }; $('#gcn').onclick = () => $('#gcf').close(); $('#gcf').showModal(); };
const cleanupItems = (bucket) => store.pendingStorageCleanup().filter(item => item.bucket === bucket);
const cleanupPanel = (bucket) => {
  const pending = cleanupItems(bucket);
  if (!pending.length) return '';
  return `<div class="pn"><h3>Storage cleanup pending</h3><p class="mut">Retry only removes the listed object. Storage policies reject deletion while a database record still references its path.</p>${pending.map(item => `<p><code>${esc(item.path)}</code> <button class="b o s" data-retry-cleanup="${esc(item.path)}" data-cleanup-bucket="${bucket}">Retry cleanup</button></p>`).join('')}</div>`;
};
async function retryStorageCleanup(bucket, path) {
  try {
    const { deleteStorageObject } = await import('./supabase.js');
    await deleteStorageObject(bucket, path);
    store.clearStorageCleanup(bucket, path);
    toast(`Storage cleanup completed for "${path}".`);
    if (bucket === 'media') webView('media');
    else RENDER.payments?.();
  } catch (error) { toast(error.message, false); }
}
const fieldHTML = (f, r) => { const v = r[f.k] ?? '', id = 'g-' + f.k; let i;
  if (f.t === 'select') i = `<select id="${id}">${f.o.map((o) => { const [a, b] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(a)}" ${a === v ? 'selected' : ''}>${esc(b)}</option>`; }).join('')}</select>`;
  else if (f.t === 'textarea') i = `<textarea id="${id}" rows="3">${esc(v)}</textarea>`;
  else if (f.t === 'file') i = `<input id="${id}" type="file" accept="image/*,application/pdf">${v ? '<small>A file is attached. Choose a new one to replace it.</small>' : ''}`;
  else i = `<input id="${id}" type="${f.t || 'text'}" value="${esc(v)}" ${f.t === 'number' ? 'min="0" step="any"' : ''}>`;
  return `<label class="${f.t === 'textarea' ? 'full' : ''}">${f.l}${f.req ? ' *' : ''}${i}</label>`; };
const readFile = (f) => new Promise((res, rej) => { if (f.size > 1.5 * 1024 * 1024) return rej(new Error('File is larger than 1.5 MB (local-mode limit).')); const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Could not read the file.')); r.readAsDataURL(f); });
function formDlg(title, fields, rec, save) {
  $('#gdt').textContent = title; $('#gdb').innerHTML = fields.map((f) => fieldHTML(f, rec)).join(''); $('#gdm').textContent = '';
  $('#gdf').onsubmit = async (e) => { e.preventDefault(); const o = {};
    try { for (const f of fields) { const el = $('#g-' + f.k); o[f.k] = f.t === 'file' ? (el.files[0] ? await readFile(el.files[0]) : rec[f.k] || '') : el.value.trim();
      if (f.req && !o[f.k]) throw new Error(f.l + ' is required.'); if (f.pos && num(o[f.k]) <= 0) throw new Error(f.l + ' must be greater than 0.'); }
      await save(o); } catch (er) { $('#gdm').textContent = er.message; return; }
    $('#gdlg').close(); };
  $('#gdlg').showModal(); }
const mkSection = (route, title, html) => { const s = document.createElement('section'); s.id = 'p-' + route; s.hidden = true; s.innerHTML = `<h1 class="pt">${title}</h1>${html}`; $('main').append(s); return s; };
// ---- generic CRUD
function crud({ route, title, coll, fields, cols, intro, extra, saveHook }) {
  mkSection(route, title, `<p class="mut">${intro || ''}</p><div class="bar"><input type="search" id="q-${route}" placeholder="Search…" aria-label="Search ${title}"><button class="b" id="add-${route}">+ Add</button></div><div class="tw"><table id="t-${route}"></table></div>${extra ? `<div id="x-${route}"></div>` : ''}`);
  const canRead = store.can('read', coll), canCreate = store.can('create', coll), canEdit = store.can('edit', coll), canDelete = store.can('delete', coll);
  const render = () => { const q = $('#q-' + route).value.toLowerCase(); const all = store.list(coll);
    if (!canRead) { $('#t-' + route).innerHTML = `<tbody><tr><td class="em">Your role cannot view ${esc(title.toLowerCase())}.</td></tr></tbody>`; if (extra) $('#x-' + route).innerHTML = ''; return; }
    const l = all.filter((r) => !q || Object.values(r).some((v) => typeof v === 'string' && v.length < 200 && v.toLowerCase().includes(q)));
    $('#t-' + route).innerHTML = `<thead><tr>${cols.map((c) => `<th>${c[0]}</th>`).join('')}<th></th></tr></thead><tbody>${l.length ? l.map((r) => `<tr>${cols.map((c) => `<td>${c[1](r)}</td>`).join('')}<td style="white-space:nowrap">${canEdit ? `<button class="b o s" data-e="${r.id}">Edit</button>` : ''}${canDelete ? ` <button class="b o s" data-x="${r.id}">Delete</button>` : ''}</td></tr>`).join('') : `<tr><td colspan="${cols.length + 1}" class="em">${all.length ? 'No records match your search.' : 'Nothing here yet. Use “Add” to create the first record.'}</td></tr>`}</tbody>`;
    if (extra) {
      $('#x-' + route).innerHTML = extra(all);
      $$('[data-retry-cleanup]', $('#x-' + route)).forEach(button => {
        button.onclick = () => retryStorageCleanup(button.dataset.cleanupBucket, button.dataset.retryCleanup);
      });
    } };
  const open = (rec) => { if (!store.can(rec.id ? 'edit' : 'create', coll)) return; formDlg(rec.id ? 'Edit' : 'Add', typeof fields === 'function' ? fields() : fields, rec, async (o) => { const result = saveHook ? await saveHook(o, rec) : await store.save(coll, { ...rec, ...o }); render(); toast(result?.warning || 'Saved.', !result?.warning); }); };
  $('#add-' + route).hidden = !canCreate; $('#add-' + route).onclick = () => open({}); $('#q-' + route).addEventListener('input', render);
  $('#t-' + route).addEventListener('click', async (e) => { const ed = e.target.dataset.e, dx = e.target.dataset.x, proofId = e.target.dataset.proof;
    if (proofId) {
      const record = store.list(coll).find((item) => item.id === proofId);
      if (!record?.proof) return toast('No payment proof is attached.', false);
      try {
        let url = record.proof;
        if (store.remote) {
          const { signedUrl } = await import('./supabase.js');
          url = await signedUrl('payment-proofs', record.proof);
        } else if (!/^data:(image\/(?:png|jpeg|webp|gif)|application\/pdf);base64,/i.test(url)) {
          throw new Error('The saved proof has an unsupported format.');
        }
        const response = await fetch(url);
        if (!response.ok) throw new Error('Could not load the payment proof.');
        download(await response.blob(), `payment-proof-${record.id}`);
      } catch (error) { toast(error.message, false); }
    }
    if (ed && canEdit) open(store.list(coll).find((r) => r.id === ed)); if (dx && canDelete) ask('Delete this record permanently?', async () => { await store.remove(coll, dx); render(); toast('Deleted.'); }); });
  return render; }
const cliOpts = () => [['', '— none —'], ...clients().map((c) => [c.id, c.name])];
const STATUS = ['Lead', 'Proposal sent', 'In progress', 'In review', 'Delivered', 'On hold', 'Cancelled'];
const RENDER = {};
function history(route, title, coll, cols, intro) {
  mkSection(route, title, `<p class="mut">${intro}</p><div class="tw"><table id="t-${route}"></table></div>`);
  const canRead = store.can('read', coll), canDelete = store.can('delete', coll);
  RENDER[route] = () => { const l = store.list(coll);
    if (!canRead) { $('#t-' + route).innerHTML = `<tbody><tr><td class="em">Your role cannot view ${esc(title.toLowerCase())}.</td></tr></tbody>`; return; }
    $('#t-' + route).innerHTML = `<thead><tr>${cols.map((c) => `<th>${c[0]}</th>`).join('')}<th></th></tr></thead><tbody>${l.length ? l.map((r) => `<tr>${cols.map((c) => `<td>${c[1](r)}</td>`).join('')}<td>${canDelete ? `<button class="b o s" data-x="${r.id}">Remove</button>` : ''}</td></tr>`).join('') : `<tr><td colspan="${cols.length + 1}" class="em">No documents generated yet.</td></tr>`}</tbody>`; };
  $('#t-' + route).addEventListener('click', (e) => { const x = e.target.dataset.x; if (x && canDelete) ask('Remove this history entry? The PDF you downloaded earlier is not affected.', async () => { await store.remove(coll, x); RENDER[route](); toast('Deleted.'); }); }); }
// ---- website management
const VIEWS = { homepage: ['Homepage', ['hero'], 0], pages: ['Pages & Website Sections', ['sections'], 1], editor: ['Content Editor', ['hero', 'sections', 'settings', 'footer', 'seo'], 0], settings: ['Website Settings', ['settings'], 0], seo: ['SEO Settings', ['seo'], 0], navfooter: ['Navigation & Footer', ['footer'], 1], media: ['Images & Media', [], 0], testimonials: ['Testimonials', [], 0] };
const getDraft = () => store.get('web_draft', { values: {}, show: {} }), getPub = () => store.get('web_pub', { values: {}, show: {} });
function testimonialsSnapshot() {
  return store.list('testimonials').map(item => ({
    id: item.id, name: item.name, designation: item.designation || '', text: item.text,
    rating: item.rating == null || item.rating === '' ? null : Number(item.rating),
    photo: item.photo || '', visible: Boolean(item.visible), order: Number(item.order || 0),
  })).sort((a, b) => a.order - b.order || String(a.id).localeCompare(String(b.id)));
}
function validateWebsiteValues(values) {
  for (const [key, value] of Object.entries(values)) {
    if (typeof value !== 'string' || value.length > 5000) throw new Error(`Website field "${key}" is invalid or too long.`);
  }
  for (const key of ['og.image', 'contact.endpoint']) {
    if (values[key] && !/^https:\/\/[^"'<>\s]+$/i.test(values[key])) throw new Error(`${key} must be an HTTPS URL.`);
  }
}
async function saveWebsitePublish(v) {
  const status = $('#w-publish-state'), button = $('#w-pub');
  let snapshotSaved = false;
  if (status) status.textContent = 'Validating and saving the published snapshot…';
  if (button) button.disabled = true;
  try {
    const draft = getDraft(), testimonials = testimonialsSnapshot();
    validateWebsiteValues(draft.values || {});
    await store.set('web_pub', {
      values: { ...(draft.values || {}) },
      show: { ...(draft.show || {}) },
      mediaSlots: store.get('media_slots', []).map(slot => {
        const media = store.list('media').find(item => item.id === slot.media_id);
        return { id: slot.id, mediaId: slot.media_id, url: media?.data || media?.url || '', alt: slot.alt || media?.alt || '' };
      }),
      testimonials,
      publishedAt: new Date().toISOString(),
    });
    snapshotSaved = true;
    if (!store.remote) {
      if (status) status.textContent = 'Saved locally. Sign in with Supabase in a configured production Admin to publish to GitHub.';
      toast('Published snapshot saved locally. GitHub publishing requires an authenticated Supabase Admin.', false);
      return;
    }
    if (status) status.textContent = 'Saved to Supabase. Publishing the website content to GitHub…';
    const { publishWebsiteToGitHub } = await import('./supabase.js');
    const result = await publishWebsiteToGitHub();
    const successMessage = result.unchanged
      ? 'GitHub already has this exact content; no duplicate commit was created. Vercel deployment status is not verified here.'
      : `GitHub commit ${result.commit || 'created'}. Vercel deployment status is unverified; confirm the production deployment before treating the website as live.`;
    toast(result.unchanged ? 'Website content is already current on GitHub.' : 'GitHub commit succeeded; production deployment still needs Vercel verification.', true);
    webView(v);
    const nextStatus = $('#w-publish-state');
    if (nextStatus) nextStatus.textContent = successMessage;
  } catch (error) {
    if (status) status.textContent = `${snapshotSaved ? 'The Supabase snapshot was saved, but GitHub publishing was not confirmed.' : 'Supabase did not confirm saving, so GitHub publishing was not attempted.'} ${error.message}`;
    toast(`Website publishing failed: ${error.message}`, false);
  } finally {
    if (button?.isConnected) button.disabled = false;
  }
}
function bindWebsitePublish(v) {
  const button = $('#w-pub');
  if (!button) return;
  button.onclick = () => {
    const draft = getDraft(), published = getPub(), tests = testimonialsSnapshot();
    const changed = diffContent(draft, published).length ||
      JSON.stringify(tests) !== JSON.stringify(published.testimonials || []) ||
      JSON.stringify(store.get('media_slots', [])) !== JSON.stringify(published.mediaSlots || []);
    if (!changed && published.publishedAt && !store.remote) return toast('Nothing to publish.', false);
    ask('Save and publish this website snapshot to GitHub? An unchanged snapshot will not create a duplicate commit. Vercel deploys automatically only if its production connection is verified.', () => saveWebsitePublish(v));
  };
}
function webView(v) { const [title, groups, vis] = VIEWS[v] || VIEWS.homepage; const d = getDraft(), p = getPub(), tests = testimonialsSnapshot(); const testimonialChanges = JSON.stringify(tests) !== JSON.stringify(p.testimonials || []); const n = diffContent(d, p).length + (testimonialChanges ? 1 : 0); const s = $('#p-web');
  if (v === 'media') return mediaView(s);
  if (v === 'testimonials') return testimonialsView(s);
  const canEdit = store.can('edit', 'website_draft');
  s.innerHTML = `<h1 class="pt">${title}</h1><div class="note">${canEdit ? 'Edits are saved as a <b>draft</b>.' : 'Your role can view website content but cannot edit or publish it.'} Publishing saves the snapshot to Supabase and commits only the generated content file to GitHub. Vercel builds it only if the production project is connected to this repository and branch.</div>
  <div class="st"><b>${n ? n + ' unpublished change' + (n > 1 ? 's' : '') : 'No unpublished changes'}${p.publishedAt ? ' · last published ' + new Date(p.publishedAt).toLocaleString() : ' · never published'}</b><button class="b o s" id="w-rev">Review changes</button>${canEdit ? '<button class="b g s" id="w-pub">Publish</button><button class="b o s" id="w-dis">Discard draft</button>' : ''}<button class="b o s" id="w-exp">Export content.json</button></div><p id="w-publish-state" class="msg" role="status" aria-live="polite"></p>
  <div class="pn">${vis ? SECTION_IDS.map(([id, l]) => `<label class="chk"><input type="checkbox" data-s="${id}" ${d.show[id] !== false ? 'checked' : ''} ${canEdit ? '' : 'disabled'}> Show “${l}” section (and its navigation links)</label>`).join('') : ''}
  <div class="g2" style="margin-top:${vis ? '1rem' : '0'}">${SCHEMA.filter((f) => groups.includes(f.g)).map((f) => `<label style="${f.t === 'textarea' ? 'grid-column:1/-1' : ''}">${f.l}${f.t === 'textarea' ? `<textarea data-k="${f.k}" rows="3" placeholder="${esc(f.d)}" ${canEdit ? '' : 'disabled'}>${esc(d.values[f.k] || '')}</textarea>` : `<input data-k="${f.k}" value="${esc(d.values[f.k] || '')}" placeholder="${esc(f.d)}" ${canEdit ? '' : 'disabled'}>`}</label>`).join('')}</div></div>`;
  $$('[data-k]', s).forEach((el) => el.addEventListener('change', async () => { const source = getDraft(), dd = { ...source, values: { ...source.values }, show: { ...source.show } }; dd.values[el.dataset.k] = el.value.trim(); if (!el.value.trim()) delete dd.values[el.dataset.k];
    if (el.dataset.k === 'og.image' && el.value.trim() && !/^https:\/\//.test(el.value.trim())) { toast('Open Graph image must be an https:// URL.', false); el.value = ''; delete dd.values['og.image']; }
    try { await store.set('web_draft', dd); webView(v); } catch (error) { toast(error.message, false); webView(v); } }));
  $$('[data-s]', s).forEach((el) => el.addEventListener('change', async () => { const source = getDraft(), dd = { ...source, values: { ...source.values }, show: { ...source.show } }; dd.show[el.dataset.s] = el.checked;
    try { await store.set('web_draft', dd); webView(v); } catch (error) { toast(error.message, false); webView(v); } }));
  $('#w-rev').onclick = () => { const df = diffContent(getDraft(), getPub()); if (testimonialChanges) df.push({ label: 'Testimonials (including visibility and order)', from: `${(p.testimonials || []).length} saved`, to: `${tests.length} saved` }); $('#gvt').textContent = 'Review changes'; $('#gvb').innerHTML = df.length ? df.map((x) => `<div class="chk" style="display:block"><b>${esc(x.label)}</b><br><small>Published:</small> ${esc(x.from)}<br><small>Draft:</small> ${esc(x.to)}</div>`).join('') : '<p class="em">No changes to review.</p>'; $('#gvw').showModal(); };
  if (canEdit) bindWebsitePublish(v);
  if (canEdit) $('#w-dis').onclick = () => ask('Discard all draft changes and go back to the last published content?', async () => { const pp = getPub(); await store.set('web_draft', { values: { ...pp.values }, show: { ...pp.show } }); webView(v); toast('Draft changes discarded.'); });
  $('#w-exp').onclick = () => { const pp = getPub(); if (!pp.publishedAt) return toast('Publish first, then export.', false); download(new Blob([JSON.stringify({ version: 1, publishedAt: pp.publishedAt, values: pp.values, show: pp.show, mediaSlots: pp.mediaSlots || [], testimonials: pp.testimonials || [] }, null, 2)], { type: 'application/json' }), 'content.json'); }; }
function testimonialsView(s) {
  const canRead = store.can('read', 'testimonials'), canCreate = store.can('create', 'testimonials');
  const canEdit = store.can('edit', 'testimonials'), canDelete = store.can('delete', 'testimonials');
  const rows = testimonialsSnapshot();
  const published = getPub(), changed = JSON.stringify(rows) !== JSON.stringify(published.testimonials || []);
  s.innerHTML = `<h1 class="pt">Testimonials</h1><div class="note">Only real client feedback with permission should be entered. New records start unpublished; visibility and display order are included in the website snapshot. Save testimonial changes, then publish the website to commit them.</div>
  <div class="st"><b>${rows.length} testimonial${rows.length === 1 ? '' : 's'}${changed ? ' · unpublished changes' : ''}</b>${canEdit ? '<button class="b g s" id="w-pub">Publish website</button>' : ''}</div><p id="w-publish-state" class="msg" role="status" aria-live="polite"></p>
  ${store.initError ? `<p class="msg e" role="alert">Testimonials could not be loaded: ${esc(store.initError.message)}</p>` : !store.ready ? '<p class="em" role="status">Loading testimonials…</p>' : ''}
  <div class="bar">${canCreate ? '<button class="b" id="t-add">+ Add testimonial</button>' : ''}</div>
  <div class="tw"><table id="t-testimonials"></table></div>`;
  if (!canRead) { $('#t-testimonials').innerHTML = '<tbody><tr><td class="em">Your role cannot view testimonials.</td></tr></tbody>'; return; }
  $('#t-testimonials').innerHTML = `<thead><tr><th>Customer</th><th>Testimonial</th><th>Rating</th><th>Visibility</th><th>Order</th><th></th></tr></thead><tbody>${rows.length ? rows.map(row => `<tr><td><b>${esc(row.name)}</b><br><small>${esc(row.designation || '—')}</small></td><td>${esc(row.text)}</td><td>${row.rating ? `${esc(row.rating)} / 5` : '—'}</td><td><span class="tg">${row.visible ? 'Published' : 'Unpublished'}</span></td><td>${row.order}</td><td style="white-space:nowrap">${canEdit ? `<button class="b o s" data-test-edit="${esc(row.id)}">Edit</button> <button class="b o s" data-test-toggle="${esc(row.id)}">${row.visible ? 'Unpublish' : 'Publish'}</button>` : ''}${canDelete ? ` <button class="b r s" data-test-delete="${esc(row.id)}">Delete</button>` : ''}</td></tr>`).join('') : `<tr><td colspan="6" class="em">${store.initError ? 'Testimonials are unavailable until loading succeeds.' : 'No testimonials yet. Add only feedback you have permission to publish.'}</td></tr>`}</tbody>`;
  const fields = [
    { k: 'name', l: 'Customer name', req: 1 },
    { k: 'designation', l: 'Designation / company (optional)' },
    { k: 'text', l: 'Testimonial text', t: 'textarea', req: 1 },
    { k: 'rating', l: 'Rating (optional)', t: 'select', o: [['', 'Not provided'], ...[1, 2, 3, 4, 5].map(value => [String(value), `${value} / 5`])] },
    { k: 'photo', l: 'Profile image URL (optional, HTTPS)', t: 'url' },
    { k: 'visible', l: 'Visibility', t: 'select', o: [['false', 'Unpublished'], ['true', 'Published']] },
    { k: 'order', l: 'Display order (0 is first)', t: 'number' },
  ];
  const edit = record => {
    if (!store.can(record.id ? 'edit' : 'create', 'testimonials')) return;
    formDlg(record.id ? 'Edit testimonial' : 'Add testimonial', fields, record, async values => {
      const name = values.name.trim(), text = values.text.trim(), designation = values.designation.trim(), photo = values.photo.trim();
      const order = Number(values.order), rating = values.rating ? Number(values.rating) : null;
      if (name.length < 2 || name.length > 120) throw new Error('Customer name must be 2–120 characters.');
      if (text.length < 10 || text.length > 2000) throw new Error('Testimonial text must be 10–2000 characters.');
      if (designation.length > 160) throw new Error('Designation / company must be 160 characters or fewer.');
      if (photo && (!/^https:\/\/[^"'<>\s]+$/i.test(photo) || photo.length > 2048)) throw new Error('Profile image URL must be a valid HTTPS URL under 2048 characters.');
      if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) throw new Error('Rating must be a whole number from 1 to 5.');
      if (!Number.isInteger(order) || order < 0) throw new Error('Display order must be a non-negative whole number.');
      await store.save('testimonials', { ...record, name, designation, text, rating, photo, visible: values.visible === 'true', order });
      toast('Testimonial saved. Publish the website to update production content.');
      webView('testimonials');
    });
  };
  if (canCreate) $('#t-add').onclick = () => edit({ name: '', designation: '', text: '', rating: null, photo: '', visible: false, order: rows.length ? Math.max(...rows.map(row => row.order)) + 1 : 0 });
  $('#t-testimonials').addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const record = store.list('testimonials').find(item => item.id === button.dataset.testEdit || item.id === button.dataset.testToggle || item.id === button.dataset.testDelete);
    if (!record) return;
    if (button.dataset.testEdit && canEdit) edit(record);
    if (button.dataset.testToggle && canEdit) {
      try { await store.save('testimonials', { ...record, visible: !record.visible }); toast(`Testimonial ${record.visible ? 'unpublished' : 'published'}. Publish the website to deploy the change.`); webView('testimonials'); }
      catch (error) { toast(error.message, false); }
    }
    if (button.dataset.testDelete && canDelete) ask('Delete this testimonial permanently?', async () => { await store.remove('testimonials', record.id); toast('Testimonial deleted. Publish the website to deploy the change.'); webView('testimonials'); });
  });
  if (canEdit) bindWebsitePublish('testimonials');
}
function mediaView(s) { const l = store.list('media'); let slots = store.get('media_slots', []);
  const canEdit = store.can('edit', 'media'), canDelete = store.can('delete', 'media');
  const slotLabels = { 'hero': 'Homepage hero', 'work': 'Work section', 'studio': 'Studio section', 'trust': 'Trust section', 'contact': 'Contact section' };
  const usageFor = (m) => (m.usage || []).concat(slots.filter(x => x.media_id === m.id).map(x => `Website: ${slotLabels[x.id] || x.id}`));
  s.innerHTML = `<h1 class="pt">Images & Media</h1><div class="note">Images are validated before upload (PNG, JPEG, WebP or GIF, max 1.5 MB). Media in use cannot be deleted. Website image slots are shown below.${canEdit ? '' : ' Your role cannot upload, replace, delete or assign media.'}</div>${cleanupPanel('media')}
  <div class="bar">${canEdit ? '<button class="b" id="m-add">+ Upload image</button>' : ''}</div><div class="thumbs">${l.length ? l.map((m) => `<figure><img src="${m.data || m.url || ''}" alt="${esc(m.alt || m.name)}"><b>${esc(m.name)}</b><small>${Math.round(m.size / 1024)} KB</small><div>${canEdit ? `<button class="b o s" data-r="${m.id}">Replace</button>` : ''}${canDelete ? ` <button class="b o s" data-d="${m.id}">Delete</button>` : ''}</div></figure>`).join('') : '<p class="em">No media yet.</p>'}</div>`;
  $$('[data-retry-cleanup]', s).forEach(button => {
    button.onclick = () => retryStorageCleanup(button.dataset.cleanupBucket, button.dataset.retryCleanup);
  });
  const f = [{ k: 'data', l: 'Image file', t: 'file', req: 1 }, { k: 'alt', l: 'Alt text (describes the image)', t: 'text', req: 1 }];
  const save = (rec) => async (o) => {
    if (!store.can(rec.id ? 'edit' : 'create', 'media')) throw new Error('Not allowed.');
    const el = $('#g-data').files[0];
    if (el && !/^image\/(png|jpeg|webp|gif)$/.test(el.type)) throw new Error('Use a PNG, JPEG, WebP or GIF image.');
    const next = { ...rec, data: o.data, alt: o.alt, name: el ? el.name : rec.name, size: el ? el.size : rec.size, mime: el ? el.type : rec.mime, usage: rec.usage || [] };
    if (store.remote && el) {
      const id = rec.id || crypto.randomUUID();
      const path = `media/${id}/${crypto.randomUUID()}-${el.name.replace(/[^a-z0-9.-]/gi,'_')}`;
      const { uploadFile, deleteStorageObject, uploadAndPersistStorageObject } = await import('./supabase.js');
      next.id = id;
      next.path = path;
      delete next.data;
      let result;
      try {
        result = await uploadAndPersistStorageObject({
          bucket: 'media',
          path,
          previousPath: rec.path,
          upload: () => uploadFile('media', path, el, { contentType: el.type }),
          persist: () => store.save('media', next),
          remove: deleteStorageObject,
          queueCleanup: (bucket, objectPath) => store.queueStorageCleanup(bucket, objectPath),
        });
      } catch (error) {
        webView('media');
        throw error;
      }
      webView('media');
      if (result.cleanupPending) {
        const { path: pendingPath } = result.cleanupPending;
        const detail = result.cleanupError?.message || 'Storage removal failed.';
        toast(`Image saved, but cleanup failed for "${pendingPath}": ${detail}`, false);
        return { warning: `Image saved; cleanup failed for "${pendingPath}": ${detail}` };
      }
      toast('Uploaded.');
      return;
    }
    if (!store.remote && !/^data:image\//.test(o.data)) throw new Error('Please choose an image file.');
    await store.save('media', next);
    webView('media');
    toast('Saved.');
  };
  if (canEdit) $('#m-add').onclick = () => formDlg('Upload image', f, {}, save({}));
  $$('[data-r]', s).forEach((b) => (b.onclick = () => formDlg('Replace image', f, store.list('media').find((m) => m.id === b.dataset.r), save(store.list('media').find((m) => m.id === b.dataset.r)))));
  $$('[data-d]', s).forEach((b) => (b.onclick = () => {
    const media = store.list('media').find(m => m.id === b.dataset.d), usage = usageFor(media);
    if (usage.length) return toast(`Cannot delete: in use by ${usage.join(', ')}.`, false);
    ask('Delete this image permanently?', async () => {
      try {
        if (store.remote) {
          const { removeRecord } = await import('./supabase.js');
          await removeRecord('media', b.dataset.d);
        } else await store.remove('media', b.dataset.d);
        store.setLocal('media', store.list('media').filter(item => item.id !== b.dataset.d));
        webView('media');
        toast('Deleted.');
      } catch (error) {
        if (error.recordDeleted) {
          store.setLocal('media', store.list('media').filter(item => item.id !== b.dataset.d));
          try { store.queueStorageCleanup(error.storageBucket, error.storagePath); }
          catch (queueError) { error.message += ` Retry details could not be saved: ${queueError.message}`; }
          webView('media');
        }
        toast(error.message, false);
      }
    });
  }));
  s.insertAdjacentHTML('beforeend', `<div class="pn"><h2>Website image slots</h2>${Object.entries(slotLabels).map(([id,label]) => `<label>${label}<select data-slot="${id}" ${canEdit ? '' : 'disabled'}><option value="">No image</option>${l.map(m=>`<option value="${m.id}" ${slots.find(x=>x.id===id)?.media_id===m.id?'selected':''}>${esc(m.name)}</option>`).join('')}</select></label>`).join('')}</div>`);
  $$('[data-slot]', s).forEach(el => el.addEventListener('change', async () => {
    if (!store.can('edit', 'media_slots')) return toast('Not allowed.', false);
    const previous = slots.find(x => x.id === el.dataset.slot);
    const next = slots.filter(x => x.id !== el.dataset.slot);
    if (el.value) next.push({ id: el.dataset.slot, media_id: el.value, alt: l.find(m=>m.id===el.value)?.alt || '' });
    el.disabled = true;
    try { await store.persist('media_slots', next); slots = next; toast('Website image slot updated.'); }
    catch (error) { el.value = previous?.media_id || ''; toast(error.message, false); }
    finally { el.disabled = !canEdit; }
  }));
}
// ---- dashboard / reports / users
function dash() { const c = clients(), pr = store.list('projects'), pay = store.list('payments'), pend = c.reduce((a, x) => a + pendingFor(x, pay), 0);
  $('#p-dash').innerHTML = `<h1 class="pt">Dashboard</h1><div class="cards"><div class="cd"><small>Clients</small><b>${c.length}</b></div><div class="cd"><small>Active projects</small><b>${pr.filter((p) => ['In progress', 'In review', 'Proposal sent'].includes(p.status)).length}</b></div><div class="cd"><small>Quotations generated</small><b>${store.list('quotations').length}</b></div><div class="cd"><small>Payments received</small><b>${inr(sum(pay))}</b></div><div class="cd"><small>Pending (client total − payments)</small><b>${inr(pend)}</b></div></div>
  <div class="note">${store.remote ? "Figures are from your connected Supabase records. Nothing is estimated or sample data." : "Figures come only from records saved in this browser. Nothing is estimated or sample data."}</div>${c.length || pr.length ? '' : '<p class="em">No data yet. Start by adding a client under Client Directory.</p>'}`; }
function reports() { const pay = store.list('payments'), c = clients(), pr = store.list('projects'), by = {}; pay.forEach((p) => (by[monthKey(p.date)] = (by[monthKey(p.date)] || 0) + num(p.amount)));
  if (!store.can('read', 'payments')) { $('#p-reports').innerHTML = '<h1 class="pt">Finance & Reports</h1><p class="em">Your role cannot view financial reports.</p>'; return; }
  $('#p-reports').innerHTML = `<h1 class="pt">Finance & Reports</h1><div class="bar"><button class="b g" id="r-pay">Export payments CSV</button><button class="b g" id="r-pro">Export projects CSV</button></div>
  <div class="pn"><h2>Payments by month</h2><div class="tw"><table><thead><tr><th>Month</th><th>Received</th></tr></thead><tbody>${Object.keys(by).sort().reverse().map((k) => `<tr><td>${k}</td><td>${inr(by[k])}</td></tr>`).join('') || '<tr><td colspan="2" class="em">No payments recorded.</td></tr>'}</tbody></table></div></div>
  <div class="pn"><h2>Outstanding by client</h2><div class="tw"><table><thead><tr><th>Client</th><th>Contract total</th><th>Paid</th><th>Pending</th></tr></thead><tbody>${c.map((x) => `<tr><td>${esc(x.name)}</td><td>${inr(x.total)}</td><td>${inr(sum(pay.filter((p) => p.clientId === x.id)))}</td><td>${inr(pendingFor(x, pay))}</td></tr>`).join('') || '<tr><td colspan="4" class="em">No clients yet.</td></tr>'}</tbody></table></div></div>
  <div class="pn"><h2>Projects by status</h2><div class="tw"><table><thead><tr><th>Status</th><th>Count</th></tr></thead><tbody>${STATUS.map((s) => `<tr><td>${s}</td><td>${pr.filter((p) => p.status === s).length}</td></tr>`).join('')}</tbody></table></div></div>`;
  $('#r-pay').onclick = () => download(new Blob([toCSV(['Date', 'Client', 'Amount (INR)', 'Kind', 'Mode', 'Reference', 'Notes'], pay.map((p) => [p.date, cname(p.clientId), p.amount, p.kind, p.mode, p.ref, p.notes]))], { type: 'text/csv;charset=utf-8' }), `MadeByUs_Payments_${today()}.csv`);
  $('#r-pro').onclick = () => download(new Blob([toCSV(['Title', 'Client', 'Status', 'Type', 'Start', 'Due', 'Value (INR)'], pr.map((p) => [p.title, cname(p.clientId), p.status, p.type, p.start, p.due, p.value]))], { type: 'text/csv;charset=utf-8' }), `MadeByUs_Projects_${today()}.csv`); }
const users = () => {
  if (!store.configured) { $('#p-users').innerHTML = `<h1 class="pt">User & Access Management</h1><div class="pn"><h2>Current mode: local, single administrator</h2><p>Access is protected by one local password. This is a convenience lock, <b>not server-side security</b>.</p></div>`; return; }
  const profiles = store.list('profiles');
  $('#p-users').innerHTML = `<h1 class="pt">User & Access Management</h1><div class="note">To add a user, an authorized project operator creates or invites them in Supabase Dashboard → Authentication → Users. An Owner then creates the matching profile in the Supabase SQL Editor using that Auth user’s UUID; see the secure SQL template in DEPLOYMENT.md. Do not put service-role or Secret API keys in this app. Only an Owner can change roles here, and database RLS rejects role writes from other users.</div><div class="tw"><table><thead><tr><th>User</th><th>Role</th><th></th></tr></thead><tbody>${profiles.map(p=>`<tr><td>${esc(p.full_name || p.email || p.id)}</td><td><select data-role="${p.id}" ${store.can('manage_users')?'':'disabled'}>${['owner','admin','accountant','project_manager','staff'].map(r=>`<option ${p.role===r?'selected':''}>${r}</option>`).join('')}</select></td><td>${store.can('manage_users')?'<button class="b o s" data-save-role="'+p.id+'">Save role</button>':'—'}</td></tr>`).join('')||'<tr><td colspan="3" class="em">No profiles found.</td></tr>'}</tbody></table></div>`;
  $$('[data-save-role]', $('#p-users')).forEach(b => b.onclick = async () => { try { await store.updateProfile(b.dataset.saveRole, { role: $('[data-role="'+b.dataset.saveRole+'"]').value }); toast('Role updated.'); go(); } catch (error) { toast(error.message, false); } });
};
// ---- client profile
function profile(id) { const c = clients().find((x) => x.id === id); if (!c) return; const pay = store.list('payments').filter((p) => p.clientId === id);
  const L = (t, rows) => `<div><h3 style="margin:.4rem 0">${t}</h3>${rows.length ? '<ul>' + rows.map((r) => `<li>${r}</li>`).join('') + '</ul>' : '<p class="mut">None yet.</p>'}</div>`;
  $('#gvt').textContent = c.name; $('#gvb').innerHTML = `<p>${esc(c.contact || '—')} · ${esc(c.phone || '—')} · ${esc(c.type)} · AMC: ${esc(c.amc)}</p><p><b>Total:</b> ${inr(c.total)} · <b>Paid (payment records):</b> ${inr(sum(pay))} · <b>Pending:</b> ${inr(pendingFor(c, store.list('payments')))}</p>`
    + L('Projects', store.list('projects').filter((p) => p.clientId === id).map((p) => `${esc(p.title)} — ${esc(p.status)}`)) + L('Quotations', store.list('quotations').filter((q) => q.clientId === id).map((q) => `${esc(q.no)} — ${inr(q.total)} (${esc(q.date)})`))
    + L('Payments', pay.map((p) => `${esc(p.date)} — ${inr(p.amount)} — ${esc(p.kind)}`)) + L('Receipts', store.list('receipts').filter((r) => r.clientId === id).map((r) => `${esc(r.no)} — ${inr(r.amount)} (${esc(r.status)})`)); $('#gvw').showModal(); }
function contactInformation() {
  const r = store.get('contact_info', {});
  const canEditInfo = store.can('edit', 'contact_info');
  $('#p-contact').innerHTML = `<h1 class="pt">Contact Information</h1><p class="mut">Manage the contact details shown across the agency and website.</p><div class="pn"><div class="g2">
  ${[['email','Email','email'],['phone','Phone','tel'],['address','Address','text'],['hours','Business hours','text'],['social','Social links','text']].map(([k,l,t]) => `<label>${l}<input id="ci-${k}" type="${t}" value="${esc(r[k] || '')}" ${canEditInfo?'':'disabled'}></label>`).join('')}
  </div>${canEditInfo?'<button class="b" id="ci-save">Save contact information</button>':''}<p class="msg" id="ci-msg" role="status"></p></div>`;
  if (canEditInfo) $('#ci-save').onclick = async () => {
    const next = Object.fromEntries(['email','phone','address','hours','social'].map(k => [k, $('#ci-'+k).value.trim()]));
    const source = getDraft(), draft = { ...source, values: { ...source.values }, show: { ...source.show } };
    draft.values = { ...draft.values, 'contact.email': next.email, 'contact.phone': next.phone, 'social.links': next.social };
    try {
      await store.set('contact_info', next);
      await store.set('web_draft', draft);
      $('#ci-msg').textContent = 'Contact information saved.'; $('#ci-msg').className = 'msg k';
    } catch (error) {
      $('#ci-msg').textContent = error.message; $('#ci-msg').className = 'msg e';
    }
  };
}
function clientHistory() {
  const rows = clients().map(c => {
    const pay = store.list('payments').filter(p => p.clientId === c.id);
    const advances = store.list('advance_payments').filter(p => p.clientId === c.id);
    return { c, payments: pay, advances, projects: store.list('projects').filter(p => p.clientId === c.id), quotations: store.list('quotations').filter(q => q.clientId === c.id), receipts: store.list('receipts').filter(r => r.clientId === c.id) };
  });
  $('#p-client-history').innerHTML = `<h1 class="pt">Client History</h1><div class="bar"><input type="search" id="ch-q" placeholder="Search clients…" aria-label="Search client history"></div><div class="tw"><table><thead><tr><th>Client</th><th>Projects</th><th>Quotations</th><th>Payments</th><th>Advances</th><th>Receipts</th><th>Outstanding</th></tr></thead><tbody id="ch-body"></tbody></table></div>`;
  const render = () => { const q = $('#ch-q').value.toLowerCase(), l = rows.filter(x => !q || [x.c.name,x.c.contact,x.c.phone].join(' ').toLowerCase().includes(q));
    $('#ch-body').innerHTML = l.map(x => `<tr><td><b>${esc(x.c.name)}</b><br><small>${esc(x.c.contact || '—')}</small></td><td>${x.projects.length}</td><td>${x.quotations.length}</td><td>${inr(sum(x.payments))}</td><td>${inr(sum(x.advances))}</td><td>${x.receipts.length}</td><td><b>${inr(pendingFor(x.c, x.payments))}</b></td></tr>`).join('') || '<tr><td colspan="7" class="em">No client history found.</td></tr>'; };
  $('#ch-q').addEventListener('input', render); render();
}
function projectDetails() {
  const projects = store.list('projects');
  $('#p-project-details').innerHTML = `<h1 class="pt">Project Details</h1><div class="bar"><input type="search" id="pd-q" placeholder="Search projects…" aria-label="Search projects"></div><div class="tw"><table><thead><tr><th>Project</th><th>Client</th><th>Status</th><th>Dates</th><th>Value</th><th></th></tr></thead><tbody id="pd-body"></tbody></table></div>`;
  const render = () => { const q = $('#pd-q').value.toLowerCase(), l = projects.filter(p => !q || [p.title,p.status,cname(p.clientId)].join(' ').toLowerCase().includes(q));
    $('#pd-body').innerHTML = l.map(p => `<tr><td><b>${esc(p.title)}</b><br><small>${esc(p.type || '—')}</small></td><td>${esc(cname(p.clientId))}</td><td>${esc(p.status)}</td><td>${esc(p.start || '—')} → ${esc(p.due || '—')}</td><td>${inr(p.value)}</td><td><button class="b o s" data-detail="${p.id}">View details</button></td></tr>`).join('') || '<tr><td colspan="6" class="em">No projects found.</td></tr>'; };
  $('#pd-q').addEventListener('input', render); $('#pd-body').onclick = e => { const p = projects.find(x => x.id === e.target.dataset.detail); if (!p) return;
    $('#gvt').textContent = p.title; $('#gvb').innerHTML = `<p><b>Client:</b> ${esc(cname(p.clientId))}</p><p><b>Status:</b> ${esc(p.status)}</p><p><b>Type:</b> ${esc(p.type || '—')}</p><p><b>Start:</b> ${esc(p.start || '—')} · <b>Due:</b> ${esc(p.due || '—')}</p><p><b>Value:</b> ${inr(p.value)}</p><h3>Notes</h3><p>${esc(p.notes || 'No notes.')}</p>`; $('#gvw').showModal(); };
  render();
}
function advancePayments() {
  RENDER['advance-payments']();
}
function migrationPanel() {
  const status = store.get('migration_status', {});
  const canMigrate = store.can('edit', 'migration_status');
  const host = document.createElement('div');
  host.className = 'pn';
  host.innerHTML = `<h2>Legacy data migration</h2><p class="mut">Existing browser records are preserved. Migration validates and deduplicates records; it never clears localStorage automatically.</p><div class="bar">${canMigrate?'<button class="b" id="mig-run">Validate & migrate</button>':''}<button class="b o" id="mig-export">Export legacy backup</button>${canMigrate?'<label class="b o" style="cursor:pointer">Restore backup<input id="mig-restore" type="file" accept="application/json" hidden></label>':''}</div><div id="mig-status" class="note">${status.complete ? `Migration complete (${status.finishedAt || 'date unavailable'}).` : status.errors?.length ? `Migration errors: ${esc(status.errors.join('; '))}` : 'No completed migration.'}</div>`;
  $('#p-set').append(host);
  if (canMigrate) $('#mig-run').onclick = async () => {
    $('#mig-status').textContent = 'Validating and migrating…';
    try { const result = await migrateLegacyData(); $('#mig-status').textContent = result.skipped ? 'Migration already completed; no duplicate records were added.' : result.complete ? `Migration complete. ${Object.entries(result.migrated).map(([k,v]) => `${k}: ${v}`).join(', ')}` : `Migration completed with errors: ${result.errors.join('; ')}`; }
    catch (error) { $('#mig-status').textContent = error.message; }
  };
  $('#mig-export').onclick = () => download(new Blob([JSON.stringify(exportLegacyData(), null, 2)], { type: 'application/json' }), `MadeByUs_Legacy_Backup_${today()}.json`);
  if (canMigrate) $('#mig-restore').onchange = async e => {
    try { const data = JSON.parse(await e.target.files[0].text()); const result = await restoreLegacySnapshot(data); $('#mig-status').textContent = `Rollback snapshot restored (${result.collections.join(', ')}).`; }
    catch (error) { $('#mig-status').textContent = error.message; }
  };
}
// ---- router + sidebar
const NAV = [['#/dash', 'Dashboard'], ['h', 'Website Management'], ['#/web/homepage', 'Homepage'], ['#/web/pages', 'Pages & Sections'], ['#/web/editor', 'Content Editor'], ['#/web/testimonials', 'Testimonials'], ['#/web/media', 'Images & Media'], ['#/web/settings', 'Website Settings'], ['#/web/seo', 'SEO Settings'], ['#/web/navfooter', 'Navigation & Footer'], ['h', 'Inquiries'], ['#/phone-callback', 'Phone Call Back'], ['#/start-project', 'Start a Project'], ['#/bookings', 'Meeting Requests'], ['h', 'Appointments'], ['#/availability', 'Availability'],
  ['h', 'Client Management'], ['#/clients', 'Client Directory & Profiles'], ['#/client-history', 'Client History'], ['#/contact', 'Contact Information'], ['#/projects', 'Projects'], ['#/project-details', 'Project Details'], ['h', 'Quotations'], ['#/qt', 'Create Quotation'], ['#/qth', 'Quotation History'], ['h', 'Payments & Receipts'], ['#/payments', 'Payments & Proofs'], ['#/advance-payments', 'Advance Payments'], ['#/inv', 'Generate Receipt'], ['#/invh', 'Receipt History'], ['h', 'Business'], ['#/reports', 'Finance & Reports'], ['#/set', 'Settings'], ['#/users', 'Users & Access']];
const SEC = { dash: 'dash', clients: 'clients', 'client-history': 'client-history', contact: 'contact', projects: 'projects', 'project-details': 'project-details', qt: 'qt', qth: 'qth', payments: 'payments', 'advance-payments': 'advance-payments', inv: 'inv', invh: 'invh', reports: 'reports', set: 'set', users: 'users', web: 'web', 'phone-callback': 'phone-callback', 'start-project': 'start-project', bookings: 'bookings', availability: 'availability' };
function fillSelects() { const o = (v) => '<option value="">Manual entry</option>' + clients().map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join(''); const a = $('#q-link'), b = $('#i-cl'); if (a) { const v = a.value; a.innerHTML = o(); a.value = clients().some((c) => c.id === v) ? v : ''; } if (b) { const v = b.value; b.innerHTML = o(); b.value = clients().some((c) => c.id === v) ? v : ''; } }
function go() { const [r, sub] = (location.hash.replace(/^#\/?/, '') || 'dash').split('/'); const key = SEC[r] ? r : 'dash';
  $$('main>section').forEach((s) => (s.hidden = s.id !== 'p-' + SEC[key])); $$('#sb a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#/' + key + (key === 'web' ? '/' + (sub || 'homepage') : ''))); $('#sb').classList.remove('open');
  fillSelects(); ({ dash, reports, users, contact: contactInformation, 'client-history': clientHistory, 'project-details': projectDetails, 'advance-payments': advancePayments }[key] || (() => {}))(); if (key === 'web') webView(VIEWS[sub] ? sub : 'homepage'); RENDER[key]?.(); }
let started = false;
window.__mbuHist = async (coll, rec) => {
  if (!store.can('create', coll)) return false;
  if (store.list(coll).some((x) => x.no === rec.no)) return false;
  try {
    await store.save(coll, rec);
    if (coll === 'receipts' && rec.clientId && store.can('create', 'payments')) {
      try { await store.save('payments', { clientId: rec.clientId, projectId: '', date: rec.date, amount: rec.amount, kind: rec.milestone, mode: rec.mode, ref: rec.utr, notes: 'Created from receipt ' + rec.no, proof: '', receiptNo: rec.no }); }
      catch (error) { throw new Error(`Receipt history was saved, but its linked payment could not be saved: ${error.message}`); }
    }
    return true;
  } catch (error) {
    toast(error.message, false);
    return false;
  }
};
window.__mbuInitModules = () => { if (started) { go(); return; } started = true; ensureDialogs();
  $('#sb').innerHTML = `<div class="lg"><svg width="30" height="25"><use href="#mb"/></svg><b>Made By Us</b><span>Admin</span></div>${NAV.map(([h, l]) => (h === 'h' ? `<h4>${l}</h4>` : `<a href="${h}">${l}</a>`)).join('')}<button class="lo" id="lo">Log out</button>`;
  mkSection('dash', 'Dashboard', ''); mkSection('web', '', ''); mkSection('reports', 'Finance & Reports', ''); mkSection('users', 'Users & Access', '');
  mkSection('contact', 'Contact Information', ''); mkSection('client-history', 'Client History', ''); mkSection('project-details', 'Project Details', '');
  mkSection('advance-payments', 'Advance Payments', '');
  initAppointments({ mkSection, formDlg, ask, toast, RENDER });
  initInquiries({ mkSection, toast, RENDER });
  RENDER['advance-payments'] = crud({ route: 'advance-payments', title: 'Advance Payments', coll: 'advance_payments', intro: 'Track advances independently from regular payment records.', fields: () => [{ k:'clientId', l:'Client', t:'select', o:cliOpts().slice(1), req:1 }, { k:'projectId', l:'Project', t:'select', o:[['','— none —'],...store.list('projects').map(p=>[p.id,p.title])] }, { k:'date', l:'Payment date', t:'date', req:1 }, { k:'amount', l:'Amount (₹)', t:'number', req:1, pos:1 }, { k:'mode', l:'Mode', t:'select', o:['UPI','Bank Transfer','Cash','Card'] }, { k:'reference', l:'Reference' }, { k:'notes', l:'Notes', t:'textarea' }], cols: [['Date',r=>esc(r.date)],['Client',r=>esc(cname(r.clientId))],['Project',r=>esc(store.list('projects').find(p=>p.id===r.projectId)?.title||'—')],['Amount',r=>`<b>${inr(r.amount)}</b>`],['Mode',r=>esc(r.mode)],['Reference',r=>esc(r.reference||'—')]] });
  migrationPanel();
  RENDER.projects = crud({ route: 'projects', title: 'Projects', coll: 'projects', intro: 'Track every project and link it to a client.', fields: () => [{ k: 'title', l: 'Project title', req: 1 }, { k: 'clientId', l: 'Client', t: 'select', o: cliOpts() }, { k: 'status', l: 'Status', t: 'select', o: STATUS }, { k: 'type', l: 'Project type', t: 'select', o: ['Website', 'E-commerce', 'Web application', 'Business management system', 'UI/UX or branding', 'Redesign or maintenance', 'Other'] }, { k: 'start', l: 'Start date', t: 'date' }, { k: 'due', l: 'Due date', t: 'date' }, { k: 'value', l: 'Project value (₹)', t: 'number' }, { k: 'notes', l: 'Notes', t: 'textarea' }],
    cols: [['Project', (r) => `<b>${esc(r.title)}</b>`], ['Client', (r) => esc(cname(r.clientId))], ['Status', (r) => `<span class="tg">${esc(r.status)}</span>`], ['Due', (r) => esc(r.due || '—')], ['Value', (r) => inr(r.value)]] });
  RENDER.payments = crud({ route: 'payments', title: 'Payments & Proofs', coll: 'payments', intro: 'Payment records, proofs of payment and pending amounts. Receipts generated for a linked client add a record here automatically.',
    fields: () => [{ k: 'clientId', l: 'Client', t: 'select', o: cliOpts().slice(1), req: 1 }, { k: 'projectId', l: 'Project (optional)', t: 'select', o: [['', '— none —'], ...store.list('projects').map((p) => [p.id, p.title])] }, { k: 'date', l: 'Payment date', t: 'date', req: 1 }, { k: 'amount', l: 'Amount (₹)', t: 'number', req: 1, pos: 1 }, { k: 'kind', l: 'Payment type', t: 'select', o: ['50% Advance Payment', '30% Demo Milestone', '20% Final Handover Payment', 'AMC Renewal', 'Full Payment', 'Other'] }, { k: 'mode', l: 'Mode', t: 'select', o: ['UPI', 'Bank Transfer', 'Cash', 'Card'] }, { k: 'ref', l: 'Transaction / UTR reference' }, { k: 'proof', l: 'Payment proof (image or PDF, max 1.5 MB)', t: 'file' }, { k: 'notes', l: 'Notes', t: 'textarea' }],
    cols: [['Date', (r) => esc(r.date)], ['Client', (r) => esc(cname(r.clientId))], ['Type', (r) => esc(r.kind)], ['Amount', (r) => `<b>${inr(r.amount)}</b>`], ['Reference', (r) => esc(r.ref || '—')], ['Proof', (r) => (r.proof ? `<button class="b o s" data-proof="${esc(r.id)}">Download</button>` : '—')]],
    saveHook: async (o, rec) => {
      const file = $('#g-proof').files[0];
      let proof = o.proof;
      if (file) {
        if (!/^image\/(png|jpeg|webp|gif)$|^application\/pdf$/.test(file.type)) throw new Error('Payment proof must be PNG, JPEG, WebP, GIF or PDF.');
        if (file.size > 1.5 * 1024 * 1024) throw new Error('Payment proof is larger than 1.5 MB.');
        if (store.remote) {
          const id = rec.id || crypto.randomUUID();
          const path = `payment-proofs/${o.clientId}/${id}/${crypto.randomUUID()}-${file.name.replace(/[^a-z0-9.-]/gi, '_')}`;
          const { uploadFile, deleteStorageObject, uploadAndPersistStorageObject } = await import('./supabase.js');
          proof = path;
          o.id = id;
          const saved = { ...rec, ...o, id, proof, ...(!rec.id ? { createdAt: new Date().toISOString() } : {}) };
          let result;
          try {
            result = await uploadAndPersistStorageObject({
              bucket: 'payment-proofs',
              path,
              previousPath: rec.proof,
              upload: () => uploadFile('payment-proofs', path, file, { contentType: file.type }),
              persist: () => store.save('payments', saved),
              remove: deleteStorageObject,
              queueCleanup: (bucket, objectPath) => store.queueStorageCleanup(bucket, objectPath),
            });
          } catch (error) {
            RENDER.payments?.();
            throw error;
          }
          if (result.cleanupPending) return { warning: `Payment saved; cleanup failed for "${result.cleanupPending.path}": ${result.cleanupError?.message || 'Storage removal failed.'} Retry from this page.` };
          return;
        }
      }
      await store.save('payments', { ...rec, ...o, proof });
    },
    extra: (all) => `${cleanupPanel('payment-proofs')}<div class="pn" style="margin-top:1rem"><h2>Per client</h2><div class="tw"><table><thead><tr><th>Client</th><th>Contract total</th><th>Paid</th><th>Pending</th></tr></thead><tbody>${clients().map((c) => `<tr><td>${esc(c.name)}</td><td>${inr(c.total)}</td><td>${inr(sum(all.filter((p) => p.clientId === c.id)))}</td><td><b>${inr(pendingFor(c, all))}</b></td></tr>`).join('') || '<tr><td colspan="4" class="em">No clients yet.</td></tr>'}</tbody></table></div></div>` });
  history('qth', 'Quotation History', 'quotations', [['No.', (r) => `<b>${esc(r.no)}</b>`], ['Date', (r) => esc(r.date)], ['Client', (r) => esc(r.client || cname(r.clientId))], ['Title', (r) => esc(r.title || '—')], ['Total', (r) => inr(r.total)]], 'Metadata of quotations generated here. The PDFs are saved to your computer when generated.');
  history('invh', 'Receipt History', 'receipts', [['No.', (r) => `<b>${esc(r.no)}</b>`], ['Date', (r) => esc(r.date)], ['Client', (r) => esc(r.client || cname(r.clientId))], ['Milestone', (r) => esc(r.milestone)], ['Paid', (r) => inr(r.amount)], ['Status', (r) => esc(r.status)]], 'Metadata of receipts generated here. The PDFs are saved to your computer when generated.');
  $('#lo').onclick = async () => { sessionStorage.removeItem('mbu_ok'); await store.signOut(); location.reload(); }; $('#mt').onclick = () => $('#sb').classList.toggle('open');
  document.addEventListener('click', (e) => { const p = e.target.dataset?.p; if (p) profile(p); });
  const link = (a, b) => { const el = $(a); el && el.addEventListener('change', () => { const c = clients().find((x) => x.id === el.value); if (c) b(c); }); };
  link('#q-link', (c) => { $('#q-c').value = c.contact || c.name; $('#q-b').value = c.name; $('#q-p').value = c.phone || ''; });
  addEventListener('hashchange', go); go(); };
