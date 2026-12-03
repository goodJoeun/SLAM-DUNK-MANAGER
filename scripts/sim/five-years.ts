// 사용법: node scripts/sim/five-years.ts [시드 수=6] [현 이름=가나가와현]
// 5년 임기 전체를 전원 AI 운영으로 돌려, 선수의 성장 곡선과 학교 전력·대회 결과가 그럴듯한지 본다.
//   [1] 학년별 한 해 성장 (잠재력 구간별, 원작 선수/생성 선수)
//   [2] 해마다 현 내 선수 분포: 3학년 평균, 상위 선수, 능력치 상한에 닿은 선수
//   [3] 원작 주요 선수의 해마다 종합 능력치
//   [4] 학교 전력의 흐름 (원작 학교는 따로, 가상 학교는 평균)
//   [5] 해마다 현 대표와 전국 우승 학교
//   [6] 선수단 구성: 인원, 1학년 주전, 경기 점수
import { createCareer, playDay, SEASON } from '../../src/game/career/season.ts';
import { RECRUIT_MODEL, SCHOOL, teamOverall } from '../../src/game/team/school.ts';
import { overall, simulateGame } from '../../src/game/match/engine.ts';
import { FAST_GROWTH } from '../../src/game/team/people.ts';
import type { Career } from '../../src/game/types.ts';

// 조정안 비교: TUNE='{"school":{...},"recruit":{...}}' 로 SCHOOL·RECRUIT_MODEL 값을 덮어쓴다
const TUNE = JSON.parse(process.env.TUNE ?? '{}') as { school?: object; recruit?: object; fast?: object };
Object.assign(SCHOOL, TUNE.school);
Object.assign(RECRUIT_MODEL, TUNE.recruit);
Object.assign(FAST_GROWTH['강백호'], TUNE.fast);
const SEEDS = Number(process.argv[2] ?? 6);
const prefecture = process.argv[3] ?? SEASON.prefecture;
const YEARS = SEASON.campaignYears;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const f1 = (x: number) => (Number.isNaN(x) ? '   -' : x.toFixed(1).padStart(4));
const push = <K>(m: Map<K, number[]>, k: K, v: number) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
const band = (pot: number) => (pot >= 80 ? '80+' : pot >= 60 ? '60~79' : pot >= 40 ? '40~59' : '~39');

interface Snap { ovr: number; grade: number; pot: number; fixed: boolean; name: string; team: string; max: number }
const snapshot = (c: Career) => new Map<string, Snap>(c.regionIds.flatMap((id) => c.teams[id].players.map((p) => [p.id, {
  ovr: overall(p), grade: p.year, pot: p.potential, fixed: Boolean(p.fixed), name: p.name, team: c.teams[id].name,
  max: Math.max(...Object.entries(p.ratings).filter(([k]) => k !== 'hgt').map(([, v]) => v)),
}] as const)));

const gain = new Map<string, number[]>(); // `${원작|생성}/${학년}/${잠재력 구간}` -> 한 해 성장
const yearly = Array.from({ length: YEARS + 1 }, () => ({ senior: [] as number[], top10: [] as number[], best: [] as number[], n85: [] as number[], n90: [] as number[], cap: [] as number[], size: [] as number[], fresh: [] as number[], score: [] as number[], margin: [] as number[], mean: [] as number[], top: [] as number[], bottom: [] as number[], g: [[], [], [], []] as number[][], gFixed: [[], [], [], []] as number[][] }));
const stars = new Map<string, number[][]>(); // `${학교} ${이름}` -> 해마다 학년 초 종합 (마지막 칸은 졸업 직전)
const teamOvr = new Map<string, number[][]>(); // 학교 -> 해마다 전력
const prefChamp = Array.from({ length: YEARS + 1 }, () => new Map<string, number>());
const natChamp = Array.from({ length: YEARS + 1 }, () => new Map<string, number>());
const canonTeams = new Set<string>();

for (let seed = 1; seed <= SEEDS; seed++) {
  const c = createCareer({ seed, dataset: 'original', prefecture, userTeamIndex: SEASON.regionSize - 1 });
  let start = snapshot(c); // 올해 학년 초
  let prev = start; // 어제
  const record = (year: number) => {
    const s = snapshot(c);
    const y = yearly[year];
    const all = [...s.values()].map((p) => p.ovr).sort((a, b) => b - a);
    y.senior.push(avg([...s.values()].filter((p) => p.grade === 3).map((p) => p.ovr)));
    for (const p of s.values()) (p.fixed ? y.gFixed : y.g)[p.grade].push(p.ovr);
    y.top10.push(avg(all.slice(0, 10))); y.best.push(all[0]);
    y.n85.push(all.filter((v) => v >= 85).length); y.n90.push(all.filter((v) => v >= 90).length);
    y.cap.push([...s.values()].filter((p) => p.max >= 99).length);
    const ovrs = c.regionIds.map((id) => teamOverall(c.teams[id])).sort((a, b) => b - a);
    y.mean.push(avg(ovrs)); y.top.push(ovrs[0]); y.bottom.push(ovrs[ovrs.length - 1]);
    for (const id of c.regionIds) {
      const t = c.teams[id];
      y.size.push(t.players.length);
      y.fresh.push(t.players.slice(0, 5).filter((p) => p.year === 1).length);
      const row = teamOvr.get(t.name) ?? []; (row[year] ??= []).push(teamOverall(t)); teamOvr.set(t.name, row);
      if (t.players.some((p) => p.fixed) || t.incoming?.length) canonTeams.add(t.name);
    }
    for (let i = 0; i < 40; i++) {
      const a = c.teams[c.regionIds[i % 16]], b = c.teams[c.regionIds[(i * 7 + 3) % 16]];
      if (a === b) continue;
      const g = simulateGame(a, b, { seed: seed * 1000 + year * 100 + i });
      y.score.push((g.score.home + g.score.away) / 2); y.margin.push(Math.abs(g.score.home - g.score.away));
    }
    for (const p of s.values()) if (p.fixed) { const row = stars.get(`${p.team} ${p.name}`) ?? []; (row[year] ??= []).push(p.ovr); stars.set(`${p.team} ${p.name}`, row); }
  };
  record(1);
  while (!c.finished) {
    const year = c.year;
    prev = snapshot(c);
    const r = playDay(c, { events: false });
    if (!r) break;
    if (r.competitionEnd) {
      const e = r.competitionEnd;
      prefChamp[year].set(e.prefChampion, (prefChamp[year].get(e.prefChampion) ?? 0) + 1);
      natChamp[year].set(e.champion, (natChamp[year].get(e.champion) ?? 0) + 1);
    }
    if (c.year !== year || c.finished) {
      // 한 해가 끝났다: 학년 초 대비 어제(졸업 직전)의 성장
      for (const [id, a] of start) {
        const b = prev.get(id);
        if (b) push(gain, `${a.fixed ? '원작' : '생성'}/${a.grade}/${band(a.pot)}`, b.ovr - a.ovr);
        if (b && a.fixed && a.grade === 3) { const row = stars.get(`${a.team} ${a.name}`)!; (row[YEARS + 1] ??= []).push(b.ovr); }
      }
      if (!c.finished) { start = snapshot(c); record(c.year); }
    }
  }
}

console.log(`${prefecture} · 시드 ${SEEDS}개 · ${YEARS}년 · 전원 AI 운영 (원작 시점 = ${SEASON.originYear}년차)`);
console.log('\n[1] 한 해 성장 (종합 능력치): 학년 × 잠재력 구간');
for (const kind of ['생성', '원작']) for (const grade of [1, 2, 3]) {
  const cols = ['~39', '40~59', '60~79', '80+'].map((b) => { const xs = gain.get(`${kind}/${grade}/${b}`) ?? []; return `${b} ${f1(avg(xs))} (${String(xs.length).padStart(3)}명)`; });
  console.log(`  ${kind} ${grade}학년  ${cols.join('   ')}`);
}
const career = (kind: string) => [1, 2, 3].map((g) => avg(['~39', '40~59', '60~79', '80+'].flatMap((b) => gain.get(`${kind}/${g}/${b}`) ?? []))).reduce((a, b) => a + b, 0);
console.log(`  3년 합계(학년 평균의 합): 생성 ${career('생성').toFixed(1)} · 원작 ${career('원작').toFixed(1)}`);

console.log('\n[2] 해마다 학년 초의 현 내 선수 분포');
for (let y = 1; y <= YEARS; y++) {
  const v = yearly[y];
  console.log(`  ${y}년차: 3학년 평균 ${f1(avg(v.senior))} · 상위 10명 ${f1(avg(v.top10))} · 최고 ${f1(avg(v.best))} · 85 이상 ${f1(avg(v.n85))}명 · 90 이상 ${f1(avg(v.n90))}명 · 능력치 99 선수 ${f1(avg(v.cap))}명`);
}
for (let y = 1; y <= YEARS; y++) {
  const v = yearly[y];
  console.log(`  ${y}년차 학년별 평균: 생성 1학년 ${f1(avg(v.g[1]))} · 2학년 ${f1(avg(v.g[2]))} · 3학년 ${f1(avg(v.g[3]))}   원작 1학년 ${f1(avg(v.gFixed[1]))} · 2학년 ${f1(avg(v.gFixed[2]))} · 3학년 ${f1(avg(v.gFixed[3]))}`);
}

console.log('\n[3] 원작 선수의 종합 능력치 (학년 초, 마지막 칸은 졸업 직전)');
const starRows = [...stars.entries()].map(([k, row]) => ({ k, row, peak: Math.max(...row.filter(Boolean).map(avg)) })).sort((a, b) => b.peak - a.peak).slice(0, 24);
for (const { k, row } of starRows) {
  console.log(`  ${k.padEnd(14)} ${Array.from({ length: YEARS }, (_, i) => f1(avg(row[i + 1] ?? []))).join(' ')}  | 졸업 ${f1(avg(row[YEARS + 1] ?? []))}`);
}

console.log('\n[4] 학교 전력 (학년 초)');
const line = (name: string, row: number[][]) => `  ${name.padEnd(8)} ${Array.from({ length: YEARS }, (_, i) => f1(avg(row[i + 1] ?? []))).join(' ')}`;
for (const name of [...canonTeams].sort((a, b) => avg(teamOvr.get(b)![SEASON.originYear]) - avg(teamOvr.get(a)![SEASON.originYear]))) console.log(line(name, teamOvr.get(name)!));
const generic = [...teamOvr.entries()].filter(([n]) => !canonTeams.has(n)).map(([, r]) => r);
console.log(line('가상 학교 평균', Array.from({ length: YEARS + 1 }, (_, y) => generic.flatMap((r) => r[y] ?? []))));
for (let y = 1; y <= YEARS; y++) console.log(`  ${y}년차: 평균 ${f1(avg(yearly[y].mean))} · 1위 ${f1(avg(yearly[y].top))} · 16위 ${f1(avg(yearly[y].bottom))}`);

console.log(`\n[5] 현 1위와 전국 우승 (해마다 3개 대회 × 시드 ${SEEDS}개)`);
const tally = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([n, k]) => `${n} ${k}`).join(', ');
for (let y = 1; y <= YEARS; y++) console.log(`  ${y}년차: 현 1위 ${tally(prefChamp[y])}\n         전국 우승 ${tally(natChamp[y])}`);

console.log('\n[6] 선수단 구성과 경기');
for (let y = 1; y <= YEARS; y++) {
  const v = yearly[y];
  console.log(`  ${y}년차: 인원 ${Math.min(...v.size)}~${Math.max(...v.size)}명 (평균 ${f1(avg(v.size))}) · 1학년 주전 ${f1(avg(v.fresh))}명 · 팀당 득점 ${f1(avg(v.score))} · 점수 차 ${f1(avg(v.margin))}`);
}
