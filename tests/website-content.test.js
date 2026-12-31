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
test('published testimonials render in order with escaping, optional rating, and no fabricated details', () => {
  const output = applyContent(html, { testimonials: [
    { name: 'A & B', designation: 'Founder', company: 'Studio <One>', text: 'Helpful, thoughtful service.', rating: 5, photo: 'https://images.example.com/profile.jpg', order: 2 },
    { name: 'Second Client', company: '', text: 'The result met our needs.', rating: null, photo: '', order: 1 },
    { name: 'Unpublished Client', text: 'This unpublished feedback must stay private.', visible: false },
    { name: '<script>alert(1)</script>', text: 'Short.' },
    { name: 'Bad image', text: 'This image should not render.', photo: 'javascript:alert(1)' },
  ] });
  assert.ok(output.includes('const TESTIMONIALS=[{"name":"Second Client"'));
  assert.ok(output.includes(String.raw`"name":"A \u0026 B"`));
  assert.ok(output.includes(String.raw`"company":"Studio \u003cOne\u003e"`));
  assert.ok(output.includes('"designation":"Founder"'));
  assert.ok(html.includes('[t.designation,t.company].filter(Boolean).map(esc)'));
  assert.ok(output.includes('aria-label="Rating ${t.rating} out of 5"'));
  assert.ok(output.includes('https://images.example.com/profile.jpg'));
  assert.ok(!output.includes('Unpublished Client'));
  assert.ok(!output.includes('javascript:alert(1)'));
  assert.ok(!output.includes('<script>alert(1)</script>'));
  assert.ok(!output.includes('undefined Â· undefined'));
});
test('live project demos, the existing services, and requested service updates are represented', () => {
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
    'Restaurant & Hotel Management Systems',
    'Business Process Automation',
    'Blog Management & Publishing',
    'Website Content Writing'
  ]) assert.ok(html.includes(service), `missing service: ${service}`);
});
test('live project cards reference captured website screenshots', () => {
  assert.ok(html.includes('class="browser-frame"'));
  for (const image of ['real-estate.webp', 'gym.webp', 'ecommerce.webp', 'carepoint.webp', 'edunest.webp', 'dinecraft.webp']) {
    assert.ok(html.includes(`'${image}'`), `missing project data entry: ${image}`);
    const file = new URL(`../apps/website/assets/projects/${image}`, import.meta.url);
    assert.ok(fs.existsSync(file) && fs.statSync(file).size > 0, `missing preview asset: ${image}`);
  }
  assert.ok(html.includes('src="assets/projects/${p[11].replace'), 'missing optimized project screenshot template');
  assert.ok(html.includes('srcset="assets/projects/'), 'missing responsive project screenshot srcset');
});
test('the opening logo draw geometry and timing remain unchanged', () => {
  assert.ok(html.includes('#ld path{stroke-dasharray:100;stroke-dashoffset:100;animation:dr 1.3s .1s cubic-bezier(.6,0,.2,1) forwards}'));
  assert.ok(html.includes('<svg width="120" height="98" viewBox="4 0 88 72">'));
  assert.ok(html.includes('d="M8 80V-4L29 38 50-4V80"'));
  assert.ok(html.includes('d="M50 4H64a15 15 0 010 30H50M50 34H68a17 17 0 010 34H50"'));
});
test('glass styling preserves the original circular badge animation and positioning', () => {
  assert.ok(html.includes('.bd{right:-1%;top:0;width:120px;height:120px;color:var(--but);animation:spin 18s linear infinite}'));
  assert.ok(html.includes('@keyframes spin{to{rotate:360deg}}'));
  assert.ok(html.includes('.hb{position:absolute;left:clamp(1.2rem,4vw,3.5rem);bottom:2.2rem;top:auto;right:auto;margin:0;width:104px;height:104px;z-index:3}'));
  assert.ok(html.includes('@media(max-width:900px){.hero{padding-bottom:8rem}.hb{width:84px;height:84px;bottom:1.6rem;left:1.1rem}}'));
});

