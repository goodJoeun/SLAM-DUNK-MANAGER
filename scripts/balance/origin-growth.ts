// 원작 시점 전에 부임한 캠페인에서, 원작 선수가 원작 시점(SEASON.originYear)에 원작 능력에 닿는지 잰다.
//   node scripts/balance/origin-growth.ts [시드 수=8] [현 이름...]
// 원작 시점 전의 원작 선수는 덜 자란 상태로 시작해(dataset.ts의 fixedPlayer) 전원 AI 운영으로 자란다.
// 원작 시점에 부임했을 때의 종합 능력치(원작 그대로)와, 원작 시점까지 자란 종합 능력치를 선수마다 비교한다.
// 원작 2학년은 원작 시점 1년 전에 입학하므로 1년차 종합 능력치가 없다.
import { createCareer, playDay, playablePrefectures, SEASON } from '../../src/game/career/season.ts';
import { DATASETS } from '../../src/game/team/dataset.ts';
import { overall } from '../../src/game/match/engine.ts';
import type { PlayerSpec } from '../../src/game/types.ts';

const SEEDS = Number(process.argv[2] ?? 8);
const data = DATASETS.original;
const specs = [...data.schools, ...data.nationals];
const spec = (name: string): PlayerSpec | undefined => specs.flatMap((s) => s.players).find((p) => p.name.kr === name);
// 원작 선수가 있는 현만 (다른 현은 잴 선수가 없다)
const prefectures = process.argv.length > 3 ? process.argv.slice(3) : playablePrefectures('original').filter((pref) => {
  const c = createCareer({ seed: 1, dataset: 'original', prefecture: pref });
  return c.regionIds.some((id) => c.teams[id].players.some((p) => p.fixed) || c.teams[id].incoming?.length);
});

interface Row { team: string; name: string; grade: number; pot: number; level: number; canon: number; start: number[]; reached: number[] }
const rows = new Map<string, Row>();
for (const pref of prefectures) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const canon = createCareer({ seed, dataset: 'original', prefecture: pref, originYear: 1 });
    // 내 학교는 원작 선수가 없는 마지막 가상 학교로 둔다 (내 학교는 코치진 효과를 받아 더 빨리 큰다)
    const canonOvr = new Map<string, number>(canon.regionIds.flatMap((id) => canon.teams[id].players.filter((p) => p.fixed).map((p) => [`${canon.teams[id].name}/${p.name}`, overall(p)] as const)));
    const s = createCareer({ seed, dataset: 'original', prefecture: pref, userTeamIndex: SEASON.regionSize - 1 });
    const start = new Map<string, number>(s.regionIds.flatMap((id) => s.teams[id].players.filter((p) => p.fixed).map((p) => [`${s.teams[id].name}/${p.name}`, overall(p)] as const)));
    while (s.year < SEASON.originYear && !s.finished) playDay(s, { events: false });
    for (const id of s.regionIds) {
      for (const p of s.teams[id].players) {
        const key = `${s.teams[id].name}/${p.name}`;
        const sp = spec(p.name);
        if (!p.fixed || !sp || sp.year < 2 || !canonOvr.has(key)) continue; // 원작 1학년은 원작 시점에 입학하므로 잴 것이 없다
        const row = rows.get(key) ?? { team: s.teams[id].name, name: p.name, grade: sp.year, pot: sp.potential, level: sp.level, canon: canonOvr.get(key)!, start: [], reached: [] };
        if (start.has(key)) row.start.push(start.get(key)!);
        row.reached.push(overall(p));
        rows.set(key, row);
      }
    }
  }
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const list = [...rows.values()].sort((a, b) => b.grade - a.grade || b.canon - a.canon);
console.log(`[원작 시점(${SEASON.originYear}년차) 도달] ${prefectures.join(', ')} · 시드 ${SEEDS}개 · 전원 AI 운영`);
console.log('  원작 학년  학교 / 선수            잠재력  원작 수준  원작 종합  1년차 종합  원작 시점 종합  차이');
for (const r of list) {
  const reached = mean(r.reached);
  console.log(`  ${r.grade}학년  ${`${r.team} ${r.name}`.padEnd(16)}  ${String(r.pot).padStart(4)}  ${String(r.level).padStart(6)}  ${String(r.canon).padStart(7)}  ${mean(r.start).toFixed(0).padStart(8)}  ${reached.toFixed(1).padStart(11)}  ${(reached - r.canon >= 0 ? '+' : '') + (reached - r.canon).toFixed(1)}`);
}
for (const grade of [3, 2]) {
  const xs = list.filter((r) => r.grade === grade).map((r) => mean(r.reached) - r.canon);
  console.log(`원작 ${grade}학년 ${xs.length}명: 평균 차이 ${mean(xs).toFixed(1)} · 평균 절대 차이 ${mean(xs.map(Math.abs)).toFixed(1)} · 범위 ${Math.min(...xs).toFixed(1)}~${Math.max(...xs).toFixed(1)}`);
}
if (process.env.JSON) console.log(JSON.stringify(list.map((r) => ({ ...r, start: mean(r.start), reached: mean(r.reached) }))));
