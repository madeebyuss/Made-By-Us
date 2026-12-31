/* Book a Call: date -> time -> details -> review -> confirmation, plus reschedule/cancel via a private link (#manage=REF.TOKEN).
   Talks to the backend only through the adapter below. In 'mock' mode nothing leaves the browser. */
(function () {
  const C = Object.assign({ mode: 'mock', apiUrl: '', businessTimezone: 'Asia/Kolkata', settings: {}, hours: null, exceptions: [] }, window.MBU_BOOKING || {}), B = window.MBUBooking, TZ = C.businessTimezone, LIVE = C.mode === 'api';
  if (!B) return;
  const $ = (q, c = document) => c.querySelector(q), $$ = (q, c = document) => [...c.querySelectorAll(q)];
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = { settings: { ...B.DEFAULT_SETTINGS, ...C.settings, timezone: TZ }, hours: C.hours || B.DEFAULT_HOURS };
  // ---------- adapters
  const LSK = 'mbu_preview_bookings', load = () => JSON.parse(localStorage.getItem(LSK) || '[]'), save = (v) => localStorage.setItem(LSK, JSON.stringify(v));
  const rnd = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const mctx = (ignore) => ({ settings: S.settings, hours: S.hours, exceptions: C.exceptions || [], busy: [], bookings: load(), now: new Date(), ignoreBookingId: ignore });
  const view = (b) => ({ ref: b.ref, status: b.status, start: b.startAt, end: b.endAt, name: b.name, meetUrl: null, timezone: TZ });
  const mock = {
    dates: async (month) => B.datesWithSlots({ ...mctx(), month }), slots: async (date) => B.generateSlots({ ...mctx(), date }),
    async book(i) { if (!B.isSlotAvailable(i.start, mctx())) throw { code: 'slot_unavailable' }; const l = load(), start = new Date(i.start), end = new Date(+start + S.settings.slotMinutes * 60000), token = rnd(24), b = { id: rnd(6), ref: rnd(4).toUpperCase(), token, name: i.name, email: i.email, company: i.company, notes: i.notes, startAt: start.toISOString(), endAt: end.toISOString(), status: 'confirmed' }; l.push(b); save(l); return { booking: view(b), manageToken: token }; },
    async get(ref, token) { const b = load().find((x) => x.ref === ref && x.token === token); if (!b) throw { code: 'not_found' }; return view(b); },
    async cancel(ref, token) { const l = load(), b = l.find((x) => x.ref === ref && x.token === token); if (!b) throw { code: 'not_found' }; b.status = 'cancelled'; save(l); },
    async reschedule(ref, token, start) { const l = load(), b = l.find((x) => x.ref === ref && x.token === token); if (!b) throw { code: 'not_found' }; if (!B.isSlotAvailable(start, mctx(b.id))) throw { code: 'slot_unavailable' }; b.startAt = new Date(start).toISOString(); b.endAt = new Date(+new Date(start) + S.settings.slotMinutes * 60000).toISOString(); save(l); return view(b); },
  };
  async function http(path, opts = {}) { let r; const { headers: extraHeaders, ...rest } = opts; try { r = await fetch(C.apiUrl.replace(/\/$/, '') + path, { ...rest, headers: { 'content-type': 'application/json', ...(C.anonKey ? { apikey: C.anonKey } : {}), ...(extraHeaders || {}) } }); } catch { throw { code: 'network' }; } const j = await r.json().catch(() => ({})); if (!r.ok) throw { code: j.error?.code || 'server_error', message: j.error?.message, fields: j.error?.fields }; return j; }
  const api = {
    dates: async (month) => { const j = await http('/availability?month=' + month); if (j.timezone) S.settings.timezone = j.timezone; return j.dates; }, slots: async (date) => (await http('/slots?date=' + date)).slots,
    book: (i) => http('/book', { method: 'POST', body: JSON.stringify(i) }), get: async (ref, token) => (await http(`/manage?ref=${encodeURIComponent(ref)}&token=${encodeURIComponent(token)}`)).booking,
    cancel: (ref, token) => http('/cancel', { method: 'POST', body: JSON.stringify({ ref, token }) }), reschedule: async (ref, token, start) => (await http('/reschedule', { method: 'POST', body: JSON.stringify({ ref, token, start }) })).booking,
  };
  const A = LIVE ? api : mock;

  async function sendCallback(input) {
    if (!LIVE) return { ok: true, preview: true };
    const endpoint = C.apiUrl.replace(/\/booking\/?$/, '/website-request');
    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(C.anonKey ? { apikey: C.anonKey } : {}) },
        body: JSON.stringify(input)
      });
    } catch { throw { code: 'network' }; }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw { code: result.error === 'origin_not_allowed' ? 'origin_not_allowed' : 'server_error', message: result.error || 'Could not submit your callback request.' };
    return result;
  }
  // ---------- state + helpers
  const st = { step: 'pick', month: null, dates: [], date: null, slots: [], slot: null, form: {}, booking: null, token: null, resched: null, loading: false, err: '' };
  const fmt = (b) => B.formatSlot(b.start, b.end, TZ), today = () => B.localParts(new Date(), TZ).date, monthOf = (d) => d.slice(0, 7);
  const monthLabel = (m) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(m + '-01T00:00:00Z'));
  const nextMonth = (m, n) => { const d = new Date(m + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
  const errText = (e) => ({ slot_unavailable: 'That time is no longer available. Please choose another slot.', network: 'We could not reach the booking service. Please check your connection and try again.', not_configured: 'Online booking is not available yet. Please use the contact form instead.', origin_not_allowed: 'This website address is not authorized to submit requests. Please use the contact details or try again later.', too_many: 'This email already has several upcoming bookings.', not_found: 'We could not find that booking.', calendar_error: e.message }[e.code] || e.message || 'Something went wrong. Please try again.');
  let dlg, body;
  function build() {
    if (dlg) return;
    dlg = document.createElement('dialog'); dlg.id = 'bk'; dlg.className = 'bk'; dlg.setAttribute('aria-labelledby', 'bk-t');
    dlg.innerHTML = `<div class="bk-box"><div class="bk-h"><div><h2 id="bk-t" tabindex="-1">Book a call</h2><p class="bk-sub">A short conversation about your idea.</p></div><button class="bk-x" type="button" aria-label="Close booking">✕</button></div>
    <p class="bk-mode" role="note"></p><ol class="bk-steps" aria-label="Booking steps"></ol><div id="bk-body"></div><p class="bk-live sr" role="status" aria-live="polite" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap"></p></div>`;
    document.body.append(dlg); body = $('#bk-body', dlg);
    $('.bk-x', dlg).onclick = () => dlg.close(); dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    $('.bk-mode', dlg).innerHTML = LIVE ? 'Times are shown in ' + esc(fmt({ start: new Date().toISOString(), end: new Date().toISOString() }).zone) + ' (business time zone).' : '<b>Preview mode.</b> This is a design preview: no real booking, calendar event, Meet link or email is created.';
    $('.bk-mode', dlg).className = 'bk-mode' + (LIVE ? '' : ' warn');
  }
  const steps = ['Date & time', 'Details', 'Review', 'Confirmed'], stepIdx = { pick: 0, details: 1, review: 2, done: 3, manage: 3 };
  function head(title) { $('#bk-t', dlg).textContent = title; const i = stepIdx[st.step]; $('.bk-steps', dlg).innerHTML = st.step === 'manage' ? '' : steps.map((s, k) => `<li ${k === i ? 'aria-current="step"' : ''} class="${k < i ? 'done' : ''}"><span>${k + 1}</span>${s}</li>`).join(''); }
  const live = (t) => { $('.bk-live', dlg).textContent = t; };
  // ---------- screens
  async function loadMonth(m) { st.month = m; st.loading = true; st.err = ''; paint(); try { st.dates = await A.dates(m); } catch (e) { st.dates = []; st.err = errText(e); } st.loading = false; paint(); }
  async function pickDate(d) { st.date = d; st.slot = null; st.slots = []; st.loading = 'slots'; paint(); try { st.slots = await A.slots(d); } catch (e) { st.err = errText(e); } st.loading = false; paint(); live(st.slots.length + ' times available'); }
  function calendar() {
    const first = st.month + '-01', lead = (B.weekdayOf(first) + 6) % 7, days = B.monthDates(st.month), min = monthOf(today()), max = monthOf(B.addDays(today(), S.settings.maxDaysAhead || 60));
    const cells = Array(lead).fill('<span></span>').concat(days.map((d) => { const ok = st.dates.includes(d), nm = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));
      return `<button type="button" class="bk-day${d === st.date ? ' sel' : ''}${d === today() ? ' today' : ''}" data-date="${d}" ${ok ? '' : 'disabled'} aria-pressed="${d === st.date}" aria-label="${nm}${ok ? ', available' : ', unavailable'}">${+d.slice(8)}</button>`; }));
    return `<div class="bk-cal"><div class="bk-cal-h"><button type="button" class="bk-nav" data-m="-1" aria-label="Previous month" ${st.month <= min ? 'disabled' : ''}>‹</button><b aria-live="polite">${monthLabel(st.month)}</b><button type="button" class="bk-nav" data-m="1" aria-label="Next month" ${st.month >= max ? 'disabled' : ''}>›</button></div>
      <div class="bk-grid" role="group" aria-label="Choose a date">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<span class="bk-wd" aria-hidden="true">${d}</span>`).join('')}${cells.join('')}</div>${st.loading === true ? '<p class="bk-note">Loading availability…</p>' : st.dates.length ? '' : '<p class="bk-note">No available dates this month.</p>'}</div>`;
  }
  function slotsPane() {
    if (!st.date) return '<div class="bk-slots"><p class="bk-note">Select a date to see available times.</p></div>';
    const f = B.formatSlot(st.date + 'T12:00:00Z', st.date + 'T12:00:00Z', 'UTC'); const z = B.formatSlot(new Date().toISOString(), new Date().toISOString(), TZ).zone;
    return `<div class="bk-slots"><h3>${esc(new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(st.date + 'T00:00:00Z')))}</h3><p class="bk-note">Times in ${esc(z)}. ${S.settings.slotMinutes}-minute call.</p>${st.loading === 'slots' ? '<p class="bk-note">Loading times…</p>' : st.slots.length ? `<div class="bk-times" role="group" aria-label="Available times">${st.slots.map((s) => { const x = fmt(s); return `<button type="button" class="bk-time${st.slot && st.slot.start === s.start ? ' sel' : ''}" data-start="${s.start}" aria-pressed="${!!(st.slot && st.slot.start === s.start)}">${esc(x.time)}</button>`; }).join('')}</div>` : '<p class="bk-note">No times left on this date. Please pick another day.</p>'}</div>`;
  }
  function pick() {
    head(st.resched ? 'Reschedule your call' : 'Book a call');
    body.innerHTML = `${st.err ? `<p class="bk-err" role="alert">${esc(st.err)}</p>` : ''}<div class="bk-pick">${calendar()}${slotsPane()}</div><div class="bk-f"><span class="bk-note">${st.slot ? 'Selected: ' + esc(fmt(st.slot).shortDate) + ', ' + esc(fmt(st.slot).time) : ''}</span><button type="button" class="bk-btn" data-act="next" ${st.slot ? '' : 'disabled'}>${st.resched ? 'Review new time' : 'Continue'}</button></div>`;
  }
  const F = (k, l, type = 'text', req = false, extra = '') => `<div class="bk-field" data-k="${k}"><label for="bkf-${k}">${l}${req ? '' : ' <span class="bk-opt">(optional)</span>'}</label>${type === 'textarea' ? `<textarea id="bkf-${k}" rows="3" maxlength="1000" aria-describedby="bke-${k}">${esc(st.form[k] || '')}</textarea>` : `<input id="bkf-${k}" type="${type}" value="${esc(st.form[k] || '')}" ${extra} aria-describedby="bke-${k}">`}<p class="bk-fe" id="bke-${k}" role="alert"></p></div>`;
  function details() { head('Your details'); body.innerHTML = `<form id="bk-form" novalidate>${F('name', 'Full name', 'text', true, 'autocomplete="name"')}${F('email', 'Email address', 'email', true, 'autocomplete="email"')}${F('company', 'Company / business name')}${F('notes', 'Brief description of your requirements', 'textarea')}<div class="bk-hp" aria-hidden="true"><label>Website<input tabindex="-1" autocomplete="off" id="bkf-website"></label></div><div class="bk-f"><button type="button" class="bk-btn ghost" data-act="back">Back</button><button class="bk-btn" type="submit">Review booking</button></div></form>`; $('#bkf-name', dlg).focus(); }
  const row = (k, v) => `<div class="bk-row"><dt>${k}</dt><dd>${v}</dd></div>`;
  function review() {
    head('Review your booking'); const x = fmt(st.slot);
    body.innerHTML = `${st.err ? `<p class="bk-err" role="alert">${esc(st.err)}</p>` : ''}<dl class="bk-sum">${row('Date', esc(x.date))}${row('Time', `${esc(x.time)} – ${esc(x.endTime)} ${esc(x.zone)}`)}${row('Duration', S.settings.slotMinutes + ' minutes')}${row('Name', esc(st.form.name))}${row('Email', esc(st.form.email))}${st.form.company ? row('Company', esc(st.form.company)) : ''}${st.form.notes ? row('Requirements', esc(st.form.notes)) : ''}</dl>
    <p class="bk-note">${LIVE ? 'A Google Calendar invitation with the date, time and Google Meet link will be emailed to you.' : 'Preview only: confirming will not create a real booking, calendar event, Meet link or email.'}</p><div class="bk-f"><button type="button" class="bk-btn ghost" data-act="${st.resched ? 'pick' : 'details'}">Back</button><button type="button" class="bk-btn" data-act="confirm" ${st.loading ? 'disabled' : ''}>${st.loading ? 'Confirming…' : st.resched ? 'Confirm new time' : 'Confirm booking'}</button></div>`;
  }
  const manageUrl = () => `${location.origin === 'null' ? '' : location.origin}${location.pathname}#manage=${st.booking.ref}.${st.token}`;
  function done(kind = 'confirmed') {
    const b = st.booking, x = fmt(b); head(kind === 'cancelled' ? 'Booking cancelled' : kind === 'rescheduled' ? 'Call rescheduled' : LIVE ? 'Your call is booked' : 'Preview confirmation');
    const meet = LIVE ? (b.meetUrl ? `<a class="bk-btn" href="${esc(b.meetUrl)}" target="_blank" rel="noopener noreferrer">Join with Google Meet</a>` : '<p class="bk-note">Your Google Meet link is in the calendar invitation emailed to you.</p>') : '<p class="bk-note"><b>Google Meet link:</b> created automatically in live mode (not generated in this preview).</p>';
    body.innerHTML = kind === 'cancelled' ? `<div class="bk-ok"><p>Your booking for ${esc(x.date)} at ${esc(x.time)} has been cancelled.</p></div><div class="bk-f"><button class="bk-btn" type="button" data-act="again">Book another time</button></div>`
      : `<div class="bk-ok"><span class="bk-tick" aria-hidden="true">✓</span><dl class="bk-sum">${row('Date', esc(x.date))}${row('Time', `${esc(x.time)} – ${esc(x.endTime)} ${esc(x.zone)}`)}${row('Reference', esc(b.ref))}</dl>${meet}<p class="bk-note">${LIVE ? 'We have emailed the details to you.' : 'No email was sent (preview).'} Keep this private link to reschedule or cancel:</p><input class="bk-link" readonly value="${esc(manageUrl())}" aria-label="Private manage link" onfocus="this.select()"></div>
      <div class="bk-f"><button class="bk-btn ghost" type="button" data-act="resched">Reschedule</button><button class="bk-btn danger" type="button" data-act="cancel">Cancel booking</button></div>`;
  }
  function manage(b) { st.booking = b; st.step = 'manage'; head('Manage your booking'); const x = fmt(b);
    body.innerHTML = b.status === 'cancelled' ? `<div class="bk-ok"><p>This booking has been cancelled.</p></div><div class="bk-f"><button class="bk-btn" type="button" data-act="again">Book another time</button></div>` : `<dl class="bk-sum">${row('Date', esc(x.date))}${row('Time', `${esc(x.time)} – ${esc(x.endTime)} ${esc(x.zone)}`)}${row('Reference', esc(b.ref))}${b.meetUrl ? row('Google Meet', `<a href="${esc(b.meetUrl)}" target="_blank" rel="noopener noreferrer">Open link</a>`) : ''}</dl><div class="bk-f"><button class="bk-btn ghost" type="button" data-act="resched">Reschedule</button><button class="bk-btn danger" type="button" data-act="cancel">Cancel booking</button></div>`; }
  function choose() {
    head('Book a call');
    $('.bk-steps', dlg).innerHTML = '';
    body.innerHTML = `<p class="bk-note">How would you prefer to connect with us?</p>
      <div class="bk-f">
        <button type="button" class="bk-btn" data-act="online">Arrange an online meeting</button>
        <button type="button" class="bk-btn ghost" data-act="callback">Request a phone callback</button>
      </div>`;
  }
  function callbackForm() {
    head('Request a phone callback');
    $('.bk-steps', dlg).innerHTML = '';
    body.innerHTML = `${st.err ? `<p class="bk-err" role="alert">${esc(st.err)}</p>` : ''}
      <form id="bk-callback-form" novalidate>
        <div class="bk-field"><label for="bk-c-name">Full name</label><input id="bk-c-name" required maxlength="120" autocomplete="name" value="${esc(st.form.name || '')}"></div>
        <div class="bk-field"><label for="bk-c-phone">Phone number</label><input id="bk-c-phone" type="tel" required maxlength="25" autocomplete="tel" value="${esc(st.form.phone || '')}"></div>
        <div class="bk-field"><label for="bk-c-email">Email address <span class="bk-opt">(optional)</span></label><input id="bk-c-email" type="email" autocomplete="email" value="${esc(st.form.email || '')}"></div>
        <div class="bk-field"><label for="bk-c-time">Preferred callback time <span class="bk-opt">(optional)</span></label><input id="bk-c-time" maxlength="100" placeholder="e.g. Weekdays after 4 PM" value="${esc(st.form.preferredTime || '')}"></div>
        <div class="bk-field"><label for="bk-c-message">What would you like to discuss? <span class="bk-opt">(optional)</span></label><textarea id="bk-c-message" rows="3" maxlength="1000">${esc(st.form.message || '')}</textarea></div>
        <div class="bk-hp" aria-hidden="true"><label>Website<input tabindex="-1" autocomplete="off" id="bk-c-website"></label></div>
        <div class="bk-f"><button type="button" class="bk-btn ghost" data-act="backchoice">Back</button><button class="bk-btn" type="submit">Request callback</button></div>
      </form>`;
    $('#bk-c-name', dlg).focus();
  }
  function callbackDone() {
    head('Callback requested');
    body.innerHTML = `<div class="bk-ok"><span class="bk-tick" aria-hidden="true">✓</span><p>${LIVE ? 'Thank you. Your callback request has been received. We will contact you using the phone number you provided.' : 'Preview mode: no callback request was sent to the backend.'}</p></div><div class="bk-f"><button type="button" class="bk-btn" data-act="close">Close</button></div>`;
  }
  function paint() { ({ choice: choose, callback: callbackForm, callbackDone, pick, details, review, done, manage: () => manage(st.booking) }[st.step] || pick)(); }
  // ---------- interactions
  async function open(opts = {}) { build(); Object.assign(st, { step: 'choice', date: null, slot: null, slots: [], form: st.form || {}, err: '', resched: null, loading: false }, opts); st.step = 'choice'; if (!dlg.open) dlg.showModal(); paint(); }
  document.addEventListener('click', (e) => { const t = e.target.closest('[data-book-call]'); if (t) { e.preventDefault(); open(); } });
  document.addEventListener('click', async (e) => {
    if (!dlg || !dlg.contains(e.target)) return; const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.date) return pickDate(t.dataset.date); if (t.dataset.m) return loadMonth(nextMonth(st.month, +t.dataset.m));
    if (t.dataset.start) { st.slot = st.slots.find((s) => s.start === t.dataset.start); st.err = ''; return paint(); }
    const a = t.dataset.act; if (!a) return; st.err = '';
    if (a === 'online') { st.step = 'pick'; return loadMonth(monthOf(today())); }
    if (a === 'callback') { st.step = 'callback'; return paint(); }
    if (a === 'backchoice') { st.step = 'choice'; return paint(); }
    if (a === 'close') { dlg.close(); return; }
    if (a === 'next') { st.step = st.resched ? 'review' : 'details'; return paint(); } if (a === 'back') { st.step = 'pick'; return paint(); } if (a === 'details') { st.step = 'details'; return paint(); } if (a === 'pick') { st.step = 'pick'; return paint(); }
    if (a === 'again') { st.resched = null; st.step = 'pick'; return open({ form: st.form }); }
    if (a === 'resched') { st.resched = { ref: st.booking.ref }; st.step = 'pick'; st.date = null; st.slot = null; st.slots = []; return loadMonth(monthOf(today())); }
    if (a === 'cancel') { if (!confirm2()) return; try { await A.cancel(st.booking.ref, st.token); st.booking.status = 'cancelled'; st.step = 'done'; done('cancelled'); } catch (er) { st.err = errText(er); $('#bk-body', dlg).insertAdjacentHTML('afterbegin', `<p class="bk-err" role="alert">${esc(st.err)}</p>`); } return; }
    if (a === 'confirm') { st.loading = true; review();
      try { if (st.resched) { const b = await A.reschedule(st.booking.ref, st.token, st.slot.start); st.booking = b; st.resched = null; st.loading = false; st.step = 'done'; done('rescheduled'); }
        else { const r = await A.book({ ...st.form, start: st.slot.start }); st.booking = r.booking; st.token = r.manageToken; st.loading = false; st.step = 'done'; done(); } live('Booking confirmed'); }
      catch (er) { st.loading = false; st.err = errText(er); if (er.code === 'slot_unavailable') { st.step = 'pick'; await loadMonth(st.month); if (st.date) await pickDate(st.date); st.slot = null; paint(); } else review(); } }
  });
  // inline confirm without alert() (blocked in some sandboxes): second click within 4s confirms
  let armed = 0; const confirm2 = () => { const now = Date.now(); if (now - armed < 4000) { armed = 0; return true; } armed = now; const b = $('[data-act=cancel]', dlg); if (b) { b.textContent = 'Click again to confirm'; setTimeout(() => { if (b.isConnected) b.textContent = 'Cancel booking'; }, 4000); } return false; };
  document.addEventListener('submit', async (e) => {
    if (e.target.id !== 'bk-callback-form') return;
    e.preventDefault();
    const name = $('#bk-c-name', dlg).value.trim();
    const phone = $('#bk-c-phone', dlg).value.trim();
    const email = $('#bk-c-email', dlg).value.trim();
    const preferredTime = $('#bk-c-time', dlg).value.trim();
    const message = $('#bk-c-message', dlg).value.trim();
    const website = $('#bk-c-website', dlg).value;
    st.form = { ...st.form, name, phone, email, preferredTime, message };
    if (name.length < 2) { st.err = 'Please enter your name.'; return paint(); }
    if (phone.replace(/\D/g, '').length < 7) { st.err = 'Please enter a valid phone number.'; return paint(); }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { st.err = 'Please enter a valid email address.'; return paint(); }
    const button = $('button[type="submit"]', e.target);
    button.disabled = true; button.textContent = 'Sending...';
    try {
      await sendCallback({
        name, phone, email,
        preferredTime,
        message,
        website
      });
      st.step = 'callbackDone'; st.err = ''; callbackDone();
    } catch (error) {
      st.err = errText(error);
      callbackForm();
    }
  });

  document.addEventListener('submit', (e) => { if (e.target.id !== 'bk-form') return; e.preventDefault(); const v = B.validateBookingInput({ name: $('#bkf-name', dlg).value, email: $('#bkf-email', dlg).value, company: $('#bkf-company', dlg).value, notes: $('#bkf-notes', dlg).value, start: st.slot.start }), f = e.target;
    $$('.bk-fe', f).forEach((p) => (p.textContent = '')); $$('.bk-field', f).forEach((d) => d.classList.remove('bad'));
    if (!v.ok) { let first; for (const k of ['name', 'email', 'company', 'notes']) if (v.errors[k]) { const d = $(`[data-k=${k}]`, f); d.classList.add('bad'); $('.bk-fe', d).textContent = v.errors[k]; first = first || $('input,textarea', d); } if (first) { first.focus(); return; } }
    st.form = { name: v.value.name, email: v.value.email, company: v.value.company, notes: v.value.notes, website: $('#bkf-website', dlg).value }; st.step = 'review'; paint(); });
  // manage links
  async function fromHash() { const m = /^#manage=([A-Za-z0-9]+)\.([a-f0-9]+)$/.exec(location.hash); if (!m) return; build(); st.token = m[2]; st.step = 'manage'; if (!dlg.open) dlg.showModal(); body.innerHTML = '<p class="bk-note">Loading your booking…</p>'; head('Manage your booking'); try { manage(await A.get(m[1], m[2])); } catch (e) { body.innerHTML = `<p class="bk-err" role="alert">${esc(errText(e))}</p>`; } }
  addEventListener('hashchange', fromHash); fromHash();
  window.MBUBookingUI = { open };
})();
