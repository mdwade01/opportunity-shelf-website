// Checks public/data/opportunities.json before the daily workflow commits it (.github/workflows/refresh-opportunities.yml).
// Exits with an error, so nothing is committed, when the file is broken. Run with: npm run validate
import { readFileSync } from 'node:fs';
import { validateOutput } from './lib/listings.mjs';

const file = new URL('../public/data/opportunities.json', import.meta.url);
let out;
try { out = JSON.parse(readFileSync(file, 'utf8')); } catch (err) { console.error(`opportunities.json isn't valid JSON: ${err.message}`); process.exit(1); }
const problems = validateOutput(out);
if (problems.length) {
  console.error(`opportunities.json has ${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`opportunities.json is fine: ${out.listings.length} listings for ${out.today}.`);
