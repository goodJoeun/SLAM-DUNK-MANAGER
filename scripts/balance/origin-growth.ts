// 원작 선수가 원작 시점 앞뒤로 알맞게 자라는지 잰다 (원작 선수가 있는 현, 전원 AI 운영).
//   node scripts/balance/origin-growth.ts [시드 수=8] [현 이름...]
// [1] 원작 시점 전: 원작 시점 전의 원작 선수는 덜 자란 상태로 시작해(dataset.ts의 fixedPlayer) 경기·훈련으로 자란다.
//     원작 시점(SEASON.originYear)에 부임했을 때의 종합 능력치(원작 그대로)와, 원작 시점까지 자란 값을 비교한다.
//     원작 2학년은 원작 시점 1년 전에 입학하므로 1년차 종합 능력치가 없다.
// [2] 원작 시점 뒤: 원작 1·2학년은 원작 시점 뒤에도 재학한다. 우리 현 학교에서는 경기·훈련으로 자라고,
//     전국 대회의 다른 현 대표는 대회마다 새로 만들면서 원작 시점에서 지난 햇수만큼 자란 것으로 계산한다(fixedPlayer).
//     같은 선수가 어느 쪽에 있든 비슷해야 한다: 경기·훈련으로 자란 값과 계산한 값을 비교한다.
import { createCareer, playDay, playablePrefectures, SEASON } from '../../src/game/career/season.ts';
import { DATASETS } from '../../src/game/team/dataset.ts';
import { overall } from '../../src/game/match/engine.ts';
import type { Career, PlayerSpec } from '../../src/game/types.ts';

const SEEDS = Number(process.argv[2] ?? 8);
const data = DATASETS.original;
const specs = [...data.schools, ...data.nationals];
const spec = (name: string): PlayerSpec | undefined => specs.flatMap((s) => s.players).find((p) => p.name.kr === name);
// 원작 선수가 있는 현만 (다른 현은 잴 선수가 없다)
const prefectures = process.argv.length > 3 ? process.argv.slice(3) : playablePrefectures('original').filter((pref) => {
  const c = createCareer({ seed: 1, dataset: 'original', prefecture: pref });
  return c.regionIds.some((id) => c.teams[id].players.some((p) => p.fixed) || c.teams[id].incoming?.length);
});
const O = SEASON.originYear;
const AFTER = SEASON.campaignYears - O; // 원작 시점 뒤로 이어지는 햇수

// 학교/선수 -> 원작 선수의 종합 능력치
const named = (c: Career) => new Map<string, number>(c.regionIds.flatMap((id) => c.teams[id].players.filter((p) => p.fixed).map((p) => [`${c.teams[id].name}/${p.name}`, overall(p)] as const)));

interface Row { team: string; name: string; grade: number; pot: number; level: number; canon: number; start: number[]; at: number[][]; calc: number[][] }
const rows = new Map<string, Row>();
for (const pref of prefectures) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const canon = named(createCareer({ seed, dataset: 'original', prefecture: pref, originYear: 1 }));
    // 원작 시점에서 k년 지난 값을 계산으로 만든다: 원작 시점이 1-k년차인 캠페인의 1년차 (다른 현 대표를 만드는 것과 같은 계산)
    const calc = Array.from({ length: AFTER }, (_, k) => named(createCareer({ seed, dataset: 'original', prefecture: pref, originYear: -k })));
    // 내 학교는 원작 선수가 없는 마지막 가상 학교로 둔다 (내 학교는 코치진 효과를 받아 더 빨리 큰다)
    const s = createCareer({ seed, dataset: 'original', prefecture: pref, userTeamIndex: SEASON.regionSize - 1 });
    const start = named(s);
    const snaps: Map<string, number>[] = []; // 원작 시점, +1년, +2년 ... 의 학년 첫날
    for (let year = O; year <= SEASON.campaignYears; year++) {
      while (s.year < year && !s.finished) playDay(s, { events: false });
      snaps.push(named(s));
    }
    for (const [key, ovr] of canon) {
      const [team, name] = key.split('/');
      const sp = spec(name);
      if (!sp) continue;
      const row = rows.get(key) ?? { team, name, grade: sp.year, pot: sp.potential, level: sp.level, canon: ovr, start: [], at: [], calc: [] };
      if (start.has(key)) row.start.push(start.get(key)!);
      snaps.forEach((snap, k) => { if (snap.has(key)) (row.at[k] ??= []).push(snap.get(key)!); });
      calc.forEach((c, k) => { if (c.has(key)) (row.calc[k + 1] ??= []).push(c.get(key)!); });
      rows.set(key, row);
    }
  }
}

const mean = (xs?: number[]) => (xs?.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const sign = (x: number) => (x >= 0 ? '+' : '') + x.toFixed(1);
const list = [...rows.values()].sort((a, b) => b.grade - a.grade || b.canon - a.canon);
const summary = (label: string, xs: number[]) => console.log(`${label} ${xs.length}명: 평균 차이 ${mean(xs).toFixed(1)} · 평균 절대 차이 ${mean(xs.map(Math.abs)).toFixed(1)} · 범위 ${Math.min(...xs).toFixed(1)}~${Math.max(...xs).toFixed(1)}`);

console.log(`[1] 원작 시점(${O}년차) 도달 · ${prefectures.join(', ')} · 시드 ${SEEDS}개 · 전원 AI 운영`);
console.log('  원작 학년  학교 / 선수            잠재력  원작 수준  원작 종합  1년차 종합  원작 시점 종합  차이');
for (const r of list.filter((x) => x.grade >= 2)) {
  const reached = mean(r.at[0]);
  console.log(`  ${r.grade}학년  ${`${r.team} ${r.name}`.padEnd(16)}  ${String(r.pot).padStart(4)}  ${String(r.level).padStart(6)}  ${String(r.canon).padStart(7)}  ${mean(r.start).toFixed(0).padStart(8)}  ${reached.toFixed(1).padStart(11)}  ${sign(reached - r.canon)}`);
}
for (const grade of [3, 2]) summary(`원작 ${grade}학년`, list.filter((r) => r.grade === grade).map((r) => mean(r.at[0]) - r.canon));

console.log(`\n[2] 원작 시점 뒤: 경기·훈련으로 자란 값(우리 현) / 계산한 값(다른 현 대표) · 원작 1·2학년`);
console.log('  원작 학년  학교 / 선수            잠재력  원작 종합  ' + Array.from({ length: AFTER }, (_, k) => `+${k + 1}년: 자람 / 계산 (차이)`).join('   '));
for (const r of list.filter((x) => x.grade <= 2)) {
  const cols = Array.from({ length: AFTER }, (_, k) => {
    const grown = mean(r.at[k + 1]);
    const calc = mean(r.calc[k + 1]);
    return Number.isNaN(grown) ? ' '.repeat(22) : `${grown.toFixed(1).padStart(5)} / ${calc.toFixed(0).padStart(3)} (${sign(calc - grown).padStart(5)})`;
  });
  console.log(`  ${r.grade}학년  ${`${r.team} ${r.name}`.padEnd(16)}  ${String(r.pot).padStart(4)}  ${String(r.canon).padStart(7)}  ${cols.join('   ')}`);
}
for (let k = 1; k <= AFTER; k++) {
  const xs = list.filter((r) => r.at[k]?.length && r.calc[k]?.length).map((r) => mean(r.calc[k]) - mean(r.at[k]));
  if (xs.length) summary(`+${k}년 계산 - 자람`, xs);
}
// 원작 시점 뒤 한 해 동안 자란 양 (경기·훈련): 원작 시점 -> +1년
const growth = (grade: number) => list.filter((r) => r.grade === grade && r.at[1]?.length).map((r) => mean(r.at[1]) - mean(r.at[0]));
for (const grade of [2, 1]) if (growth(grade).length) console.log(`원작 ${grade}학년의 원작 시점 뒤 1년 성장: 평균 ${mean(growth(grade)).toFixed(1)} (범위 ${Math.min(...growth(grade)).toFixed(1)}~${Math.max(...growth(grade)).toFixed(1)})`);
if (process.env.JSON) console.log(JSON.stringify(list.map((r) => ({ ...r, start: mean(r.start), at: r.at.map(mean), calc: r.calc.map(mean) }))));
