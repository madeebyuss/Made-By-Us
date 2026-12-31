// Usage: node scripts/build-website.mjs [content.json]
// Uses the committed website content snapshot by default and never modifies the source HTML.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { applyContent } from '../shared/apply-content.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'apps/website/index.html'), out = path.join(root, 'apps/website/dist');
const contentFile = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'apps/website/content.json');
let content = {}; if (fs.existsSync(contentFile)) content = JSON.parse(fs.readFileSync(contentFile, 'utf8'));
else if (process.argv[2]) throw new Error(`Content file not found: ${contentFile}`);
fs.mkdirSync(out, { recursive: true });
const robotsFile = path.join(root, 'apps/website/robots.txt');
if (fs.existsSync(robotsFile)) {
  fs.copyFileSync(robotsFile, path.join(out, 'robots.txt'));
}
fs.writeFileSync(path.join(out, 'index.html'), applyContent(fs.readFileSync(src, 'utf8'), content));
for (const asset of ['booking.css', 'booking.js', 'booking-config.js', 'booking-core.browser.js']) {
  fs.copyFileSync(path.join(root, 'apps/website', asset), path.join(out, asset));
}
const projectImages = ['real-estate.webp', 'gym.webp', 'ecommerce.webp', 'carepoint.webp', 'edunest.webp', 'dinecraft.webp'];
const projectImageOut = path.join(out, 'assets', 'projects');
fs.mkdirSync(projectImageOut, { recursive: true });
for (const image of projectImages) {
  fs.copyFileSync(path.join(root, 'apps/website', 'assets', 'projects', image), path.join(projectImageOut, image));
  const optimizedImage = image.replace('.webp', '-400.webp');
  fs.copyFileSync(path.join(root, 'apps/website', 'assets', 'projects', optimizedImage), path.join(projectImageOut, optimizedImage));
}
const studioVisual = path.join(root, 'apps/website', 'assets', 'studio-visual.webp');
if (fs.existsSync(studioVisual)) {
  fs.copyFileSync(studioVisual, path.join(out, 'assets', 'studio-visual.webp'));
}
const optimizedStudioVisual = path.join(root, 'apps/website', 'assets', 'studio-visual-600.webp');
if (fs.existsSync(optimizedStudioVisual)) {
  fs.copyFileSync(optimizedStudioVisual, path.join(out, 'assets', 'studio-visual-600.webp'));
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
console.log('Website built to', out, fs.existsSync(contentFile) ? '(content applied)' : '(no content file: unchanged copy)');

