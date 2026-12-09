// 게임에 쓰는 글자만 담은 본문 글꼴 만들기:  npm run font
// Pretendard 가변 글꼴에서 src/ 에 적힌 글자(한글·기호)와 영문·숫자만 남겨 src/app/fonts/ 에 woff2 한 파일로 적는다.
// 원래 방식(dynamic-subset)은 화면에 나온 글자에 따라 조각을 30~40개(약 1MB) 받는다. Vercel 요금제는 요청 횟수와
// 전송량을 세므로, 게임 글자만 담은 파일 하나로 받게 한다. 빌드하면 파일 이름에 해시가 붙어 브라우저가 1년간 보관한다.
// 이 파일에 없는 글자가 화면에 나오면 globals.css 에서 뒤에 적은 원래 Pretendard 조각으로 나온다 (그 글자 몫만 받는다).
// 화면 문구를 많이 고치거나 더한 뒤 이 스크립트를 다시 돌린다.
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';

const root = join(fileURLToPath(import.meta.url), '..', '..', '..');
const source = join(root, 'node_modules', 'pretendard', 'dist', 'web', 'variable', 'woff2', 'PretendardVariable.woff2');
const outDir = join(root, 'src', 'app', 'fonts');
const FAMILY = 'Pretendard Game';

// 글자 모으기: 영문·숫자·문장부호 전부 + src/ 의 코드·데이터·스타일에 적힌 ASCII 밖 글자
const codes = new Set<number>([0xa0]);
for (let c = 0x20; c <= 0x7e; c++) codes.add(c);
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(tsx?|json|css)$/.test(name)) {
      for (const ch of readFileSync(path, 'utf8')) {
        const code = ch.codePointAt(0)!;
        if (code >= 0x80) codes.add(code);
      }
    }
  }
};
walk(join(root, 'src'));
const sorted = [...codes].sort((a, b) => a - b);

const font = await subsetFont(readFileSync(source), String.fromCodePoint(...sorted), { targetFormat: 'woff2' });
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'pretendard-game.woff2'), font);

// unicode-range: 이어지는 글자는 U+ac00-ac03 처럼 묶는다. 브라우저는 이 범위에 없는 글자만 다음 글꼴에서 찾는다
const ranges: string[] = [];
for (let i = 0; i < sorted.length; ) {
  let j = i;
  while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
  const hex = (n: number) => n.toString(16);
  ranges.push(i === j ? `U+${hex(sorted[i])}` : `U+${hex(sorted[i])}-${hex(sorted[j])}`);
  i = j + 1;
}
const css = `/* npm run font 이 만든 파일 (scripts/assets/font.ts). 직접 고치지 않는다.
   Pretendard (SIL Open Font License 1.1, https://github.com/orioncactus/pretendard) 에서 게임에 쓰는 글자 ${sorted.length}개만 남겼다. */
@font-face {
  font-family: '${FAMILY}';
  font-style: normal;
  font-display: swap;
  font-weight: 45 920;
  src: url(./pretendard-game.woff2) format('woff2-variations'), url(./pretendard-game.woff2) format('woff2');
  unicode-range: ${ranges.join(', ')};
}
`;
writeFileSync(join(outDir, 'pretendard-game.css'), css);
console.log(`글자 ${sorted.length}개 · ${(font.length / 1024).toFixed(1)}KB -> src/app/fonts/pretendard-game.woff2`);
