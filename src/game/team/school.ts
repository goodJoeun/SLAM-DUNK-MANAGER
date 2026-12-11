// 학교(팀)와 선수: 학년, 신입생, 라인업, 매일 훈련, 컨디션, 경기 경험 성장
import { overall, composites } from '../match/engine.ts';
import { generatePlayer } from './generate.ts';
import { randomName } from './names.ts';
import { growthBoost, injuryRisk, matchLearning, staminaCost, trainingFactor } from './people.ts';
import type { Rng } from '../rng.ts';
import type {
  BasePlayer, BoxTeam, Career, Composites, Defense, Focus, GrowthEvent, InjuryEvent, IntensityKey,
  Player, ProgramKey, RatingKey, Ratings, Team, TrainingChoice,
} from '../types.ts';

export const SCHOOL = {
  classSize: 4, // 학년당 인원 (3개 학년 = 12명)
  // 처음 만드는 선수단의 학년 간격은 경기·훈련으로 실제로 한 해에 크는 만큼(약 5.7)으로 둔다.
  // 간격을 8로 두었을 때는 처음의 1·2학년이 너무 낮게 만들어져, 다음 해 신입생이 선배보다 강했다 (scripts/sim/five-years.ts).
  // 3학년의 수준(학교 수준 + 3)은 그대로다: freshmanGap = 2 × growthPerYear - 3.
  freshmanGap: 8.4, // 신입생은 학교 수준보다 이만큼 낮게 들어온다
  growthPerYear: 5.7, // 처음 만들 때 상급생이 이미 성장해 있는 정도 (연간)
};

// 훈련 메뉴. keys = 오르는 능력치
export const PROGRAMS: Record<ProgramKey, { label: string; keys: RatingKey[] }> = {
  shooting: { label: '슈팅', keys: ['mid', 'tp', 'ft'] },
  inside: { label: '골밑', keys: ['ins', 'dnk', 'reb'] },
  ballwork: { label: '볼 핸들링·패스', keys: ['drb', 'pss'] },
  defense: { label: '수비', keys: ['mdf', 'tdf', 'reb', 'str'] },
  physical: { label: '체력', keys: ['spd', 'jmp', 'end', 'str'] },
  tactics: { label: '전술 이해', keys: ['oiq', 'diq', 'tdf'] },
  rest: { label: '휴식', keys: [] },
  scout: { label: '상대 분석', keys: [] }, // 다음 공식전 상대를 분석해 그 경기에서만 보너스를 얻는다 (season.ts)
};

// 강도: 성장 배율, 컨디션 소모, 부상 확률
export const INTENSITY: Record<IntensityKey, { label: string; gain: number; cost: number; injury: number }> = {
  light: { label: '가볍게', gain: 0.5, cost: 3, injury: 0.0005 },
  normal: { label: '보통', gain: 1, cost: 6, injury: 0.002 },
  hard: { label: '강하게', gain: 1.6, cost: 10, injury: 0.006 },
};

export const GROWTH = {
  sessionPoints: 1.05, // 훈련 한 번에 그 메뉴의 능력치들이 나눠 갖는 성장량 (잠재력 50, 보통 강도)
  individualShare: 0.35, // 개인 훈련 지정 시 추가로 받는 비율
  passivePerDay: 0.01, // 훈련과 무관한 자연 성장 (전 능력치)
  heightPerDay: 0.006, // 키는 자연 성장만
  // 종합 능력치가 낮은 선수는 훈련으로 더 빨리 큰다: 기본기는 금방 는다. from 이상이면 그대로, from - span 이하에서 (1 + extra)배.
  // 약한 학교는 선수들의 종합이 낮아, 훈련을 잘 꾸리면 임기 안에 강호와의 격차를 좁힐 수 있다 (scripts/balance/difficulty.ts)
  // 이 보너스는 집중 훈련(같은 메뉴를 이어서 하는 날, DRILL)에만 붙는다: 기본기는 같은 훈련을 꾸준히 반복할 때 빨리 는다.
  //   loose = 집중 훈련이 아닌 날에 붙는 비율. 메뉴를 매일 바꾸는 AI 학교는 거의 얻지 못한다.
  //   모든 훈련에 다 주면 현 내 3학년 평균이 5년 동안 6 넘게 올랐고, 0.25만 줘도 4 올랐다 (scripts/sim/five-years.ts)
  //   mine = 감독이 직접 고른 훈련이면 집중 훈련이 아닌 날에도 붙는 비율 (내 학교만. AI 코치에게 맡긴 날은 loose).
  //     집중 훈련을 모르고 메뉴를 날마다 바꾸는 감독은 이 보너스를 전혀 받지 못해, 약팀을 맡으면 5년 내내 승률 2~3할에 머물렀다
  lowOvr: { from: 64, span: 18, extra: 0.8, loose: 0, mine: 0.6 },
  // 능력치별 성장 속도. 스피드와 점프는 타고나는 몫이 커서 훈련해도 천천히 오른다.
  // (둘은 공격·수비·리바운드에 두루 쓰여, 다른 능력치만큼 빨리 오르면 체력 훈련만 하는 것이 정답이 된다. scripts/balance/training-effect.ts)
  keyRate: { spd: 0.5, jmp: 0.5 } as Partial<Record<RatingKey, number>>,
  campBonus: 1.4, // 합숙 중 성장 배율
  campCost: 1.2,
  yearFactor: { 1: 1.15, 2: 1.0, 3: 0.9 } as Record<number, number>, // 저학년일수록 빨리 큰다
  matchPoints: 0.5, // 풀타임 한 경기의 경험치 기준
  officialBonus: 1.3, // 공식전은 연습 경기보다 많이 배운다
  // 연습 경기는 여러 선수를 써 보는 자리다: 배우는 양이 뛴 시간에 비례하지 않고 (뛴 시간 비율)^practiceCurve를 따른다.
  // 8분 뛴 후보가 풀타임의 20%가 아니라 45%를 배워, 후보와 저학년을 고르게 내보낼수록 팀 전체가 많이 큰다 (40분을 다 뛴 선수는 그대로다)
  practiceCurve: 0.5,
  restRecovery: 18,
  overnightRecovery: 5,
  matchCost: 14, // 풀타임 출전 시 컨디션 소모
  matchInjury: 0.004,
};

// 집중 훈련: 같은 팀 훈련 메뉴를 이어서 하면 손에 익어 효과가 오르고, 너무 오래 끌면 익숙해져 다시 준다.
// bonus[i] = 그 메뉴를 (i + 1)일째 하는 날의 추가 성장(팀 훈련 몫에만). 그 뒤로는 0이라, 나흘쯤 묶어서 하고 메뉴를 바꾸는 것이 가장 좋다.
// 휴식·상대 분석·경기는 흐름을 끊지 않는다. 메뉴를 매일 바꾸는 AI 학교는 거의 얻지 못한다 (나흘 묶음의 평균이 +21%)
export const DRILL = { bonus: [0, 0.15, 0.3, 0.4, 0.25, 0.1] };
export const drillBonus = (team: Pick<Team, 'drill'>, program: ProgramKey) => (team.drill?.program === program ? DRILL.bonus[team.drill.days] ?? 0 : 0);

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const SCOUT_COST = 2; // 상대 분석 하루의 컨디션 소모
const ratingKeys = (p: BasePlayer) => Object.keys(p.ratings) as RatingKey[];
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
export const RATING_LABEL: Record<RatingKey, string> = {
  hgt: '키', str: '힘', spd: '스피드', jmp: '점프', end: '지구력', ins: '골밑 기술', dnk: '마무리', ft: '자유투',
  mid: '미들슛', tp: '3점슛', oiq: '공격 이해', diq: '수비IQ', mdf: '대인 수비', tdf: '팀 수비', drb: '드리블', pss: '패스', reb: '리바운드',
};

// 예전 세이브 올리기: 수비 능력치가 하나(diq)뿐이던 때의 선수에게 대인 수비·팀 수비를 같은 값으로 채운다.
// 세이브 안의 모든 선수(팀, 졸업생, 신입생, 유망주 명단)를 찾아 고친다.
export function upgradeCareer<T>(career: T): T {
  const walk = (x: unknown) => {
    if (!x || typeof x !== 'object') return;
    const r = (x as { ratings?: Partial<Ratings> }).ratings;
    if (r && typeof r === 'object' && typeof r.diq === 'number') {
      r.mdf ??= r.diq;
      r.tdf ??= r.diq;
    }
    for (const v of Object.values(x)) walk(v);
  };
  walk(career);
  return career;
}

// ---------- 선수 생성 ----------

// 처음 팀을 만들 때 상급생의 지난 세월을 한꺼번에 반영한다 (게임 중에는 쓰지 않는다)
function ageOneYear(rng: Rng, p: Player) {
  const factor = 0.6 + (0.8 * p.potential) / 100;
  for (const k of ratingKeys(p)) {
    const gain = k === 'hgt' ? Math.max(0, rng.gauss(1.5, 1.5)) : clamp(rng.gauss(SCHOOL.growthPerYear * factor, 2.5), -2, 12);
    p.ratings[k] = Math.round(clamp(p.ratings[k] + gain, 5, 99));
  }
}

// spread: 같은 수준 안에서 선수마다 흩어지는 폭
export function newPlayer(rng: Rng, state: Career, pos: number, prestige: number, year = 1, spread = 4): Player {
  const id = `p${state.nextId++}`;
  // 가끔 대형 신인이 들어온다
  const p: Player = {
    ...generatePlayer(rng, id, randomName(rng, state.nameStyle, id.slice(1)), pos, prestige - SCHOOL.freshmanGap + rng.gauss(0, spread)),
    year: 1,
    potential: Math.round(clamp(rng.gauss(50, 15), 10, 95)),
    hidden: { consistency: Math.round(clamp(rng.gauss(50, 15), 10, 95)) },
    condition: 100, // 0~100. 훈련·경기로 떨어지고 휴식으로 회복
    injuredDays: 0,
    progress: {}, // 능력치별 소수점 성장 누적
    focus: null, // 개인 훈련 메뉴 (PROGRAMS의 키)
  };
  for (; p.year < year; p.year++) ageOneYear(rng, p);
  return p;
}

// 인원이 부족한 포지션부터 신입생을 뽑는다
// 특급 신입생: 지난해 대회 성적이 좋았던 학교에는 처음부터 능력치가 높은 신입생이 올 수 있다.
//   points = 그해 세 대회 성적 점수의 합 (SEASON.prestigeByTier 기준, -3 ~ 9). 성적이 좋을수록 확률이 높다.
export const STAR_RECRUIT = { base: 0.04, perPoint: 0.035, min: 0.02, max: 0.35, bonus: 10, bonusSd: 2 };
export const starRecruitChance = (points: number) => clamp(STAR_RECRUIT.base + STAR_RECRUIT.perPoint * points, STAR_RECRUIT.min, STAR_RECRUIT.max);

// 신입생 능력치 규칙 (모두 종합 능력치 기준의 평균값이고, 실제 값은 그 주변으로 흩어진다).
//   'tiered'  : 강팀은 신입생 전원이 strong 안팎으로 고르게 높다. 약팀은 weakRest 안팎이고, 해마다 aceChance의 확률로
//               그중 한 명이 weakAce 안팎의 에이스다. 그 사이 학교는 두 규칙을 학교 수준에 따라 이어 붙인다.
//               여기에 전년도 성적에 따른 특급 확률(STAR_RECRUIT)이 에이스가 아닌 신입생에게 따로 붙는다.
//   'prestige': 예전 규칙. 학교 수준에 비례하고 성적에 따른 특급 확률만 있다.
// 수치는 scripts/balance/recruits.ts와 scripts/sim/five-years.ts의 여러 해 시뮬레이션으로 맞췄다.
//   약팀 에이스가 해마다 오면 몇 년 안에 전력이 평준화된다.
//   신입생이 처음 만든 선수단의 1학년보다 높으면 리그 전력이 해마다 오르고 후배가 선배보다 강해진다
//   (강팀 62.5 · 약팀 47 · 에이스 72일 때 5년 동안 가상 학교 평균 전력이 50 → 61로 올랐다. 에이스 72는 서태웅의 입학 능력치와 같았다).
export const RECRUIT_MODEL = {
  mode: 'tiered' as 'prestige' | 'tiered',
  strongAt: 62, weakAt: 48, // 이 학교 수준 이상이면 강팀, 이하면 약팀
  // 낮은 종합에서 성장이 빨라진 뒤에도(GROWTH.lowOvr) 신입생 수준은 그대로 둔다: 낮추면 리그 수준은 유지되지만 약팀이 따라잡는 효과가 사라진다.
  // 대신 현 내 3학년 평균이 5년 동안 3~4쯤 더 오른다 (scripts/sim/five-years.ts)
  strong: 57, weakAce: 64, weakRest: 40,
  // 강팀 기준(strongAt)을 넘는 명문은 학교 수준 1마다 신입생이 이만큼 더 높다. 이것이 없으면 해남·산왕 같은 명문도
  // 신입생이 strong에서 멈춰, 처음의 두꺼운 선수층이 몇 해 만에 평범한 강팀 수준으로 내려앉는다 (scripts/sim/five-years.ts).
  elitePerPoint: 0.8,
  aceChance: 0.3, // 그해 신입생 중 한 명이 에이스일 확률
  ovrOffset: 4.6, // generatePlayer의 quality와 종합 능력치의 차이 (스크립트로 잰 값)
  spread: 4, // 같은 기준 안에서 선수마다 흩어지는 폭
  starScale: 1, // 성적에 따른 특급 확률을 얼마나 반영할지 (0이면 끔)
};

// 강팀 신입생의 종합 능력치 기준: 명문일수록 조금 더 높다
const strongOvr = (prestige: number) => RECRUIT_MODEL.strong + RECRUIT_MODEL.elitePerPoint * Math.max(0, prestige - RECRUIT_MODEL.strongAt);
const recruitStrength = (prestige: number) => clamp((prestige - RECRUIT_MODEL.weakAt) / (RECRUIT_MODEL.strongAt - RECRUIT_MODEL.weakAt), 0, 1);
// 종합 능력치 목표를 newPlayer에 넘길 수준 값으로 바꾼다
const levelFor = (ovr: number) => ovr - RECRUIT_MODEL.ovrOffset + SCHOOL.freshmanGap;
// 이 학교에 들어오는 보통 신입생의 종합 능력치 기준 ('tiered' 규칙)
export const recruitOvr = (prestige: number) => RECRUIT_MODEL.weakRest + (strongOvr(prestige) - RECRUIT_MODEL.weakRest) * recruitStrength(prestige);
// 돌풍(소문): 내 학교가 올해 낸 대회 성적이 중학 선수들 사이에 알려져, 다음 신입생이 강팀 신입생 수준(RECRUIT_MODEL.strong)에 가까워진다.
//   신입생은 학교 수준만 보고 왔기 때문에, 약팀·중간팀은 성적을 내도 학교 수준이 몇 해에 걸쳐 오르기 전까지 신입생이 그대로였다
//   (학교 수준 48 이하는 보통 신입생 종합 40. 한 해에 3쯤 오르므로 강팀 기준 62까지 임기가 다 간다)
//   byTier: 대회 하나의 성적 등급(0 초반 탈락 ~ 5 전국 우승)별 점수. 세 대회의 합이 full이면 강팀 신입생과 같아진다
//   chance: 소문이 가득일 때 유망주가 올 가능성에 더해지는 값. ace: 에이스 신입생이 올 확률(RECRUIT_MODEL.aceChance)에 더해지는 값
//   prestige: 강팀 수준 아래의 학교가 소문만큼 더 얻는 학교 수준 (season.ts endYear)
// 강팀 수준을 넘지는 않는다: 이미 강팀인 학교(보통 신입생이 strong 이상)에는 아무 효과가 없다.
// 무명 학교의 돌풍: 원래 수준(전통)이 낮은 학교일수록 같은 성적이 더 큰 화제가 된다 (전통 weakAt 이하면 underdog배 더, dogFrom 이상이면 그대로).
//   그런 학교는 소문이 1을 넘어 쌓일 수도 있다(최대 1 + 무명 정도): 넘친 만큼 신입생이 강팀 신입생보다도 over까지 높아진다.
//   하위권 학교는 부임 첫 두 해의 성적이 초라해 소문이 작았고, 그때 들어온 신입생이 4~5년차의 주축이라 임기 말 전력이 68~69에서 멈췄다
export const BUZZ = { byTier: [0, 1, 2, 4, 5, 6], full: 6, chance: 0.15, ace: 0.4, prestige: 3, underdog: 1, over: 5, dogFrom: 56 };
// dogFrom: 전통이 이 값 이상인 중상위권 학교에는 덤이 없다 (무림고(56)까지 주면 최적 운영의 전국 우승이 임기당 0.5회에서 1.3회가 됐다)
export const underdogOf = (tradition: number) => clamp((BUZZ.dogFrom - tradition) / (BUZZ.dogFrom - RECRUIT_MODEL.weakAt), 0, 1);
// tradition: 학교의 원래 수준. 주지 않으면 무명 학교의 덤이 없다
export const buzzOf = (tiers: number[], tradition: number = RECRUIT_MODEL.strongAt) => {
  const u = underdogOf(tradition);
  return clamp((tiers.reduce((sum, t) => sum + (BUZZ.byTier[t] ?? 0), 0) * (1 + BUZZ.underdog * u)) / BUZZ.full, 0, 1 + u);
};
// 소문이 반영된 보통 신입생의 종합 능력치 기준
export const buzzedOvr = (prestige: number, buzz = 0) => {
  const base = recruitOvr(prestige);
  return base + Math.min(1, buzz) * Math.max(0, RECRUIT_MODEL.strong - base) + Math.max(0, buzz - 1) * BUZZ.over;
};
// 이 학교에 들어오는 보통 신입생의 수준 (newPlayer에 넘기는 값). 유망주 명단도 이 값을 기준으로 만든다.
export function recruitLevel(prestige: number, buzz = 0) {
  return RECRUIT_MODEL.mode === 'tiered' ? levelFor(buzzedOvr(prestige, buzz)) : prestige;
}

// starChance: 신입생 한 명이 특급일 확률. stars에 특급 신입생의 id를 담아 준다. buzz: 올해 성적의 소문 (0~1, 내 학교만)
export function recruitClass(rng: Rng, state: Career, team: Team, size = SCHOOL.classSize, starChance = 0, stars?: string[], buzz = 0) {
  const recruits: Player[] = [];
  for (let i = 0; i < size; i++) {
    const count = [1, 2, 3, 4, 5].map((pos) => team.players.filter((p) => p.pos === pos).length + rng.next() * 0.5);
    const pos = count.indexOf(Math.min(...count)) + 1;
    const M = RECRUIT_MODEL;
    let p: Player;
    let star = false;
    if (M.mode === 'tiered') {
      // 강팀(s=1)은 모두 고르게 높고, 약팀(s=0)은 에이스 한 명만 높다. 그 사이는 이어 붙인다.
      const s = recruitStrength(team.prestige);
      const ace = i === 0 && rng.chance(M.aceChance + BUZZ.ace * Math.min(1, buzz)); // 에이스는 해마다 오지 않는다. 성적이 소문나면 더 자주 온다
      // 전년도 성적이 좋았으면 에이스가 아닌 신입생도 특급일 수 있다
      const bonus = !ace && starChance > 0 && rng.chance(starChance * M.starScale) ? clamp(rng.gauss(STAR_RECRUIT.bonus, STAR_RECRUIT.bonusSd), 6, 14) : 0;
      const level = ace ? levelFor(M.weakAce + (strongOvr(team.prestige) - M.weakAce) * s) + Math.max(0, buzz - 1) * BUZZ.over : recruitLevel(team.prestige, buzz) + bonus;
      p = newPlayer(rng, state, pos, level, 1, M.spread);
      star = bonus > 0 || (ace && s < 0.8); // 강팀의 첫 신입생은 남들과 같으므로 특급으로 표시하지 않는다
    } else {
      star = starChance > 0 && rng.chance(starChance);
      p = newPlayer(rng, state, pos, team.prestige + (star ? clamp(rng.gauss(STAR_RECRUIT.bonus, STAR_RECRUIT.bonusSd), 6, 14) : 0));
    }
    if (star) stars?.push(p.id);
    team.players.push(p);
    recruits.push(p);
  }
  return recruits;
}

export function createSchool(rng: Rng, state: Career, name: string, prestige: number) {
  const team: Team = { id: `t${state.nextId++}`, name, prestige, players: [], tactics: {} };
  const positions = [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, rng.int(1, 5), rng.int(1, 5)];
  positions.forEach((pos, i) => team.players.push(newPlayer(rng, state, pos, prestige, 3 - (i % 3))));
  setLineup(team);
  return team;
}

// ---------- 라인업·전술 ----------

// 앞의 5명 = 포지션 1~5 주전, 나머지는 능력 순 벤치 (엔진이 이 순서를 그대로 쓴다). 부상자는 맨 뒤.
// team.lineup이 있으면 그 자리는 감독이 정한 선수를 쓴다. 그 선수가 다쳤거나 팀을 떠났으면 그 자리만 자동으로 채운다
// (다친 선수의 지정은 남겨 두어, 나으면 다시 선발로 돌아온다).
export function setLineup(team: Team) {
  if (team.lineup) {
    const onRoster = new Set(team.players.map((p) => p.id));
    team.lineup = team.lineup.map((id) => (id && onRoster.has(id) ? id : null));
    if (team.lineup.every((id) => !id)) delete team.lineup;
  }
  const healthy = team.players.filter((p) => !p.injuredDays).sort((a, b) => overall(b) - overall(a));
  const injured = team.players.filter((p) => p.injuredDays);
  if (healthy.length < 5) { team.players = [...healthy, ...injured]; return; }
  // 다섯 자리 전체의 합이 가장 좋은 조합을 찾는다. 한 자리씩 차례로 뽑으면 센터가 가드 자리를 먼저 차지하는 일이 생긴다.
  // 자리마다 상위 후보 5명씩 따져 본다 (5명 미만이면 뛰어난 몇 명이 여러 자리의 후보를 독점해 조합이 안 나올 수 있다).
  const ovr = new Map(healthy.map((p) => [p, overall(p)]));
  const fit = (p: Player, pos: number) => ovr.get(p)! * (1 - 0.08 * Math.abs(p.pos - pos));
  const fixed = [0, 1, 2, 3, 4].map((slot) => healthy.find((p) => p.id === team.lineup?.[slot]) ?? null);
  const free = healthy.filter((p) => !fixed.includes(p));
  const candidates = [1, 2, 3, 4, 5].map((pos) => (fixed[pos - 1] ? [fixed[pos - 1]!] : [...free].sort((a, b) => fit(b, pos) - fit(a, pos)).slice(0, 5)));
  let best: Player[] | null = null;
  let bestScore = -1;
  const search = (slot: number, chosen: Player[], score: number): void => {
    if (slot === 5) { if (score > bestScore) { bestScore = score; best = [...chosen]; } return; }
    for (const p of candidates[slot]) {
      if (chosen.includes(p)) continue;
      chosen.push(p);
      search(slot + 1, chosen, score + fit(p, slot + 1));
      chosen.pop();
    }
  };
  search(0, [], 0);
  const starters = best ?? healthy.slice(0, 5);
  team.players = [...starters, ...healthy.filter((p) => !starters.includes(p)), ...injured];
}

export const teamOverall = (team: Team) => Math.round(mean(team.players.slice(0, 5).map(overall)) * 0.75 + mean(team.players.slice(5, 9).map(overall)) * 0.25);

// AI 감독: 주전 구성에 맞는 전술을 고른다
export function pickTactics(rng: Rng, team: Team) {
  const cs = team.players.slice(0, 5).map(composites);
  const avg = (f: (c: Composites) => number) => mean(cs.map(f));
  const lean = avg((c) => Math.max(c.rim, c.post)) - avg((c) => Math.max(c.mid, c.three));
  let focus: Focus = 'balanced';
  if (lean > 0.03) focus = 'inside';
  if (lean < -0.03) focus = 'outside';
  let defense: Defense = 'man';
  if (avg((c) => c.defInterior) - avg((c) => c.defPerimeter) > 0.02 && rng.chance(0.5)) defense = 'zone';
  else if (avg((c) => c.stealing) + avg((c) => c.endurance) > 1.1 && rng.chance(0.5)) defense = 'press';
  return { focus, defense, pace: rng.int(-1, 1) * 0.5 };
}

// ---------- 성장 ----------

// 성장량을 쌓다가 1을 넘으면 능력치가 오른다. 오른 내역은 events에 남긴다.
function gain(p: Player, key: RatingKey, amount: number, events?: GrowthEvent[]) {
  const r = p.ratings[key];
  const slowdown = 1 - Math.max(0, r - 60) / 45; // 높은 능력치일수록 올리기 어렵다
  p.progress[key] = (p.progress[key] ?? 0) + amount * (GROWTH.keyRate[key] ?? 1) * Math.max(0.1, slowdown);
  while (p.progress[key]! >= 1 && p.ratings[key] < 99) {
    p.progress[key]! -= 1;
    p.ratings[key]++;
    events?.push({ id: p.id, name: p.name, key, label: RATING_LABEL[key], to: p.ratings[key] });
  }
}

// 성장 속도: 잠재력이 높을수록, 저학년일수록 빨리 큰다
export const growthRate = (potential: number, year: number) => (0.6 + (0.8 * potential) / 100) * (GROWTH.yearFactor[year] ?? 1);
// 원작에서 유난히 빨리 자란 원작 선수는 실력이 낮을수록 더 빨리 큰다 (people.ts FAST_GROWTH). 이름이 같은 생성 선수는 해당하지 않는다
const talent = (p: Player) => growthRate(p.potential, p.year) * (p.fixed ? growthBoost(p.name, () => overall(p)) : 1);

function maybeInjure(rng: Rng, p: Player, chance: number, report: { injuries: InjuryEvent[] }) {
  if (!rng.chance(chance * (1.6 - p.condition / 100) * injuryRisk(p))) return;
  p.injuredDays = rng.int(3, 12);
  report.injuries.push({ id: p.id, name: p.name, days: p.injuredDays });
}

// 하루 훈련. program: PROGRAMS의 키, intensity: INTENSITY의 키
// 코치의 지도는 기본기가 부족한 선수에게 더 잘 듣는다: 능력치가 from보다 낮을수록 코치의 성장 보너스가 커져, from - span 이하에서는 (1 + extra)배가 된다.
// (능력치가 높은 강팀 선수는 원래 성장이 느려 코치 효과가 작고, 약팀은 좋은 코치를 데려오기 어렵다. 약팀이 코치로 따라잡을 여지를 준다)
export const COACH_LOW = { from: 60, span: 25, extra: 1.5 };
const coachGain = (base: number | undefined, rating: number) =>
  1 + ((base ?? 1) - 1) * (1 + COACH_LOW.extra * clamp((COACH_LOW.from - rating) / COACH_LOW.span, 0, 1));

// coach: 코치진의 효과 (coach/staff.ts). gain 메뉴별 성장 배율, injury 부상 확률 배율, cost 컨디션 소모 배율
export interface CoachEffects { gain?: Partial<Record<ProgramKey, number>>; injury?: number; cost?: number }
export function trainTeam(rng: Rng, team: Team, program: ProgramKey, intensity: IntensityKey = 'normal', { camp = false, skip, coach, loose = GROWTH.lowOvr.loose }: { camp?: boolean; skip?: (p: Player) => boolean; coach?: CoachEffects; loose?: number } = {}) {
  const report = { program, intensity, growth: [] as GrowthEvent[], injuries: [] as InjuryEvent[] };
  const P = PROGRAMS[program];
  const I = INTENSITY[intensity];
  const drill = 1 + drillBonus(team, program);
  if (P.keys.length) team.drill = { program, days: team.drill?.program === program ? team.drill.days + 1 : 1 };
  for (const p of team.players) {
    if (p.injuredDays || skip?.(p)) continue; // skip: 훈련에서 빠지는 선수 (은퇴한 3학년)
    for (const k of ratingKeys(p)) gain(p, k, k === 'hgt' ? GROWTH.heightPerDay * (p.year === 1 ? 1.5 : 1) : GROWTH.passivePerDay, report.growth);
    if (program === 'scout') {
      p.condition = Math.max(0, p.condition - SCOUT_COST); // 영상 분석과 맞춤 연습: 성장은 없고 조금만 지친다
      continue;
    }
    if (program === 'rest') {
      p.condition = Math.min(100, p.condition + GROWTH.restRecovery);
      continue;
    }
    // 지쳐 있으면 같은 훈련을 해도 덜 는다
    const low = 1 + GROWTH.lowOvr.extra * (drill > 1 ? 1 : loose) * clamp((GROWTH.lowOvr.from - overall(p)) / GROWTH.lowOvr.span, 0, 1);
    const effort = low * talent(p) * trainingFactor(p) * (0.5 + 0.5 * (p.condition / 100)) * I.gain * (camp ? GROWTH.campBonus : 1) * (0.7 + 0.6 * rng.next());
    for (const k of P.keys) gain(p, k, (GROWTH.sessionPoints / P.keys.length) * effort * drill * coachGain(coach?.gain?.[program], p.ratings[k]), report.growth);
    const own = p.focus ? PROGRAMS[p.focus] : undefined;
    if (own?.keys.length) {
      for (const k of own.keys) gain(p, k, (GROWTH.sessionPoints / own.keys.length) * effort * GROWTH.individualShare * coachGain(coach?.gain?.[p.focus!], p.ratings[k]), report.growth);
    }
    p.condition = Math.max(0, p.condition - I.cost * (camp ? GROWTH.campCost : 1) * staminaCost(p) * (coach?.cost ?? 1));
    maybeInjure(rng, p, I.injury * (coach?.injury ?? 1), report);
  }
  return report;
}

// 상대가 강할수록 경기에서 더 배운다 (전력 차 40이면 두 배 꼴, 0.7~1.5배)
export const opponentLearning = (opponentOverall: number, ours: number) => clamp(1 + (opponentOverall - ours) / 40, 0.7, 1.5);

// 경기 후: 뛴 만큼 배운다. 강한 상대일수록, 공식전일수록 많이 배운다.
// scale: 경험치 배율 (자체 청백전은 훈련 하루와 비슷해지게 줄인다)
export function applyMatch(rng: Rng, team: Team, boxTeam: BoxTeam, opponentOverall: number, official: boolean, scale = 1) {
  const report = { growth: [] as GrowthEvent[], injuries: [] as InjuryEvent[] };
  const level = opponentLearning(opponentOverall, teamOverall(team)) * (official ? GROWTH.officialBonus : 1) * scale;
  for (const line of boxTeam.players) {
    const p = team.players.find((x) => x.id === line.id);
    if (!p || !line.sec) continue;
    const share = line.sec / 2400;
    const xp = GROWTH.matchPoints * (official ? share : Math.pow(share, GROWTH.practiceCurve)) * level * talent(p) * matchLearning(p);
    for (const k of ratingKeys(p)) if (k !== 'hgt') gain(p, k, xp * 0.4, report.growth);
    // 경기에서 실제로 한 플레이가 해당 능력치를 더 올린다
    gain(p, 'oiq', xp, report.growth);
    gain(p, 'diq', xp, report.growth);
    gain(p, 'mdf', xp * 0.5, report.growth);
    gain(p, 'tdf', xp * 0.5, report.growth);
    gain(p, 'tp', xp * Math.min(1, line.tpa / 5), report.growth);
    gain(p, 'mid', xp * Math.min(1, (line.fga - line.tpa) / 10), report.growth);
    gain(p, 'ins', xp * Math.min(1, (line.fga - line.tpa) / 10), report.growth);
    gain(p, 'reb', xp * Math.min(1, (line.orb + line.drb) / 8), report.growth);
    gain(p, 'pss', xp * Math.min(1, line.ast / 5), report.growth);
    p.condition = Math.max(0, p.condition - GROWTH.matchCost * share * staminaCost(p));
    maybeInjure(rng, p, GROWTH.matchInjury * share, report);
  }
  return report;
}

// 오늘 이 메뉴로 훈련하면 팀 컨디션이 어떻게 되는지 (화면에 보여 주는 예상. trainTeam·overnight와 같은 식을 쓴다)
//   change    오늘 훈련으로 바뀌는 평균 컨디션 (휴식은 +, 나머지는 -)
//   tomorrow  밤사이 회복까지 더한 내일 아침의 평균 컨디션
export function trainingOutlook(team: Team, program: ProgramKey, intensity: IntensityKey, { camp = false, coach, skip }: { camp?: boolean; coach?: CoachEffects; skip?: (p: Player) => boolean } = {}) {
  const fit = team.players.filter((p) => !p.injuredDays && !skip?.(p));
  if (!fit.length) return { change: 0, tomorrow: 0 };
  const after = (p: Player) => {
    if (program === 'scout') return Math.max(0, p.condition - SCOUT_COST);
    if (program === 'rest') return Math.min(100, p.condition + GROWTH.restRecovery);
    return Math.max(0, p.condition - INTENSITY[intensity].cost * (camp ? GROWTH.campCost : 1) * staminaCost(p) * (coach?.cost ?? 1));
  };
  const avg = (f: (p: Player) => number) => fit.reduce((s, p) => s + f(p), 0) / fit.length;
  return { change: avg((p) => after(p) - p.condition), tomorrow: avg((p) => Math.min(100, after(p) + GROWTH.overnightRecovery)) };
}

// 하루가 끝날 때: 자고 나면 조금 회복하고, 부상은 하루씩 낫는다
export function overnight(team: Team) {
  for (const p of team.players) {
    p.condition = Math.min(100, p.condition + GROWTH.overnightRecovery + (p.injuredDays ? 5 : 0));
    if (p.injuredDays) p.injuredDays--;
  }
}

// AI 감독의 훈련 선택: 지쳤으면 쉬고, 아니면 메뉴를 고루 돌린다
// 내 팀을 맡은 AI 코치(감독이 훈련을 맡겼을 때)는 무리하지 않는다: 강하게 훈련하지 않는다.
// 다른 학교의 AI 감독과 같게 두면, 맡기는 쪽이 메뉴를 직접 고르고 보통 강도로 하는 감독보다 더 키워 직접 운영할 이유가 없었다 (scripts/balance/difficulty.ts)
export const AI_TRAINING = { hardChance: 0.2, delegatedHardChance: 0 };
export function aiTraining(rng: Rng, team: Team, matchTomorrow = false, delegated = false): TrainingChoice {
  const fit = team.players.filter((p) => !p.injuredDays);
  const condition = mean(fit.map((p) => p.condition));
  if (condition < 55 || (matchTomorrow && condition < 85)) return { program: 'rest', intensity: 'normal' };
  const menu = (Object.keys(PROGRAMS) as ProgramKey[]).filter((k) => k !== 'rest' && k !== 'scout');
  const intensity = matchTomorrow ? 'light' : rng.chance(delegated ? AI_TRAINING.delegatedHardChance : AI_TRAINING.hardChance) ? 'hard' : 'normal'; // 경기 전날은 가볍게
  return { program: menu[rng.int(0, menu.length - 1)], intensity };
}
