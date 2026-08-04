import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const names = readFileSync('.notexposed.txt', 'utf8').split('\n').filter(Boolean);
const files = execSync('git ls-files src').toString().split('\n').filter(f => f.endsWith('.js'));
let content = '';
for (const f of files) content += readFileSync(f, 'utf8') + '\n';

const hits = [];
for (const n of names) {
  const esc = n.replace(/[$]/g, '\\$');
  const re = new RegExp('on(?:click|change|input|keydown)=\\\\?["\'][^"\']*?\\b' + esc + '\\s*\\(');
  if (re.test(content)) hits.push(n);
}
console.log(hits.join(', '));
console.log('count:', hits.length);
