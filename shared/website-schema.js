// Editable website content. Keys match data-cms="..." markers in apps/website/index.html.
// g = group, d = current website text (shown as placeholder; empty value means "keep the website's text").
export const SECTION_IDS = [['work', 'Work'], ['services', 'Services'], ['studio', 'Studio'], ['trust', 'Trust'], ['process', 'Process'], ['testimonials', 'Testimonials']];
export const SCHEMA = [
  { k: 'hero.title', l: 'Hero heading', t: 'text', g: 'hero', d: 'Websites with a point of view, made by a studio that cares.' },
  { k: 'hero.lead', l: 'Hero description', t: 'textarea', g: 'hero', d: 'Made By Us helps businesses build meaningful digital experiences through website development, business systems, automation and creative digital solutions.' },
  { k: 'hero.cta1', l: 'Primary button text', t: 'text', g: 'hero', d: 'See Our Work' },
  { k: 'hero.cta2', l: 'Secondary button text', t: 'text', g: 'hero', d: 'Start a Project' },
  { k: 'work.title', l: 'Work: heading', t: 'text', g: 'sections', d: 'Six live projects, each with its own character.' },
  { k: 'work.note', l: 'Work: note', t: 'textarea', g: 'sections', d: 'Explore our live demo websites.' },
  { k: 'services.title', l: 'Services: heading', t: 'text', g: 'sections', d: 'Fourteen ways we can help build your idea.' },
  { k: 'services.note', l: 'Services: note', t: 'textarea', g: 'sections', d: 'From a single landing page to the software that runs your business.' },
  { k: 'studio.title', l: 'Studio: heading', t: 'text', g: 'sections', d: 'Thoughtful digital solutions, designed around your business.' },
  { k: 'studio.text', l: 'Studio: description', t: 'textarea', g: 'sections', d: 'Made By Us helps businesses build meaningful digital experiences through website development, business systems, automation and creative digital solutions. We focus on understanding business needs and delivering practical, reliable technology.' },
  { k: 'trust.title', l: 'Trust: heading', t: 'text', g: 'sections', d: 'Good work starts with trust.' },
  { k: 'trust.text', l: 'Trust: description', t: 'textarea', g: 'sections', d: 'We believe great digital products come from clear communication, thoughtful planning and working closely with the people behind the business.' },
  { k: 'process.title', l: 'Process: heading', t: 'text', g: 'sections', d: 'How we work with you, step by step.' },
  { k: 'testimonials.title', l: 'Testimonials: heading', t: 'text', g: 'sections', d: 'Good relationships. Honest feedback.' },
  { k: 'testimonials.text', l: 'Testimonials: description', t: 'textarea', g: 'sections', d: 'We value the trust our clients place in us and the relationships we build along the way.' },
  { k: 'contact.title', l: 'Contact: heading', t: 'text', g: 'sections', d: 'Have an idea? Let’s make it happen.' },
  { k: 'contact.text', l: 'Contact: description', t: 'textarea', g: 'sections', d: 'Tell us what you’re planning. We’ll listen, understand your requirements and explore how we can build it together.' },
  { k: 'contact.email', l: 'Contact email (footer)', t: 'text', g: 'settings', d: 'to be added' },
  { k: 'contact.phone', l: 'Contact phone (footer)', t: 'text', g: 'settings', d: 'to be added' },
  { k: 'social.links', l: 'Social media (footer text)', t: 'text', g: 'settings', d: 'to be added' },
  { k: 'contact.endpoint', l: 'Contact submission endpoint (HTTPS)', t: 'text', g: 'settings', d: '' },
  { k: 'footer.about', l: 'Footer description', t: 'textarea', g: 'footer', d: 'An independent web design and development studio. We turn business ideas into meaningful digital experiences.' },
  { k: 'seo.title', l: 'Meta title', t: 'text', g: 'seo', d: 'Made By Us — Web design and development studio' },
  { k: 'seo.description', l: 'Meta description', t: 'textarea', g: 'seo', d: 'Made By Us helps businesses build meaningful digital experiences through website development, business systems, automation and creative digital solutions.' },
  { k: 'og.title', l: 'Open Graph title', t: 'text', g: 'seo', d: 'Made By Us — Web design and development studio' },
  { k: 'og.description', l: 'Open Graph description', t: 'textarea', g: 'seo', d: 'Made By Us helps businesses build meaningful digital experiences through website development, business systems, automation and creative digital solutions.' },
  { k: 'og.image', l: 'Open Graph image URL (https://…)', t: 'text', g: 'seo', d: '' },
];
export function diffContent(draft = {}, pub = {}) {
  const out = [], dv = draft.values || {}, pv = pub.values || {}, ds = draft.show || {}, ps = pub.show || {};
  for (const f of SCHEMA) if ((dv[f.k] || '') !== (pv[f.k] || '')) out.push({ label: f.l, from: pv[f.k] || '(website default)', to: dv[f.k] || '(website default)' });
  for (const [id, l] of SECTION_IDS) if ((ds[id] !== false) !== (ps[id] !== false)) out.push({ label: 'Show section: ' + l, from: ps[id] !== false ? 'visible' : 'hidden', to: ds[id] !== false ? 'visible' : 'hidden' });
  return out;
}
