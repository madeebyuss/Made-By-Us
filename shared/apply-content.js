// Bakes published content into the static website HTML. Pure function: no content => HTML returned unchanged.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escA = (s) => esc(s).replace(/"/g, '&quot;');
const setMeta = (html, attr, name, val) => {
  const tag = `<meta ${attr}="${name}" content="${escA(val)}">`;
  const re = new RegExp(`<meta ${attr}="${name}"[^>]*>`);
  return re.test(html) ? html.replace(re, tag) : html.replace('</head>', tag + '\n</head>');
};
export function applyContent(html, content = {}) {
  const v = content.values || {}, show = content.show || {};
  html = html.replace(/<(\w+)([^>]*?)\sdata-cms="([\w.]+)"([^>]*)>([\s\S]*?)<\/\1>/g, (m, tag, a1, key, a2, inner) => {
    if (!(key in v) || String(v[key]).trim() === '') return m;
    const pre = (a1 + a2).match(/data-prefix="([^"]*)"/);
    return `<${tag}${a1} data-cms="${key}"${a2}>${esc((pre ? pre[1] : '') + String(v[key]).trim())}</${tag}>`;
  });
  for (const id of ['work', 'services', 'studio', 'trust', 'process', 'testimonials']) {
    if (show[id] !== false) continue;
    html = html.replace(new RegExp(`<section([^>]*?)\\sid="${id}"([^>]*)>`), (m, a, b) => `<section${a} id="${id}"${b} hidden style="display:none">`);
    html = html.replace(new RegExp(`<a[^>]*href="#${id}"[^>]*>[\\s\\S]*?</a>`, 'g'), '');
  }
  const t = (v['seo.title'] || '').trim(); if (t) html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(t)}</title>`);
  if ((v['seo.description'] || '').trim()) html = setMeta(html, 'name', 'description', v['seo.description'].trim());
  if ((v['og.title'] || '').trim()) html = setMeta(html, 'property', 'og:title', v['og.title'].trim());
  if ((v['og.description'] || '').trim()) html = setMeta(html, 'property', 'og:description', v['og.description'].trim());
  if (/^https:\/\//.test((v['og.image'] || '').trim())) html = setMeta(html, 'property', 'og:image', v['og.image'].trim());
  if (/^https:\/\//.test((v['contact.endpoint'] || '').trim())) {
    html = html.replace(/data-contact-endpoint="[^"]*"/, `data-contact-endpoint="${escA(v['contact.endpoint'].trim())}"`);
  }
  for (const slot of Array.isArray(content.mediaSlots) ? content.mediaSlots : []) {
    const url = String(slot.url || '');
    if (!/^data:image\/(png|jpeg|webp|gif);base64,/i.test(url) && !/^https:\/\/[^"'\s]+$/i.test(url)) continue;
    const re = new RegExp(`<img([^>]*?)data-media-slot="${slot.id}"([^>]*)>`);
    html = html.replace(re, (m, a, b) => `<img${a} data-media-slot="${slot.id}"${b.replace(/\s*alt="[^"]*"/, '')} src="${escA(url)}" alt="${escA(slot.alt || '')}">`);
  }
  if (Array.isArray(content.testimonials)) {
    const testimonials = content.testimonials.map((item) => {
      if (!item || typeof item !== 'object') return null;
      if (item.visible === false) return null;
      const name = String(item.name || '').trim(), text = String(item.text || '').trim();
      const company = String(item.company || '').trim();
      const designation = String(item.designation || '').trim();
      const photo = String(item.photo || '').trim();
      const rating = item.rating == null ? null : Number(item.rating);
      if (name.length < 2 || name.length > 120 || text.length < 10 || text.length > 2000 || company.length > 160 || designation.length > 160) return null;
      if (photo && (!/^https:\/\/[^"'<>\s]+$/i.test(photo) || photo.length > 2048)) return null;
      if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) return null;
      return { name, company, designation, text, photo, rating, order: Number(item.order) || 0 };
    }).filter(Boolean).sort((a, b) => a.order - b.order);
    const embedded = JSON.stringify(testimonials).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
    html = html.replace('const TESTIMONIALS=[];', `const TESTIMONIALS=${embedded};`);
  }
  return html;
}
