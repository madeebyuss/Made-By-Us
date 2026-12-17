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
  return html;
}
