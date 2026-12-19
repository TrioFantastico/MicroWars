// pre-push hook: main dalına doğrudan push'u reddeder.
// Git, stdin'e "<yerel ref> <yerel sha> <uzak ref> <uzak sha>" satırları yazar.
import { readFileSync } from 'node:fs';

const input = readFileSync(0, 'utf8');
const pushesMain = input
  .split('\n')
  .some((line) => line.trim().split(/\s+/)[2] === 'refs/heads/main');

if (pushesMain) {
  console.error("\nmain'e doğrudan push yasak. Bir branch aç ve PR aç: gh pr create\n");
  process.exit(1);
}
