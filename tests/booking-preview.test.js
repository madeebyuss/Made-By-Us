import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { webcrypto } from 'node:crypto';

const website = new URL('../apps/website/', import.meta.url);
const read = (file) => fs.readFileSync(new URL(file, website), 'utf8');

test('website booking preview completes locally without contacting the backend', async () => {
  const dom = new JSDOM('<button data-book-call>Book a call</button>', {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'https://website.test/',
  });
  const { window } = dom;
  const fixedNow = Date.parse('2026-03-02T04:00:00Z');
  const RealDate = window.Date;
  class FixedDate extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [fixedNow]));
    }
    static now() { return fixedNow; }
  }
  window.Date = FixedDate;
  Object.defineProperty(window, 'crypto', { value: webcrypto });
  window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  let fetchCalls = 0;
  window.fetch = () => { fetchCalls += 1; throw new Error('preview must not fetch'); };
  const errors = [];
  window.addEventListener('error', (event) => errors.push(event.message));
  window.eval(read('booking-config.js'));
  window.MBU_BOOKING.mode = 'mock';
  window.eval(read('booking-core.browser.js'));
  window.eval(read('booking.js'));

  const $ = (selector) => window.document.querySelector(selector);
  const tick = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));
  $('button[data-book-call]').click();
  await tick();
  $('[data-act="online"]').click();
  await tick();
  const day = $('.bk-day:not(:disabled)');
  assert.ok(day, 'the preview calendar should have an available date');
  day.click();
  await tick();
  const slot = $('.bk-time');
  assert.ok(slot, 'the selected date should have an available time');
  slot.click();
  $('[data-act="next"]').click();
  $('#bkf-name').value = 'Preview Customer';
  $('#bkf-email').value = 'preview@example.com';
  $('#bk-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  $('[data-act="confirm"]').click();
  await tick();

  assert.match($('.bk-mode').textContent, /Preview mode/);
  assert.match($('#bk-t').textContent, /Preview confirmation/);
  assert.match($('#bk-body').textContent, /not generated in this preview/);
  assert.equal(JSON.parse(window.localStorage.getItem('mbu_preview_bookings')).length, 1);
  assert.equal(fetchCalls, 0);
  assert.deepEqual(errors, []);
});
