// 데이터 파일(src/game/data/*.ts)의 학교·선수 명세를 실제 팀으로 만든다.
import { ARCHETYPE, RATING_KEYS } from './generate.ts';
import { GROWTH, growthRate, newPlayer, setLineup, SCHOOL } from './school.ts';
import { randomName } from './names.ts';
import { FAST_GROWTH, growthBoost } from './people.ts';
import { overall } from '../match/engine.ts';
import { ORIGINAL } from '../data/original.ts';
import type { Rng } from '../rng.ts';
import type { Career, Dataset, DatasetKey, LocalName, NameStyle, Player, PlayerSpec, Ratings, SchoolSpec, Team } from '../types.ts';

export const DATASETS: Record<DatasetKey, Dataset> = { original: ORIGINAL };

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const label = (name: LocalName, style: NameStyle | null) => (style ? name[style] ?? name.kr : name.kr);

// 원작 시점: 명세의 학년은 캠페인 몇 년차 기준인가. 예전 저장에는 없고, 그때는 1년차가 원작 시점이었다
export const originYear = (state: Career) => state.originYear ?? 1;
// 명세의 선수가 year년차에 몇 학년인가 (1보다 작으면 아직 입학 전, 3보다 크면 졸업한 뒤)
const gradeIn = (state: Career, spec: PlayerSpec, year = state.year) => spec.year + year - originYear(state);

// 원작 시점이 아닌 해의 원작 선수: 원작 시점에서 떨어진 햇수만큼 덜 자란(또는 더 자란) 상태로 만든다.
// 한 해의 성장은 경기·훈련(전원 AI 운영)으로 실제로 크는 만큼이다: perYear × 성장 속도(잠재력·학년, school.ts growthRate).
// 수준이 slowFrom을 넘으면 그만큼 덜 큰다 (높은 능력치는 올리기 어렵다).
//   원작 시점 전  덜 자란 상태로 시작해, 자라서 원작 시점에 원작 능력에 닿는다
//   원작 시점 뒤  다른 현 대표는 대회마다 새로 만든다. 우리 현 학교에서 경기·훈련으로 자랐을 만큼 더해, 어느 현에서 만나도 같은 선수가 된다
// scripts/balance/origin-growth.ts로 맞췄다. 원작 시점 전후 모두 계산한 값과 자란 값의 평균 차이가 0 안팎이다.
// (한 해 growthPerYear씩 더하고 빼면, 원작 시점 전에는 원작 3학년이 원작 시점에 평균 5쯤 모자랐고,
//  원작 시점 뒤의 다른 현 대표는 우리 현에서 자란 같은 선수보다 2년 뒤 평균 4쯤 강했다)
// lowExtra: 종합 능력치가 낮은 선수는 훈련으로 더 빨리 큰다 (school.ts GROWTH.lowOvr). 훈련은 한 해 성장의 일부라 그보다 작은 값이다
export const ORIGIN_GROWTH = { perYear: 5.25, slowFrom: 75, slowSpan: 30, lowExtra: 0 };
// 빨리 자라는 선수(people.ts FAST_GROWTH)는 경기·훈련에서처럼 그 수준의 종합 능력치에 맞는 배율만큼 더 큰다.
// 배율이 자라면서 줄어들므로 한 해를 steps번으로 나눠 더한다 (한 번에 더하면 처음 배율이 한 해 내내 붙어 크게 넘친다)
const yearGain = (spec: PlayerSpec, year: number, level: number) => {
  const ovr = overall({ id: '', name: '', pos: spec.pos, ratings: ratingsAt(spec, level) });
  const low = 1 + ORIGIN_GROWTH.lowExtra * clamp((GROWTH.lowOvr.from - ovr) / GROWTH.lowOvr.span, 0, 1);
  return ORIGIN_GROWTH.perYear * low * growthRate(spec.potential, year) * growthBoost(spec.name.kr, () => ovr)
    * Math.max(0.1, 1 - Math.max(0, level - ORIGIN_GROWTH.slowFrom) / ORIGIN_GROWTH.slowSpan);
};
function levelAt(spec: PlayerSpec, grade: number) {
  const steps = FAST_GROWTH[spec.name.kr] ? 12 : 1;
  let level = spec.level;
  for (let year = spec.year; year < grade; year++) for (let i = 0; i < steps; i++) level += yearGain(spec, year, level) / steps; // year학년 동안 자란 만큼 더한다
  for (let year = spec.year - 1; year >= grade; year--) for (let i = 0; i < steps; i++) level -= yearGain(spec, year, level) / steps; // year학년 동안 자란 만큼 되돌린다
  return level;
}

// 명세의 선수가 수준 level일 때의 능력치
function ratingsAt(spec: PlayerSpec, level: number) {
  const ratings = {} as Ratings; // 아래에서 전 능력치를 채운다
  for (const k of RATING_KEYS) {
    // 대인 수비·팀 수비 보정을 따로 적지 않은 선수는 수비IQ 보정을 그대로 따른다
    const tweak = spec.tweaks[k] ?? (k === 'mdf' || k === 'tdf' ? spec.tweaks.diq : undefined) ?? 0;
    const base = level + (k === 'ft' ? 8 : 0) + (ARCHETYPE[spec.pos][k] ?? 0) + tweak;
    ratings[k] = Math.round(clamp(base, 5, 99));
  }
  return ratings;
}

// 명세에 적힌 선수 한 명. grade = 지금 학년 (명세의 학년보다 높으면 그만큼 성장한 상태, 낮으면 그만큼 덜 자란 상태)
// part: 그 학년을 얼마나 보냈는가 (0~1). 시즌 중에 새로 만드는 다른 현 대표는 그만큼 더 자란 상태로 만든다
function fixedPlayer(state: Career, spec: PlayerSpec, grade: number, part = 0): Player {
  let level = levelAt(spec, grade);
  if (part > 0) level += yearGain(spec, grade, level) * part;
  const ratings = ratingsAt(spec, level);
  return {
    id: `p${state.nextId++}`, name: label(spec.name, state.nameStyle), pos: spec.pos, ratings,
    year: grade, potential: spec.potential, hidden: { consistency: spec.consistency },
    condition: 100, injuredDays: 0, progress: {}, focus: null, fixed: true,
  };
}

// 원작 시점이 아닌 해에 새로 만드는 학교(전국 대회에서 만나는 다른 현 대표)의 세대교체.
//   gap    원작 선수가 재학 중이 아닌 해에 그 자리를 채우는 선수가 그 선수보다 얼마나 못한가. 강호는 주축이 졸업해도(입학 전에도) 비슷한 전력을 유지한다
//          (이 선수가 없으면 원작 시점 뒤의 산왕이 평범한 팀이 되어, 꾸준히 자라는 우리 현 대표가 전국 우승을 쉽게 가져간다)
//   growth 우리 현 학교들이 해마다 훈련으로 강해지는 만큼, 다른 현의 생성 선수 수준도 해마다 이만큼 오른다
export const SUCCESSION = { gap: 4, spread: 2, growth: 1 };

// 원작 선수가 재학 중이 아닌 해에 그 자리를 채우는 선수: 졸업한 뒤에는 후배가, 입학하기 전에는 선배가 맡는다.
// 같은 포지션·비슷한 유형이고, 이름과 세부 능력은 새로 정한다. 자리는 3년마다 이어진다
// (졸업 1년 뒤의 후배는 1학년, 입학 1년 전의 선배는 3학년).
function standIn(rng: Rng, state: Career, spec: PlayerSpec, grade: number, part = 0): Player {
  const year = ((((grade - 1) % 3) + 3) % 3) + 1;
  const p = fixedPlayer(state, { ...spec, year, level: spec.level - SUCCESSION.gap + rng.gauss(0, SUCCESSION.spread) }, year, part);
  return { ...p, name: randomName(rng, state.nameStyle, p.id.slice(1)), fixed: false, potential: Math.round(clamp(rng.gauss(55, 15), 10, 95)) };
}

// 올해 일정이 얼마나 지났는가 (0~1)
export const seasonPart = (state: Career) => (state.calendar.length ? state.dayIndex / state.calendar.length : 0);

// 명세의 선수를 넣고, 학년별로 모자란 자리는 생성 선수로 채운다.
// regional: 캠페인 내내 이어지는 우리 현 학교. 아직 입학하지 않은 원작 선수는 team.incoming에 두었다가 입학하는 해에 들인다 (enrollOriginals).
//           그 밖의 학교(대회마다 새로 만드는 다른 현 대표)는 그 자리를 선배가 채운다.
export function buildSchool(rng: Rng, state: Career, spec: SchoolSpec, { regional = false } = {}) {
  const team: Team = { id: `t${state.nextId++}`, name: label(spec.name, state.nameStyle), prestige: spec.prestige, tradition: spec.prestige, players: [], tactics: {} };
  // 대회마다 새로 만드는 다른 현 대표는 시즌이 지난 만큼 자란 상태로 만든다. 우리 현 학교는 한 해 동안 훈련으로 자라는데
  // 상대가 연초 능력치 그대로면, 뒤에 열리는 전국 대회일수록 쉬워진다 (1년차 전국 대회를 해남이 절반 가까이 우승했다)
  const part = regional ? 0 : seasonPart(state);
  for (const p of spec.players) {
    const grade = gradeIn(state, p);
    if (grade >= 1 && grade <= 3) team.players.push(fixedPlayer(state, p, grade, part));
    else if (grade < 1 && regional) (team.incoming ??= []).push(p);
    else team.players.push(standIn(rng, state, p, grade, part));
  }
  const level = (spec.benchLevel ?? spec.prestige) + SUCCESSION.growth * (state.year - 1) + SCHOOL.growthPerYear * part;
  for (let year = 3; year >= 1; year--) {
    while (team.players.filter((p) => p.year === year).length < SCHOOL.classSize) {
      const count = [1, 2, 3, 4, 5].map((pos) => team.players.filter((p) => p.pos === pos).length + rng.next() * 0.5);
      team.players.push(newPlayer(rng, state, count.indexOf(Math.min(...count)) + 1, level, year));
    }
  }
  setLineup(team);
  return team;
}

// 아직 입학하지 않은 원작 선수와 입학하는 해(캠페인 몇 년차). 입학 순, 같은 해에는 원작에서 잘하는 선수부터. 이름은 지금 이름 표기를 따른다.
// 우리 현 학교는 team.incoming에 있고, 대회마다 새로 만드는 다른 현 대표는 학교 명세에서 찾는다 (그 자리는 지금 선배가 채우고 있다)
export function upcomingOriginals(state: Career, team: Team) {
  const data = state.dataset ? DATASETS[state.dataset] : null;
  const spec = state.regionIds.includes(team.id) || !data ? null : [...data.schools, ...data.nationals].find((x) => label(x.name, state.nameStyle) === team.name);
  const specs = spec ? spec.players.filter((p) => gradeIn(state, p) < 1) : team.incoming ?? [];
  return specs
    .map((p) => ({ name: label(p.name, state.nameStyle), pos: p.pos, year: state.year + 1 - gradeIn(state, p), level: p.level }))
    .sort((a, b) => a.year - b.year || b.level - a.level);
}

// year년차에 입학하는 원작 선수 (team.incoming에서 아직 꺼내지 않는다). 이름은 지금 이름 표기를 따른다
export const originalsEntering = (state: Career, team: Team, year: number) =>
  (team.incoming ?? []).filter((spec) => gradeIn(state, spec, year) >= 1).map((spec) => ({ name: label(spec.name, state.nameStyle), pos: spec.pos }));

// year년차에 입학하는 원작 선수를 team.incoming에서 꺼내 1학년으로 만든다 (팀 명단에는 넣지 않는다)
export function enrollOriginals(state: Career, team: Team, year: number): Player[] {
  const due = (team.incoming ?? []).filter((spec) => gradeIn(state, spec, year) >= 1);
  if (!due.length) return [];
  team.incoming = team.incoming!.filter((spec) => !due.includes(spec));
  if (!team.incoming.length) delete team.incoming;
  return due.map((spec) => fixedPlayer(state, spec, 1));
}
