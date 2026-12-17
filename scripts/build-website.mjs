// Usage: node scripts/build-website.mjs [content.json]
// Writes apps/website/dist/index.html. Never modifies apps/website/index.html. Deployment is a separate, manual step.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { applyContent } from '../shared/apply-content.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'apps/website/index.html'), out = path.join(root, 'apps/website/dist');
let content = {}; if (process.argv[2]) content = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), applyContent(fs.readFileSync(src, 'utf8'), content));
console.log('Website built to', out, process.argv[2] ? '(content applied)' : '(no content file: unchanged copy)');
