import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { renderTokens } from './token-generator.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'design/tokens.json'), 'utf8'));
// Reuse the approved tool-page alias adapter; no new global color roles.
const css = renderTokens(data, 'glyphlens');
const target = path.join(root, 'web/design-tokens.css');
if (process.argv.includes('--check')) {
  if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') !== css) {
    throw new Error('Design snapshot is outdated. Run node design/generate.mjs.');
  }
} else fs.writeFileSync(target, css);
console.log('SleepIsle design ' + data.version + ' verified.');
