// Generates the browser and Supabase Edge Function builds from the shared booking logic.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'shared/booking-core.js'), 'utf8');
const names = [...source.matchAll(/^export (?:const|function) (\w+)/gm)].map((match) => match[1]);
const header = '// GENERATED from shared/booking-core.js by scripts/build-booking-core.mjs. Do not edit.\n';
const browser = `${header}(function(){\n${source.replace(/^export /gm, '')}\nwindow.MBUBooking={${names.join(',')}};\n})();\n`;
const targets = {
  'apps/website/booking-core.browser.js': browser,
  'supabase/functions/_shared/booking-core.js': header + source,
};
let failed = false;

for (const [relativePath, expected] of Object.entries(targets)) {
  const file = path.join(root, relativePath);
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== expected) {
      console.error(`OUT OF DATE: ${relativePath}`);
      failed = true;
    }
    continue;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, expected);
  console.log(`wrote ${relativePath}`);
}

if (failed) process.exitCode = 1;
