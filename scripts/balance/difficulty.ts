// 학교별 체감 난이도: 각 학교를 맡아 임기 끝까지 감독 수준별로 자동 진행하고 성적을 잰다 (원작 데이터).
//   node scripts/balance/difficulty.ts run [현 이름=기본 현] [시드 수=3] [학교 순번 시작=0] [끝=15]   -> 캠페인마다 JSON 한 줄
//   node scripts/balance/difficulty.ts report 결과파일...                                          -> 학교별 표
// 감독 수준
//   idle    아무것도 하지 않는다: 훈련은 AI 코치, 전술은 부임 때 그대로, 상대 분석·영입 없음
//   casual  훈련을 직접 짜고(지치면 휴식), 공식전마다 코치 조언(분석 없이)대로 전술을 바꾸고, 유망주 2명을 고른다
//   skilled casual + 공식전 전 훈련일을 상대 분석에 쓰고, 분석을 반영한 조언대로 전술을 정한다
//   expert  skilled + 같은 메뉴를 나흘씩 묶어 하고(집중 훈련), 컨디션이 좋으면 강하게 훈련하고, 선수마다 가장 약한 분야를 개인 훈련으로 지정한다
//   planned casual과 같되 날마다 훈련을 고르지 않는다: 경기가 끝날 때마다 메뉴 하나를 정하고 "이 메뉴로 다음 경기까지" 넘긴다
//           (화면의 그 버튼처럼 팀 컨디션이 60 아래인 날, 경기 전날은 75 아래인 날 쉰다)
// casual·skilled는 해마다 코치도 영입한다: 빈 자리를 별이 많은 후보로 채우고, 더 나은 후보가 있으면 가장 약한 코치와 바꾸고, 코치가 있는 메뉴를 더 자주 훈련한다.
//   COACH=0 이면 코치를 영입하지 않는다 (부임 때 있던 코치만).
//   OFF=tactics,coach,recruit,train 원인 가르기: 감독이 하는 일 가운데 적은 것을 하지 않는다 (train은 훈련을 AI 코치에게 맡긴다)
//   OFF=buzz 는 감독이 하는 일이 아니라 규칙을 끈다: 대회 성적의 소문이 신입생에 반영되지 않는다 (school.ts BUZZ)
// 경기는 모두 자동 진행이다 (직접 지휘하는 교체·작전 타임·경기 중 전술 변경은 재지 않는다).
import { readFileSync } from 'node:fs';
import { tacticsRead, coachPoolOf, createCareer, hireCoach, playDay, playablePrefectures, prospectsOf, recruitChance, releaseCoach, seasonGoal, staffOf, today, toggleRecruitTarget } from '../../src/game/career/season.ts';
import { hireBlock, needFor, slotsFor } from '../../src/game/coach/staff.ts';
import { adviseTactics } from '../../src/game/coach/advice.ts';
import { overall } from '../../src/game/match/engine.ts';
import { BUZZ, PROGRAMS, setLineup, teamOverall } from '../../src/game/team/school.ts';
import type { DayDecision } from '../../src/game/career/season.ts';
import type { Career, ProgramKey } from '../../src/game/types.ts';

const OFF = new Set((process.env.OFF ?? '').split(',').filter(Boolean));
if (OFF.has('coach')) process.env.COACH = '0';
if (OFF.has('buzz')) BUZZ.full = Infinity; // 성적의 소문(신입생 수준·에이스·유망주·학교 수준)을 끈다
type Level = 'idle' | 'casual' | 'skilled' | 'expert' | 'planned';
const LEVELS: Level[] = (process.env.LEVELS?.split(',') as Level[] | undefined) ?? ['idle', 'casual', 'skilled', 'expert'];
const TEAM_MENU = ['shooting', 'inside', 'ballwork', 'defense', 'tactics'] as ProgramKey[];
interface YearRow { goal: number; times: number; grade: number; best: string; trust: number; ovr: number; prestige: number; w: number; l: number; ow: number; ol: number; national: number; titles: number; finishes: string[] }
interface Row { pref: string; team: string; index: number; rank: number; ovr0: number; level: Level; seed: number; years: YearRow[] }

const me = (s: Career) => s.teams[s.userTeamId];

function campaign(pref: string, index: number, seed: number, level: Level): Row {
  const s = createCareer({ seed, dataset: 'original', prefecture: pref, userTeamIndex: index });
  const rank = [...s.regionIds].sort((a, b) => teamOverall(s.teams[b]) - teamOverall(s.teams[a])).indexOf(s.userTeamId) + 1;
  const row: Row = { pref, team: me(s).name, index, rank, ovr0: teamOverall(me(s)), level: (OFF.size ? `${level}-${[...OFF].join('-')}` : level) as Level, seed, years: [] };
  const menu = (Object.keys(PROGRAMS) as ProgramKey[]).filter((k) => k !== 'rest' && k !== 'scout');
  let turn = 0;
  let cycle: ProgramKey[] = menu;
  let plan: ProgramKey | null = null; // planned: 이번 경기까지 이어 할 메뉴
  let cur: YearRow | null = null;
  while (!s.finished) {
    const day = today(s)!;
    if (!cur) {
      cur = { goal: seasonGoal(s).tier, times: seasonGoal(s).times, grade: 0, best: '', trust: 0, ovr: teamOverall(me(s)), prestige: me(s).prestige, w: 0, l: 0, ow: 0, ol: 0, national: 0, titles: 0, finishes: [] };
      if (level !== 'idle') {
        // 올 가능성과 실력을 함께 보고 유망주 2명을 고른다
        const picks = [...prospectsOf(s)].sort((a, b) => recruitChance(s, b) * overall(b.player) - recruitChance(s, a) * overall(a.player)).slice(0, 2);
        if (!OFF.has('recruit')) for (const p of picks) toggleRecruitTarget(s, p.player.id);
        if (process.env.COACH !== '0') {
          for (const c of [...coachPoolOf(s)].sort((a, b) => b.stars - a.stars)) {
            if (hireBlock(s, staffOf(s), c) === '코치 자리가 없습니다') {
              const weakest = [...staffOf(s)].sort((a, b) => a.stars - b.stars)[0];
              if (weakest && weakest.stars < c.stars && me(s).prestige >= needFor(c.stars)) releaseCoach(s, weakest.id);
            }
            if (!hireBlock(s, staffOf(s), c)) hireCoach(s, c.id);
          }
          const coached = staffOf(s).map((c) => c.role).filter((r) => (menu as string[]).includes(r)) as ProgramKey[];
          cycle = [...coached, ...coached, ...menu];
        }
        if (level === 'expert') {
          cycle = cycle.flatMap((k) => [k, k, k, k]); // 나흘씩 묶는다
          for (const p of me(s).players) {
            const avg = (k: ProgramKey) => PROGRAMS[k].keys.reduce((a, r) => a + p.ratings[r], 0) / PROGRAMS[k].keys.length;
            p.focus = [...TEAM_MENU].sort((a, b) => avg(a) - avg(b))[0];
          }
        }
        void slotsFor;
      }
    }
    let decision: DayDecision = { events: false };
    if (level !== 'idle') {
      setLineup(me(s));
      if (day.userTrains && !OFF.has('train')) {
        const fit = me(s).players.filter((p) => !p.injuredDays);
        const cond = fit.reduce((sum, p) => sum + p.condition, 0) / fit.length;
        const scouts = level === 'skilled' || level === 'expert';
        const hard = level === 'expert' && cond >= 85 && (day.daysToNextMatch ?? 9) > 2;
        if (scouts && day.prep?.canScout) decision = { events: false, program: 'scout' };
        else if (level === 'planned') {
          plan ??= cycle[turn++ % cycle.length];
          // src/state/useGame.ts restAdvised 와 같은 기준
          const tired = cond < 60 || (day.daysToNextMatch === 1 && cond < 75);
          decision = { events: false, program: tired ? 'rest' : plan, intensity: 'normal' };
        }
        else if (cond < 55) decision = { events: false, program: 'rest' };
        else if (day.daysToNextMatch === 1) decision = cond < 85 ? { events: false, program: 'rest' } : { events: false, program: cycle[turn++ % cycle.length], intensity: 'light' };
        else decision = { events: false, program: cycle[turn++ % cycle.length], intensity: hard ? 'hard' : 'normal' };
      } else if (day.userMatch?.official && !OFF.has('tactics')) {
        const opp = s.teams[day.userMatch.opponentId];
        const days = s.prep?.[opp.id] ?? 0;
        const sk = level === 'skilled' || level === 'expert';
        const tip = adviseTactics(me(s), opp, sk ? days : 0, seed * 7919 + s.dayIndex * 31 + s.year, sk ? (day.prep?.opponentId === opp.id ? day.prep.bonus : 0) : 0, (x) => tacticsRead(s, x).bonus);
        me(s).tactics = { ...me(s).tactics, focus: tip.focus, defense: tip.defense, pace: tip.pace };
      }
    }
    if (day.userMatch) plan = null; // 경기를 치르면 다음 구간의 메뉴를 새로 정한다
    const r = playDay(s, decision)!;
    if (day.userMatch && r.userBox) {
      const mine = r.userBox.find((t) => t.id === s.userTeamId)!;
      const theirs = r.userBox.find((t) => t.id !== s.userTeamId)!;
      const won = mine.score > theirs.score;
      if (won) cur.w++; else cur.l++;
      if (day.userMatch.official) { if (won) cur.ow++; else cur.ol++; }
    }
    if (r.competitionEnd) {
      const f = r.competitionEnd.userFinish ?? '';
      cur.finishes.push(f);
      if (f && !f.includes('현 예선')) cur.national++;
      if (f.endsWith('우승') && !f.includes('현 예선')) cur.titles++;
    }
    if (r.yearEnd) {
      cur.grade = r.yearEnd.review?.grade ?? 0;
      cur.best = r.yearEnd.review?.best ?? '';
      cur.trust = r.yearEnd.review?.trust ?? 0;
      row.years.push(cur);
      cur = null;
    }
  }
  return row;
}

function report(files: string[]) {
  const rows: Row[] = files.flatMap((f) => readFileSync(f, 'utf8').split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)));
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const pct = (x: number) => `${Math.round(100 * x)}%`.padStart(4);
  for (const pref of [...new Set(rows.map((r) => r.pref))]) {
    console.log(`\n=== ${pref} ===  (학교: 전력 순위·시작 전력 / 수준별: 공식전 승률 · 목표 달성률 · 1년차 달성률 · 전국 진출(연 3개 대회 중) · 전국 우승(임기 합) · 임기 말 전력 · 최종 신임)`);
    const teams = [...new Set(rows.filter((r) => r.pref === pref).map((r) => r.team))];
    const info = (t: string) => rows.find((r) => r.pref === pref && r.team === t)!;
    for (const t of teams.sort((a, b) => info(a).rank - info(b).rank)) {
      const i = info(t);
      console.log(`${String(i.rank).padStart(2)}위 ${t} (전력 ${i.ovr0}, 목표 ${i.years[0].goal}단계 × ${i.years[0].times}번)`);
      for (const level of LEVELS) {
        const rs = rows.filter((r) => r.pref === pref && r.team === t && r.level === level);
        if (!rs.length) continue;
        const ys = rs.flatMap((r) => r.years);
        const ow = ys.reduce((a, y) => a + y.ow, 0); const ol = ys.reduce((a, y) => a + y.ol, 0);
        console.log(`     ${level.padEnd(7)} 공식전 ${pct(ow / (ow + ol))} · 목표 ${pct(mean(ys.map((y) => (y.grade > 0 ? 1 : 0))))} (초과 ${pct(mean(ys.map((y) => (y.grade === 2 ? 1 : 0))))}, 크게 미달 ${pct(mean(ys.map((y) => (y.grade === -2 ? 1 : 0))))}) · 1년차 ${pct(mean(rs.map((r) => (r.years[0].grade > 0 ? 1 : 0))))} · 전국 진출 연 ${mean(ys.map((y) => y.national)).toFixed(1)}회 · 우승 ${mean(rs.map((r) => r.years.reduce((a, y) => a + y.titles, 0))).toFixed(1)}회 · 임기 말 전력 ${mean(rs.map((r) => r.years[r.years.length - 1].ovr)).toFixed(0)} · 신임 ${mean(rs.map((r) => r.years[r.years.length - 1].trust)).toFixed(0)}`);
      }
    }
  }
}

if (process.argv[2] === 'report') {
  report(process.argv.slice(3));
} else {
  const pref = process.argv[3] && process.argv[3] !== '-' ? process.argv[3] : playablePrefectures('original')[0];
  const seeds = Number(process.argv[4] ?? 3);
  const from = Number(process.argv[5] ?? 0);
  const to = Number(process.argv[6] ?? 15);
  for (let index = from; index <= to; index++) for (let seed = Number(process.env.SEED_FROM ?? 1); seed <= seeds; seed++) for (const level of LEVELS) console.log(JSON.stringify(campaign(pref, index, seed, level)));
}
