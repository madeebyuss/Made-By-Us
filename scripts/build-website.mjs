// Usage: node scripts/build-website.mjs [content.json]
// Writes apps/website/dist/index.html. Never modifies apps/website/index.html. Deployment is a separate, manual step.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { applyContent } from '../shared/apply-content.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'apps/website/index.html'), out = path.join(root, 'apps/website/dist');
let content = {}; if (process.argv[2]) content = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), applyContent(fs.readFileSync(src, 'utf8'), content));
for (const asset of ['booking.css', 'booking.js', 'booking-config.js', 'booking-core.browser.js']) {
  fs.copyFileSync(path.join(root, 'apps/website', asset), path.join(out, asset));
}
const projectImages = ['real-estate.jpg', 'gym.jpg', 'ecommerce.jpg', 'carepoint.jpg', 'edunest.jpg', 'dinecraft.jpg'];
const projectImageOut = path.join(out, 'assets', 'projects');
fs.mkdirSync(projectImageOut, { recursive: true });
for (const image of projectImages) {
  fs.copyFileSync(path.join(root, 'apps/website', 'assets', 'projects', image), path.join(projectImageOut, image));
}
const studioVisual = path.join(root, 'apps/website', 'assets', 'studio-visual.jpg');
if (fs.existsSync(studioVisual)) {
  fs.copyFileSync(studioVisual, path.join(out, 'assets', 'studio-visual.jpg'));
}
for (const page of ['privacy', 'terms']) {
  const pageDir = path.join(out, page);
  fs.mkdirSync(pageDir, { recursive: true });
  fs.copyFileSync(path.join(root, 'apps/website', page, 'index.html'), path.join(pageDir, 'index.html'));
}
const vercelConfig = path.join(root, 'apps/website', 'vercel.json');
if (fs.existsSync(vercelConfig)) {
  fs.copyFileSync(vercelConfig, path.join(out, 'vercel.json'));
}
console.log('Website built to', out, process.argv[2] ? '(content applied)' : '(no content file: unchanged copy)');
