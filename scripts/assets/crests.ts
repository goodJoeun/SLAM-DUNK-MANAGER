// 학교 문장(SVG)을 코드에 싣기:  npm run crests
// public/crests/ 의 SVG를 읽어 src/game/data/crest-svgs.json 에 { 학교 이름(파일 이름): SVG 문자열 } 로 적는다.
// 게임은 이 목록의 문장을 그림 파일로 요청하지 않고 코드에 실린 것을 쓴다: 문장은 하나가 0.5KB쯤인데 73개라,
// 파일로 두면 대진표나 학교 목록을 열 때마다 요청이 수십 번 나간다 (Vercel 무료 요금제는 요청 횟수에 한도가 있다).
// 문장을 고치거나 더하면 이 스크립트를 다시 돌린다. webp 문장(공식 마크)은 그대로 파일로 둔다.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(import.meta.url), '..', '..', '..');
const dir = join(root, 'public', 'crests');
const out = join(root, 'src', 'game', 'data', 'crest-svgs.json');
const svgs: Record<string, string> = {};
let bytes = 0;
for (const f of readdirSync(dir).filter((x) => x.endsWith('.svg')).sort()) {
  const svg = readFileSync(join(dir, f), 'utf8').replace(/\r?\n\s*/g, '').trim();
  svgs[basename(f, '.svg')] = svg;
  bytes += svg.length;
}
writeFileSync(out, `${JSON.stringify(svgs, null, 1)}\n`);
console.log(`문장 ${Object.keys(svgs).length}개 · ${(bytes / 1024).toFixed(1)}KB -> src/game/data/crest-svgs.json`);
