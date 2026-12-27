import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { applyContent } from '../shared/apply-content.js'; import { SCHEMA, diffContent } from '../shared/website-schema.js';
const html = fs.readFileSync(new URL('../apps/website/index.html', import.meta.url), 'utf8');
test('no content leaves the website HTML byte-identical', () => assert.equal(applyContent(html, {}), html));
test('every visible schema key has exactly one data-cms marker (and defaults match the page)', () => { for (const f of SCHEMA.filter((f) => !/^(seo|og|contact\.endpoint)/.test(f.k))) { assert.equal(html.split(`data-cms="${f.k}"`).length - 1, 1, f.k); if (f.d && f.d !== 'to be added') assert.ok(html.includes(f.d), 'default text missing: ' + f.k); } });
test('text is replaced and HTML-escaped', () => { const o = applyContent(html, { values: { 'hero.title': 'New <b>title</b> & more' } }); assert.ok(o.includes('New &lt;b&gt;title&lt;/b&gt; &amp; more')); assert.ok(!o.includes('Websites with a point of view')); });
test('prefix is kept for footer contact lines', () => assert.ok(applyContent(html, { values: { 'contact.email': 'hi@example.com' } }).includes('Email: hi@example.com')));
test('hiding a section removes it and its links', () => { const o = applyContent(html, { show: { trust: false } }); assert.match(o, /id="trust"[^>]*hidden/); assert.ok(!o.includes('href="#trust"')); assert.ok(o.includes('id="work"')); });
test('seo values update title and meta; non-https og:image is ignored', () => { const o = applyContent(html, { values: { 'seo.title': 'T', 'seo.description': 'D "q"', 'og.image': 'javascript:alert(1)' } }); assert.ok(o.includes('<title>T</title>')); assert.ok(o.includes('content="D &quot;q&quot;"')); assert.ok(!o.includes('og:image')); });
test('diff detects changes', () => assert.equal(diffContent({ values: { 'hero.title': 'x' }, show: { work: false } }, { values: {}, show: {} }).length, 2));
test('approved media slot URLs are applied and unsafe URLs are ignored', () => {
  const safe = applyContent(html, { mediaSlots: [{ id: 'hero', url: 'https://cdn.example.com/hero.jpg', alt: 'Studio work' }] });
  assert.ok(safe.includes('data-media-slot="hero" src="https://cdn.example.com/hero.jpg" alt="Studio work"'));
  const unsafe = applyContent(html, { mediaSlots: [{ id: 'hero', url: 'javascript:alert(1)' }] });
  assert.ok(!unsafe.includes('javascript:alert(1)'));
});
test('live project demos and the eleven remaining services are represented', () => {
  for (const url of [
    'https://real-estate-594bib.freebuff.site/',
    'https://gym-aock7s.freebuff.site/',
    'https://ecommerce-nk2ox8.freebuff.site/',
    'https://carepoint.freebuff.site/',
    'https://edunest.freebuff.site/',
    'https://dineCraft.freebuff.site/'
  ]) assert.ok(html.includes(url), `missing live demo: ${url}`);
  assert.match(html, /target="_blank"/);
  assert.ok(!html.includes('UI/UX Design'));
  assert.ok(!html.includes('UI Design'));
  for (const service of [
    'Website Design & Development',
    'E-commerce Website Development',
    'Custom Web Application Development',
    'ERP & Business Management Systems',
    'Brand Identity & Logo Design',
    'Website Redesign & Modernization',
    'Website Maintenance & Support',
    'SEO & Website Performance Optimization',
    'Landing Page Design',
    'School Management Systems',
    'Restaurant & Hotel Management Systems'
  ]) assert.ok(html.includes(service), `missing service: ${service}`);
});
