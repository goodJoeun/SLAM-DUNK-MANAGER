// 선수의 사람다움: 성격, 사기, 그리고 감독이 결정을 내려야 하는 사건.
//
//   성격(trait)  선수마다 하나. 훈련·경기·사건에서 반응이 달라진다.
//   사기(morale) 0~100, 60이 보통. 출전 시간·승패·훈련 강도·사건으로 오르내리고, 경기력과 훈련 효율에 영향을 준다.
//   사건(event)  훈련일 아침에 가끔 생긴다. 감독이 선택지를 골라야 하루를 진행할 수 있다.
//
// 사기와 사건은 내 학교에만 적용한다 (AI 학교는 늘 보통 사기로 계산된다). 성격은 모든 선수에게 있다.
// 예전 저장에는 성격·사기가 없으므로, 읽을 때 그 자리에서 정한다.
import { makeRng } from '../rng.ts';
import { overall } from '../match/engine.ts';
import type { Rng } from '../rng.ts';
import type { CalendarDay, Career, CareerEvent, CompetitionKey, EventKey, MeetKey, Player, RatingKey, Team, TraitKey } from '../types.ts';

export const MORALE = {
  base: 60, // 보통 사기. 이 값일 때 경기력·훈련 효율 보정이 0이다
  drift: 0.04, // 하루에 보통 사기 쪽으로 돌아가는 비율
  win: 3, loss: -3, officialMult: 1.7, // 승패 (공식전은 더 크게)
  expectGap: 8, // 전력 차가 이만큼이면 결과가 뻔한 경기로 본다 (이길 만한 승리·질 만한 패배는 사기를 움직이지 않는다)
  played: 0.5, // 10분 이상 뛰었다
  benched: -2, benchedSenior: -4, // 공식전에서 한 번도 못 뛰었다 (3학년은 더 속상하다)
  hard: -1.5, light: 0.5, rest: 2, // 훈련 강도
  growth: 0.2, // 사기 40 차이당 훈련 성장 배율 변화 (사기 100이면 ×1.2, 20이면 ×0.8)
  eventChance: 0.25, // 경기 없는 날 아침에 사건이 생길 확률
  eventCooldown: 2, // 사건 사이의 최소 간격(일)
  eventRecent: 5, // 최근 이만큼의 사건과 같은 사건은 다시 고르지 않는다
  eventStreak: 2, // 공식전 연승·연패가 이만큼이면 그에 맞는 사건이 잘 생긴다
};

// 공식전에서 쓴 전술의 이름 (공격 중심/수비). 같은 전술을 되풀이하면 상대가 읽는다 (season.ts READ)
export type TacticPick = { focus?: string | null; defense?: string | null };
export const tacticKey = (t: TacticPick) => `${t.focus ?? 'balanced'}/${t.defense ?? 'man'}`;

export const TRAITS: Record<TraitKey, { label: string; info: string }> = {
  steady: { label: '성실함', info: '특별한 기복 없이 꾸준합니다.' },
  worker: { label: '노력파', info: '훈련 성장 +15%. 강한 훈련에도 사기가 떨어지지 않습니다.' },
  genius: { label: '천재형', info: '경기 경험으로 배우는 속도가 1.5배입니다.' },
  clutch: { label: '승부사', info: '4쿼터 막판 접전에서 능력이 5% 오릅니다.' },
  moody: { label: '기분파', info: '사기가 남들보다 두 배로 오르내립니다.' },
  leader: { label: '리더', info: '주전으로 뛰면 패배 뒤 팀 사기 하락이 절반으로 줄고, 갈등을 잘 풉니다.' },
  lazy: { label: '게으름', info: '훈련 성장 -10%. 강한 훈련을 특히 싫어합니다.' },
  ironman: { label: '강철 체력', info: '컨디션 소모 -20%, 부상 확률 절반.' },
};

// 원작 선수의 성격 (한국어판·원작 이름 모두)
const KNOWN: [string[], TraitKey][] = [
  [['채치수', '아카기 타케노리', '변덕규', '우오즈미 준', '김수겸', '후지마 켄지'], 'leader'],
  [['강백호', '사쿠라기 하나미치', '윤대협', '센도 아키라'], 'genius'],
  [['정대만', '미츠이 히사시'], 'clutch'],
  [['서태웅', '루카와 카에데', '권준호', '코구레 키미노부', '신준섭', '진 소이치로'], 'worker'],
  [['송태섭', '미야기 료타', '전호장', '키요타 노부나가', '황태산', '후쿠다 킷초'], 'moody'],
  [['이정환', '마키 신이치'], 'ironman'],
];
const KNOWN_TRAIT = new Map(KNOWN.flatMap(([names, trait]) => names.map((n) => [n, trait] as const)));

// 원작에서 유난히 빨리 자란 농구 초보: 훈련·경기로 자라는 속도의 배율 (한국어판·원작 이름 모두).
// 종합 능력치가 from 이하일 때 max배이고, until에 다가갈수록 1배로 줄어든다 (기본기를 익히면 보통 속도로 자란다).
// 강백호는 농구를 시작한 지 넉 달 만에 인터하이에서 산왕을 상대로 주전으로 뛴다. 잠재력(최대 99)만으로는 이 속도가 나오지 않는다.
// 이름이 같은 생성 선수가 있을 수 있어 원작 선수(fixed)에게만 쓴다(school.ts). 예전 저장의 선수에게도 그대로 적용된다.
// 강백호(입학 때 종합 50)의 성장, 전원 AI 운영 시드 4개 평균 (입학 / 인터하이 본선 / 2학년 / 3학년 / 졸업, 같은 해 서태웅 2학년 81 · 3학년 87):
//   배율 없음        50 / 54 / 59 / 69 / 77  인터하이에 벤치, 졸업할 때까지 서태웅에 한참 못 미친다
//   5배, 50→80     50 / 67 / 79 / 87 / 91  인터하이 본선부터 주전, 3학년에 서태웅과 어깨를 나란히 한다
//   5배, 50→62     첫해 대회부터 주전(인터하이 무렵 64)이고 졸업할 때 82~83: 서태웅(졸업 89)에는 못 미치는 주전급으로 끝난다 (지금 값)
// 배율을 고르게 3배로 두면 인터하이 무렵 62로 아직 더디고 졸업 무렵만 94로 치솟는다: 초보일 때 크게, 기본기를 익히면 줄어드는 게 원작에 맞다.
export interface FastGrowth { max: number; from: number; until: number }
const KANG: FastGrowth = { max: 5, from: 50, until: 62 };
export const FAST_GROWTH: Record<string, FastGrowth> = { 강백호: KANG, '사쿠라기 하나미치': KANG };
// ovr: 지금 종합 능력치 (빨리 자라는 선수일 때만 계산한다)
export function growthBoost(name: string, ovr: () => number) {
  const f = FAST_GROWTH[name];
  return f ? 1 + (f.max - 1) * Math.max(0, Math.min(1, (f.until - ovr()) / (f.until - f.from))) : 1;
}
// 생성 선수의 성격 분포 (합 100)
const RANDOM_TRAITS: [TraitKey, number][] = [['steady', 40], ['worker', 12], ['moody', 12], ['lazy', 10], ['clutch', 8], ['ironman', 8], ['leader', 6], ['genius', 4]];

export function traitOf(p: Player): TraitKey {
  if (p.trait) return p.trait;
  const known = KNOWN_TRAIT.get(p.name);
  if (known) return (p.trait = known);
  let roll = makeRng((Number(p.id.slice(1)) || 1) * 7919).int(0, 99);
  for (const [trait, weight] of RANDOM_TRAITS) { if (roll < weight) return (p.trait = trait); roll -= weight; }
  return (p.trait = 'steady');
}

export const moraleOf = (p: Player) => p.morale ?? MORALE.base;
export const teamMorale = (team: Team) => team.players.reduce((s, p) => s + moraleOf(p), 0) / Math.max(1, team.players.length);
export const moraleLabel = (m: number) => (m >= 80 ? '최고' : m >= 68 ? '좋음' : m >= 52 ? '보통' : m >= 38 ? '가라앉음' : '바닥');
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
// 이름 뒤의 조사: 받침이 있으면 withFinal, 없으면 without
export const josa = (word: string, withFinal: string, without: string) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code <= 11171 && code % 28 > 0 ? withFinal : without);
};

export function addMorale(p: Player, delta: number) {
  const scale = traitOf(p) === 'moody' ? 2 : 1;
  p.morale = clamp(moraleOf(p) + delta * scale, 0, 100);
}

// 성격·사기에 따른 배율 (school.ts가 쓴다)
export const trainingFactor = (p: Player) => {
  const t = traitOf(p);
  return (t === 'worker' ? 1.15 : t === 'lazy' ? 0.9 : 1) * (1 + (MORALE.growth * (moraleOf(p) - MORALE.base)) / 40) * (p.spark ? 1 + MEET.spark : 1);
};
export const matchLearning = (p: Player) => (traitOf(p) === 'genius' ? 1.5 : 1);
export const staminaCost = (p: Player) => (traitOf(p) === 'ironman' ? 0.8 : 1);
export const injuryRisk = (p: Player) => (traitOf(p) === 'ironman' ? 0.5 : 1);

// ---------- 면담 (감독과 선수 한 명) ----------
// 선수 카드에서 한 명을 불러 이야기한다. 한 주에 perWeek번, 같은 선수는 gap일에 한 번.
// 사기가 오르내리고, 잘 들은 선수는 다음 훈련 몇 번 동안 성장이 spark만큼 오른다(의욕).
// 칭찬은 사기가 높을수록 덜 듣는다 (날마다 칭찬해 사기를 늘 최고로 두지 못하게).
// 5년 커리어 4개의 1년차, 한 주 두 번 성격에 맞게 면담하면 선수 성장(능력치 합) +3%, 칭찬만 하면 +2%에 평균 사기 58 → 63
export const MEET = { perWeek: 2, week: 7, gap: 14, spark: 0.25, keep: 40, low: 45 };

export const MEETINGS: Record<MeetKey, { label: string; say: string; hint: string }> = {
  praise: { label: '칭찬한다', say: '"요즘 잘하고 있다."', hint: '사기가 오릅니다. 사기가 낮은 선수에게 가장 잘 듣고, 이미 높으면 덜 듣습니다.' },
  expect: { label: '기대를 건넨다', say: '"너에게 거는 기대가 크다."', hint: '노력파·승부사·리더·천재형은 의욕이 붙어 다음 훈련 몇 번 동안 더 자랍니다. 게으른 선수는 부담스러워합니다.' },
  warn: { label: '따끔하게 말한다', say: '"이대로는 안 된다."', hint: '사기는 조금 떨어지지만 정신을 차려 더 자랍니다. 게으른 선수에게 특히 잘 듣고, 기분파나 사기가 바닥인 선수는 마음을 닫습니다.' },
};

const meetDay = (state: Career, m: { year: number; day: number }) => (m.year === state.year ? state.dayIndex - m.day : Infinity);
// 이번 주(최근 7일) 남은 면담 횟수
export const meetingsLeft = (state: Career) => MEET.perWeek - (state.meetings ?? []).filter((m) => meetDay(state, m) < MEET.week).length;
// 이 선수와 지금 면담할 수 없으면 그 이유 (할 수 있으면 null)
export function meetBlock(state: Career, p: Player): string | null {
  if (state.finished) return '임기가 끝났습니다.';
  if (state.event) return '오늘의 결정을 먼저 내려 주세요.';
  const last = (state.meetings ?? []).find((m) => m.id === p.id && meetDay(state, m) < MEET.gap);
  if (last) return `${MEET.gap - meetDay(state, last)}일 뒤에 다시 면담할 수 있습니다.`;
  if (meetingsLeft(state) <= 0) return `이번 주 면담(${MEET.perWeek}번)을 다 했습니다. 며칠 뒤에 다시 할 수 있습니다.`;
  return null;
}

// 면담: 사기와 의욕을 바꾸고 결과 문장을 남긴다. 할 수 없으면 null
export function meetPlayer(state: Career, team: Team, p: Player, kind: MeetKey): string | null {
  if (meetBlock(state, p)) return null;
  const t = traitOf(p);
  const before = moraleOf(p);
  const low = before < MEET.low;
  const room = clamp((90 - before) / 30, 0.2, 1); // 사기가 높을수록 칭찬이 덜 듣는다
  const rank = team.players.indexOf(p);
  const benchedSenior = p.year === 3 && rank >= 5;
  const name = (a: string, b: string) => josa(p.name, a, b);
  let delta = 0;
  let spark = 0;
  let line = '';
  if (kind === 'praise') {
    delta = 6 * room + (low ? 3 : 0);
    line = low ? `${name('이', '가')} 오랜만에 웃었습니다.` : room < 0.5 ? `${name('은', '는')} 이미 들떠 있어 별 감흥이 없습니다.` : `${name('이', '가')} 쑥스러운 듯 고개를 숙였습니다.`;
  } else if (kind === 'expect') {
    if (t === 'lazy') { delta = -2; line = `${name('은', '는')} 부담스러운 얼굴로 대답을 얼버무렸습니다.`; }
    else if (t === 'worker' || t === 'clutch' || t === 'leader' || t === 'genius') { delta = 3; spark = 5; line = `${name('의', '의')} 눈빛이 달라졌습니다. 훈련에 한층 열을 올립니다.`; }
    else { delta = t === 'moody' ? 3 : 2; spark = 3; line = `${name('이', '가')} 각오를 다졌습니다.`; }
    if (benchedSenior && t !== 'lazy') { delta += 4; line += ' 마지막 해에 기회를 기다리던 참이었습니다.'; }
  } else {
    if (low || t === 'moody') { delta = t === 'moody' ? -5 : -4; line = `${name('은', '는')} 마음을 닫았습니다. 훈련에도 힘이 빠졌습니다.`; }
    else if (t === 'lazy') { delta = -2; spark = 6; line = `${name('이', '가')} 정신이 번쩍 든 얼굴입니다. 훈련에 빠짐없이 나옵니다.`; }
    else if (t === 'worker') { delta = -1; spark = 4; line = `${name('은', '는')} 묵묵히 고개를 끄덕이고 남아서 훈련했습니다.`; }
    else { delta = -3; spark = 3; line = `${name('은', '는')} 입술을 깨물었습니다. 오기가 생긴 눈치입니다.`; }
  }
  addMorale(p, delta);
  if (spark) p.spark = Math.max(p.spark ?? 0, spark);
  const diff = Math.round(moraleOf(p) - before);
  const text = `${MEETINGS[kind].say} ${line} 사기 ${diff >= 0 ? '+' : ''}${diff}${spark ? ` · 다음 훈련 ${spark}번 성장 +${Math.round(MEET.spark * 100)}%` : ''}`;
  state.meetings = [{ id: p.id, name: p.name, year: state.year, day: state.dayIndex, kind, text }, ...(state.meetings ?? [])].slice(0, MEET.keep);
  return text;
}

// ---------- 사기의 변화 (내 학교) ----------

export function moraleAfterTraining(team: Team, program: string, intensity: string) {
  for (const p of team.players) {
    if (p.injuredDays) continue;
    const t = traitOf(p);
    if (p.spark && program !== 'rest' && program !== 'scout') p.spark--; // 면담으로 붙은 의욕은 훈련을 할 때마다 줄어든다
    if (program === 'rest') addMorale(p, MORALE.rest);
    else if (program === 'scout') continue;
    else if (intensity === 'hard') addMorale(p, t === 'worker' ? 0 : t === 'lazy' ? MORALE.hard * 2 : MORALE.hard);
    else if (intensity === 'light') addMorale(p, MORALE.light);
  }
}

// ---------- 주장 ----------
// 주장이 선발로 뛰면 진 경기의 사기 하락이 줄고(calm, 리더 성격 선발이 있으면 그쪽의 절반이 먼저다),
// 날마다 주장의 기분이 부원들에게 번진다(spread: 주장의 사기가 보통보다 높은 만큼 오르고 낮은 만큼 내린다. 팀은 주장 쪽으로 1/4쯤 끌린다).
// 감독이 주장을 바꾸면 물러나는 주장은 서운해하고(change) 새 주장은 기뻐한다. 한 번 바꾸면 gap일 동안 다시 바꿀 수 없다
export const CAPTAIN = { calm: 0.75, spread: 0.01, change: 8, gap: 28 };
export const captainOf = (state: Career) => state.teams[state.userTeamId]?.players.find((p) => p.id === state.captain) ?? null;
// 주장이 없으면(새 게임·졸업) 부원들이 정한다: 리더 성격, 학년, 실력 순. 새로 정했으면 그 선수를 돌려준다
export function ensureCaptain(state: Career): Player | null {
  if (captainOf(state)) return null;
  const team = state.teams[state.userTeamId];
  const pick = [...(team?.players ?? [])].sort((a, b) =>
    Number(traitOf(b) === 'leader') - Number(traitOf(a) === 'leader') || b.year - a.year || overall(b) - overall(a))[0];
  if (!pick) return null;
  state.captain = pick.id;
  delete state.captainSince;
  return pick;
}
// 주장을 바꿀 수 없는 이유 (바꿀 수 있으면 null)
export function captainBlock(state: Career, p: Player): string | null {
  if (state.captain === p.id) return '이미 주장입니다.';
  const since = state.captainSince;
  if (since && since.year === state.year && state.dayIndex - since.day < CAPTAIN.gap) return `${CAPTAIN.gap - (state.dayIndex - since.day)}일 뒤에 다시 바꿀 수 있습니다.`;
  return null;
}
// 사건에서 정할 때는 사건이 사기를 따로 움직이므로 여기서는 주장만 바꾼다
export function setCaptain(state: Career, p: Player) {
  state.captain = p.id;
  state.captainSince = { year: state.year, day: state.dayIndex };
}
export function appointCaptain(state: Career, p: Player) {
  if (captainBlock(state, p)) return false;
  const old = captainOf(state);
  if (old) addMorale(old, -CAPTAIN.change);
  addMorale(p, CAPTAIN.change);
  setCaptain(state, p);
  return true;
}

// minutes: 선수 id -> 뛴 시간(초). gap = 상대 전력 - 우리 전력. captainId: 주장 (선발이면 진 경기의 사기 하락이 준다)
export function moraleAfterMatch(team: Team, minutes: Record<string, number>, won: boolean, official: boolean, gap: number, captainId?: string) {
  const mult = official ? MORALE.officialMult : 1;
  const leader = team.players.slice(0, 5).some((p) => traitOf(p) === 'leader');
  const captainStarts = !!captainId && team.players.slice(0, 5).some((p) => p.id === captainId);
  // 기대와 견준 결과만 사기를 움직인다: 이길 만한 상대를 이긴 것, 질 만한 상대에게 진 것은 거의 영향이 없고,
  // 강한 상대를 잡으면 두 배로 오르고 약한 상대에게 지면 두 배로 떨어진다.
  // (승패를 그대로 반영하면 강팀은 늘 사기가 최고라 가만히 있어도 더 강해지고, 약팀은 지면서 더 약해진다)
  const surprise = clamp(gap / MORALE.expectGap, -1, 1); // +1: 훨씬 강한 상대, -1: 훨씬 약한 상대
  let result = (won ? MORALE.win * (1 + surprise) : MORALE.loss * (1 - surprise)) * mult;
  if (!won) result *= leader ? 0.5 : captainStarts ? CAPTAIN.calm : 1;
  for (const p of team.players) {
    if (p.injuredDays) continue;
    const sec = minutes[p.id] ?? 0;
    addMorale(p, result);
    if (sec >= 600) addMorale(p, MORALE.played);
    else if (official && sec === 0) addMorale(p, p.year >= 3 ? MORALE.benchedSenior : MORALE.benched);
  }
}

export function moraleOvernight(team: Team, captainId?: string) {
  for (const p of team.players) p.morale = moraleOf(p) + (MORALE.base - moraleOf(p)) * MORALE.drift;
  // 주장의 기분이 부원들에게 번진다 (다쳐서 쉬는 주장은 빼고)
  const cap = team.players.find((p) => p.id === captainId && !p.injuredDays);
  if (!cap) return;
  const push = (moraleOf(cap) - MORALE.base) * CAPTAIN.spread;
  for (const p of team.players) if (p !== cap) addMorale(p, push);
}

// ---------- 사건 ----------

interface EventCtx { state: Career; team: Team; a: Player; b: Player | null; rng: Rng; out: string[] }
// 사건을 고를 때 보는 오늘의 사정. nextOfficial·readRepeats는 season.ts가 넘겨준다
export interface EventHints {
  nextOfficial: number | null; // 다음 공식전까지 남은 날 (상대가 정해졌을 때만)
  readRepeats: number; // 최근 공식전에서 지금 전술을 쓴 횟수
}
interface Situation extends EventHints {
  state: Career;
  day: CalendarDay;
  tomorrow?: CalendarDay;
  streak: number; // 올해 공식전 연승(+)·연패(-)
}
type Label = string | ((a: Player, b: Player | null) => string);
interface EventDef {
  from: string;
  title: (a: Player, b: Player | null) => string;
  body: (a: Player, b: Player | null) => string[];
  // 이 사건의 주인공이 될 수 있는 선수 (b가 필요한 사건은 pickB도 준다)
  pickA: (team: Team, s: Situation) => Player[];
  pickB?: (team: Team, a: Player) => Player[];
  // 오늘 이 사건이 뽑힐 무게 (없으면 1, 0이면 생기지 않는다). 시기·상황에 맞는 사건은 무겁게 둔다
  weight?: (s: Situation) => number;
  oncePerYear?: boolean;
  options: { label: Label; hint: string; apply: (c: EventCtx) => void }[];
}

const healthy = (team: Team) => team.players.filter((p) => !p.injuredDays);
const starters = (team: Team) => healthy(team).filter((p) => team.players.indexOf(p) < 5);
const bench = (team: Team) => healthy(team).filter((p) => team.players.indexOf(p) >= 5);
const everyone = (c: EventCtx, f: (p: Player) => void) => healthy(c.team).forEach(f);
const cond = (p: Player, d: number) => { p.condition = clamp(p.condition + d, 0, 100); };
const trust = (c: EventCtx, d: number) => { c.state.trust = clamp((c.state.trust ?? 50) + d, 0, 100); };
// 능력치 성장: 그 자리에서 amount만큼의 성장량을 쌓는다 (1이면 능력치 1)
function grow(c: EventCtx, p: Player, keys: RatingKey[], amount: number) {
  const up: string[] = [];
  for (const k of keys) {
    p.progress[k] = (p.progress[k] ?? 0) + amount;
    while (p.progress[k]! >= 1 && p.ratings[k] < 99) { p.progress[k]! -= 1; p.ratings[k]++; up.push(k); }
  }
  if (up.length) c.out.push(`${p.name}의 능력치가 올랐습니다 (${up.length}건).`);
}
// 모두에게 조금씩 (선수마다 문장을 남기지 않는다)
const growAll = (c: EventCtx, keys: RatingKey[], amount: number) => everyone(c, (p) => grow({ ...c, out: [] }, p, keys, amount));
const ledBy = (team: Team) => starters(team).some((p) => traitOf(p) === 'leader');
const best = (ps: Player[]) => [...ps].sort((x, y) => overall(y) - overall(x));
const weakest = (p: Player, keys: RatingKey[]) => [...keys].sort((x, y) => p.ratings[x] - p.ratings[y]).slice(0, 2);
const SKILLS: RatingKey[] = ['ins', 'dnk', 'ft', 'mid', 'tp', 'oiq', 'diq', 'mdf', 'tdf', 'drb', 'pss', 'reb'];

const EVENTS: Record<EventKey, EventDef> = {
  benchTalk: {
    from: '선수 면담',
    title: (a) => `${a.name}의 면담 요청`,
    body: (a) => [`${a.name}(${a.year}학년)이 찾아왔습니다. "감독님, 저도 경기에 나가고 싶습니다. 요즘 통 기회가 없어서요."`],
    pickA: (team) => bench(team).filter((p) => moraleOf(p) < 62),
    options: [
      { label: '다음 경기에서 10분 이상 뛰게 해 주겠다고 약속한다', hint: '사기가 오릅니다. 다음 경기에서 10분 이상 뛰게 하면 더 오르고, 어기면 크게 실망합니다 (다쳐서 못 뛰면 그다음 경기로 미룹니다).', apply: (c) => {
        addMorale(c.a, 8);
        c.state.promises = [...(c.state.promises ?? []).filter((pr) => !(pr.kind === 'minutes' && pr.playerId === c.a.id)), { kind: 'minutes', playerId: c.a.id, year: c.state.year }];
        c.out.push(`${c.a.name}의 표정이 밝아졌습니다. 다음 경기에서 10분 이상 뛰게 해야 합니다 (홈 화면의 '감독의 약속').`);
      } },
      { label: '훈련에서 실력으로 증명하라고 한다', hint: '노력파·승부사에게는 자극이 되지만, 다른 선수는 상처받을 수 있습니다.', apply: (c) => {
        const t = traitOf(c.a);
        if (t === 'worker' || t === 'clutch') { addMorale(c.a, 6); grow(c, c.a, weakest(c.a, SKILLS), 0.8); c.out.push(`${josa(c.a.name, '이', '가')} 이를 악물고 훈련에 매달립니다.`); }
        else { addMorale(c.a, -7); c.out.push(`${josa(c.a.name, '은', '는')} 말없이 고개를 숙이고 나갔습니다.`); }
      } },
      { label: '팀 사정을 차분히 설명한다', hint: '무난합니다.', apply: (c) => { addMorale(c.a, 3); c.out.push(`${josa(c.a.name, '은', '는')} 수긍하고 돌아갔습니다.`); } },
    ],
  },
  nightPractice: {
    from: '체육관',
    title: (a) => `${a.name}의 야간 개인 연습`,
    body: (a) => [`훈련이 끝난 뒤에도 ${josa(a.name, '이', '가')} 체육관에 남아 혼자 슛을 던지고 있습니다. 내일도 훈련이 있는데 몸이 버틸지 걱정입니다.`],
    pickA: (team) => healthy(team).filter((p) => p.condition >= 60),
    options: [
      { label: '체육관 열쇠를 맡긴다', hint: '능력치가 오르지만 컨디션이 떨어집니다.', apply: (c) => { grow(c, c.a, ['mid', 'tp', 'ft'], traitOf(c.a) === 'worker' ? 1.3 : 0.9); cond(c.a, -12); addMorale(c.a, 4); } },
      { label: '옆에서 폼을 봐 준다', hint: '약한 능력치가 조금 오르고 사기도 오릅니다. 컨디션 소모는 적습니다.', apply: (c) => { grow(c, c.a, weakest(c.a, SKILLS), 0.6); cond(c.a, -5); addMorale(c.a, 6); } },
      { label: '몸이 먼저라며 돌려보낸다', hint: '컨디션을 지킵니다. 노력파는 아쉬워합니다.', apply: (c) => { cond(c.a, 6); addMorale(c.a, traitOf(c.a) === 'worker' ? -5 : -1); c.out.push(`${josa(c.a.name, '은', '는')} 아쉬운 얼굴로 공을 내려놓았습니다.`); } },
    ],
  },
  quarrel: {
    from: '주장',
    title: (a, b) => `${josa(a.name, '과', '와')} ${b!.name}의 다툼`,
    body: (a, b) => [`연습 중에 ${josa(a.name, '과', '와')} ${josa(b!.name, '이', '가')} 패스 문제로 언성을 높였습니다. 다른 부원들이 눈치를 보고 있습니다.`],
    pickA: (team) => starters(team),
    pickB: (team, a) => starters(team).filter((p) => p !== a),
    options: [
      { label: '둘을 불러 끝까지 이야기하게 한다', hint: '둘 다 풀립니다. 주전에 리더가 있으면 효과가 큽니다.', apply: (c) => {
        const led = starters(c.team).some((p) => traitOf(p) === 'leader');
        addMorale(c.a, led ? 8 : 4); addMorale(c.b!, led ? 8 : 4);
        c.out.push(led ? '주장이 나서서 둘을 화해시켰습니다. 팀 분위기가 오히려 좋아졌습니다.' : '어색하지만 일단 악수는 했습니다.');
      } },
      { label: '연습으로 풀라며 1대1을 시킨다', hint: '둘 다 능력치가 조금 오르지만 지칩니다. 기분파가 끼어 있으면 감정이 남습니다.', apply: (c) => {
        for (const p of [c.a, c.b!]) { grow(c, p, ['drb', 'diq'], 0.6); cond(p, -8); addMorale(p, traitOf(p) === 'moody' ? -4 : 2); }
        c.out.push('둘은 땀범벅이 될 때까지 맞붙었습니다.');
      } },
      { label: '모른 척한다', hint: '시간이 해결해 주길 기다립니다.', apply: (c) => { addMorale(c.a, -4); addMorale(c.b!, -4); everyone(c, (p) => addMorale(p, -1)); c.out.push('며칠 동안 연습 분위기가 서먹했습니다.'); } },
    ],
  },
  exam: {
    from: '교무실',
    title: () => '시험이 코앞입니다',
    body: () => ['담임 선생님들이 농구부 성적을 걱정하고 있습니다. 낙제점을 받으면 보충 수업으로 훈련에 빠져야 할 수도 있습니다.'],
    pickA: (team) => healthy(team),
    weight: (s) => (/훈련$/.test(s.day.phase) && !s.day.camp ? 2 : 0), // 시험은 대회 사이의 훈련 기간에만
    options: [
      { label: '오늘은 훈련을 쉬고 다 같이 공부한다', hint: '오늘 훈련이 휴식으로 바뀝니다. 교장의 신임과 사기가 오릅니다.', apply: (c) => { c.state.forcedRest = true; trust(c, 3); everyone(c, (p) => addMorale(p, 2)); c.out.push('체육관 대신 교실에 모여 문제집을 풀었습니다. 교장이 흐뭇해합니다.'); } },
      { label: '훈련은 그대로, 공부는 각자 알아서', hint: '훈련은 지키지만, 낙제자가 나오면 며칠 빠집니다.', apply: (c) => {
        if (c.rng.chance(0.4)) { const days = c.rng.int(2, 3); c.a.injuredDays = Math.max(c.a.injuredDays, days); trust(c, -3); c.out.push(`${josa(c.a.name, '이', '가')} 낙제점을 받아 ${days}일 동안 보충 수업을 받습니다. 그동안 훈련과 경기에 나올 수 없습니다.`); }
        else c.out.push('다행히 낙제자는 없었습니다.');
      } },
    ],
  },
  alumni: {
    from: '졸업생',
    title: () => '졸업한 선배의 방문',
    body: () => ['대학에서 뛰고 있는 졸업생이 체육관에 들렀습니다. 후배들에게 뭐든 도와주고 싶다고 합니다.'],
    pickA: (team) => healthy(team),
    options: [
      { label: '같이 뛰며 한 수 가르쳐 달라고 한다', hint: '전원의 공격·수비 이해가 오르고 조금 지칩니다.', apply: (c) => { everyone(c, (p) => { grow({ ...c, out: [] }, p, ['oiq', 'diq'], 0.5); cond(p, -5); }); c.out.push('대학 무대의 속도를 직접 겪었습니다. 전원의 공격·수비 이해가 조금씩 늘었습니다.'); } },
      { label: '선배의 경험담을 들려 달라고 한다', hint: '전원의 사기가 오릅니다.', apply: (c) => { everyone(c, (p) => addMorale(p, 5)); c.out.push('전국 대회 이야기에 부원들의 눈이 반짝였습니다.'); } },
    ],
  },
  slump: {
    from: '코치진',
    title: (a) => `${a.name}의 슬럼프`,
    body: (a) => [`${josa(a.name, '이', '가')} 요즘 연습에서 슛이 통 들어가지 않습니다. 본인도 초조해하는 기색입니다.`],
    pickA: (team) => starters(team),
    options: [
      { label: '될 때까지 특훈을 시킨다', hint: '성공하면 슬럼프를 털고 능력치도 오릅니다. 실패하면 더 깊이 빠집니다. 지칩니다.', apply: (c) => {
        cond(c.a, -12);
        if (c.rng.chance(traitOf(c.a) === 'worker' ? 0.8 : 0.55)) { addMorale(c.a, 10); grow(c, c.a, ['mid', 'tp'], 0.8); c.out.push(`${josa(c.a.name, '이', '가')} 감을 되찾았습니다.`); }
        else { addMorale(c.a, -8); c.out.push(`${josa(c.a.name, '은', '는')} 끝내 감을 찾지 못하고 체육관을 나섰습니다.`); }
      } },
      { label: '하루 쉬게 한다', hint: '컨디션과 사기가 회복됩니다.', apply: (c) => { cond(c.a, 15); addMorale(c.a, 5); c.out.push(`${josa(c.a.name, '은', '는')} 하루 푹 쉬고 돌아왔습니다.`); } },
      { label: '믿는다는 말만 건넨다', hint: '대부분에게는 힘이 되지만, 기분파는 방치로 느낍니다.', apply: (c) => { const moody = traitOf(c.a) === 'moody'; c.a.morale = clamp(moraleOf(c.a) + (moody ? -6 : 4), 0, 100); c.out.push(moody ? `${josa(c.a.name, '은', '는')} 건성으로 대답했습니다.` : `${josa(c.a.name, '이', '가')} 고개를 끄덕였습니다.`); } },
    ],
  },
  rookie: {
    from: '코치진',
    title: (a) => `신입생 ${a.name}의 적응`,
    body: (a) => [`1학년 ${josa(a.name, '이', '가')} 고교 훈련 강도에 좀처럼 적응하지 못하고 있습니다.`],
    pickA: (team) => healthy(team).filter((p) => p.year === 1 && overall(p) < 55), // 이미 잘하는 신입생은 적응을 걱정할 일이 없다
    options: [
      { label: '3학년 선배를 멘토로 붙인다', hint: '신입생의 사기와 이해도가 오릅니다.', apply: (c) => { addMorale(c.a, 7); grow(c, c.a, ['oiq', 'diq'], 0.7); c.out.push(`선배가 ${josa(c.a.name, '을', '를')} 살뜰히 챙기기 시작했습니다.`); } },
      { label: '기초 체력부터 다시 시킨다', hint: '체력 능력치가 오르지만 지칩니다. 게으른 선수는 반발합니다.', apply: (c) => { grow(c, c.a, ['end', 'str', 'spd'], 0.7); cond(c.a, -10); addMorale(c.a, traitOf(c.a) === 'lazy' ? -8 : -1); } },
      { label: '알아서 적응하게 둔다', hint: '아무 일도 일어나지 않을 수 있습니다.', apply: (c) => { addMorale(c.a, c.rng.chance(0.5) ? -4 : 2); c.out.push(`${josa(c.a.name, '은', '는')} 혼자서 방법을 찾고 있습니다.`); } },
    ],
  },
  friendly: {
    from: '타 학교 감독',
    title: () => '연습 경기 제안',
    body: () => ['다른 학교 감독에게서 전화가 왔습니다. 내일 연습 경기를 하자고 합니다. 일정이 비는 기간에 실전 감각을 유지할 기회입니다.'],
    pickA: (team) => healthy(team),
    // 내일이 훈련일이어야 하고, 공식전 직전이나 3학년이 은퇴한 뒤(올해 경기를 더 잡지 않는다)에는 생기지 않는다
    weight: (s) => (s.tomorrow?.type === 'training' && !s.tomorrow.start && !s.state.retired && !(s.nextOfficial != null && s.nextOfficial <= 2) ? 1 : 0),
    options: [
      { label: '현 내 강호를 불러 달라고 한다', hint: '내일이 연습 경기가 됩니다. 강한 상대일수록 경기 경험이 많이 쌓입니다.', apply: (c) => bookFriendly(c, true) },
      { label: '비슷한 수준의 학교와 한다', hint: '내일이 연습 경기가 됩니다. 이기면 사기가 오릅니다.', apply: (c) => bookFriendly(c, false) },
      { label: '훈련 일정을 지키겠다고 거절한다', hint: '일정은 그대로입니다.', apply: (c) => { c.out.push('정중히 거절했습니다.'); } },
    ],
  },
  ache: {
    from: '의료진',
    title: (a) => `${a.name}의 무릎이 좋지 않습니다`,
    body: (a) => [`${josa(a.name, '이', '가')} 훈련 중에 무릎을 자꾸 만집니다. 큰 부상은 아니지만 무리하면 탈이 날 수 있다고 합니다.`],
    pickA: (team) => healthy(team).filter((p) => p.condition < 80),
    options: [
      { label: '이틀 쉬게 한다', hint: '이틀 동안 훈련과 경기에 빠지고 컨디션을 회복합니다.', apply: (c) => { c.a.injuredDays = Math.max(c.a.injuredDays, 2); cond(c.a, 20); c.out.push(`${josa(c.a.name, '은', '는')} 이틀 동안 치료에 전념합니다.`); } },
      { label: '테이핑을 하고 계속 뛰게 한다', hint: '훈련을 이어 가지만, 30% 확률로 4~8일 부상을 입습니다.', apply: (c) => {
        if (c.rng.chance(traitOf(c.a) === 'ironman' ? 0.12 : 0.3)) { c.a.injuredDays = c.rng.int(4, 8); addMorale(c.a, -5); c.out.push(`${josa(c.a.name, '이', '가')} 결국 무릎을 다쳤습니다. ${c.a.injuredDays}일 결장합니다.`); }
        else { addMorale(c.a, 2); c.out.push(`${josa(c.a.name, '은', '는')} 별 탈 없이 훈련을 마쳤습니다.`); }
      } },
    ],
  },
  late: {
    from: '주장',
    title: (a) => `${a.name}의 무단 지각`,
    body: (a) => [`${josa(a.name, '이', '가')} 오늘도 훈련에 늦었습니다. 이번 주에만 세 번째입니다.`],
    pickA: (team) => { const lazy = healthy(team).filter((p) => traitOf(p) === 'lazy'); return lazy.length ? lazy : healthy(team).filter((p) => moraleOf(p) < 50); },
    options: [
      { label: '오늘 훈련에서 빼고 체육관 청소를 시킨다', hint: '본인의 사기는 떨어지지만 팀의 기강이 섭니다.', apply: (c) => { addMorale(c.a, -8); everyone(c, (p) => { if (p !== c.a) addMorale(p, 2); }); c.out.push('부원들이 훈련에 임하는 태도가 달라졌습니다.'); } },
      { label: '따로 불러 사정을 듣는다', hint: '사기가 오릅니다. 다만 다른 부원들이 봐준다고 느낄 수 있습니다.', apply: (c) => { addMorale(c.a, 6); everyone(c, (p) => { if (p !== c.a) addMorale(p, -1); }); c.out.push(`${josa(c.a.name, '은', '는')} 다시는 늦지 않겠다고 약속했습니다.`); } },
      { label: '눈감아 준다', hint: '당장은 조용하지만 기강이 흐트러집니다.', apply: (c) => { everyone(c, (p) => { if (p !== c.a) addMorale(p, -3); }); c.out.push('부원들 사이에서 불만이 나오고 있습니다.'); } },
    ],
  },
  // ---------- 시기·상황에 맞춰 생기는 사건 ----------
  nerves: {
    from: '코치진',
    title: (a) => `${a.name}의 대회 전 긴장`,
    body: (a) => [`공식전을 앞두고 ${a.year}학년 ${josa(a.name, '이', '가')} 슛 연습에서 실수를 연발합니다. 손이 굳어 있습니다.`],
    pickA: (team) => starters(team).filter((p) => p.year <= 2 && traitOf(p) !== 'clutch'),
    weight: (s) => (s.nextOfficial != null && s.nextOfficial >= 1 && s.nextOfficial <= 2 ? 4 : 0),
    options: [
      { label: '3학년 선배와 짝을 지어 슛을 던지게 한다', hint: '사기가 오릅니다. 주전에 리더가 있으면 효과가 큽니다.', apply: (c) => { const led = ledBy(c.team); addMorale(c.a, led ? 10 : 6); c.out.push(led ? `주장이 ${josa(c.a.name, '을', '를')} 붙잡고 끝까지 패스를 넣어 줬습니다.` : `${josa(c.a.name, '은', '는')} 조금씩 감을 찾았습니다.`); } },
      { label: '일찍 들여보내 푹 쉬게 한다', hint: '컨디션이 오르고 사기도 조금 오릅니다.', apply: (c) => { cond(c.a, 12); addMorale(c.a, 3); c.out.push(`${josa(c.a.name, '은', '는')} 일찍 집에 갔습니다.`); } },
      { label: '긴장도 실력이라며 그대로 둔다', hint: '천재형·노력파는 스스로 이겨 내지만, 다른 선수는 더 굳을 수 있습니다.', apply: (c) => {
        const t = traitOf(c.a);
        const ok = t === 'genius' || t === 'worker' || (t !== 'moody' && c.rng.chance(0.5));
        addMorale(c.a, ok ? 5 : -6);
        c.out.push(ok ? `${josa(c.a.name, '은', '는')} 스스로 긴장을 털어 냈습니다.` : `${josa(c.a.name, '은', '는')} 끝내 굳은 얼굴로 체육관을 나갔습니다.`);
      } },
    ],
  },
  losing: {
    from: '주장',
    title: () => '연패의 그늘',
    body: (a) => [`공식전에서 내리 졌습니다. 체육관에서 웃음소리가 사라졌고, ${josa(a.name, '은', '는')} 혼자 남아 말없이 공만 튀기고 있습니다.`],
    pickA: (team) => best(starters(team)).slice(0, 1),
    weight: (s) => (s.streak <= -MORALE.eventStreak ? 5 : 0),
    options: [
      { label: '다 같이 라면을 먹으러 간다', hint: '전원의 사기가 오릅니다.', apply: (c) => { everyone(c, (p) => addMorale(p, 6)); c.out.push('감독이 한턱냈습니다. 오랜만에 웃음이 터졌습니다.'); } },
      { label: '진 경기를 함께 돌려 본다', hint: '전원의 공격·수비 이해가 조금 오릅니다. 리더가 있으면 분위기도 풀립니다.', apply: (c) => { growAll(c, ['oiq', 'diq'], 0.4); if (ledBy(c.team)) everyone(c, (p) => addMorale(p, 3)); c.out.push('어디서 무너졌는지 하나씩 짚었습니다.'); } },
      { label: '지옥 훈련으로 털어 낸다', hint: '전원이 지치고 약한 능력치가 조금 오릅니다. 노력파는 불타오르고 게으른 선수는 반발합니다.', apply: (c) => {
        everyone(c, (p) => { grow({ ...c, out: [] }, p, weakest(p, SKILLS), 0.5); cond(p, -10); const t = traitOf(p); addMorale(p, t === 'worker' ? 4 : t === 'lazy' ? -6 : -1); });
        c.out.push('다들 바닥에 드러누울 때까지 뛰었습니다.');
      } },
    ],
  },
  newspaper: {
    from: '지역 신문',
    title: () => '지역 신문의 취재 요청',
    body: (a) => [`연승 중인 농구부를 지역 신문 기자가 찾아왔습니다. 에이스 ${a.name}의 인터뷰를 원합니다.`],
    pickA: (team) => best(starters(team)).slice(0, 1),
    weight: (s) => (s.streak >= MORALE.eventStreak ? 4 : 0),
    options: [
      { label: (a) => `${a.name} 단독 인터뷰를 허락한다`, hint: '에이스의 사기와 교장의 신임이 오르지만, 다른 부원들은 조금 서운해합니다.', apply: (c) => { addMorale(c.a, 10); everyone(c, (p) => { if (p !== c.a) addMorale(p, -1); }); trust(c, 3); c.out.push(`다음 날 신문에 ${c.a.name}의 사진이 크게 실렸습니다.`); } },
      { label: '팀 사진과 함께 실어 달라고 한다', hint: '전원의 사기와 교장의 신임이 조금 오릅니다.', apply: (c) => { everyone(c, (p) => addMorale(p, 3)); trust(c, 2); c.out.push('부원 모두가 나온 사진이 실렸습니다. 교내 게시판에도 붙었습니다.'); } },
      { label: '대회가 끝날 때까지 취재를 사양한다', hint: '들뜨지 않고 훈련에 집중합니다. 전원의 컨디션이 조금 오르고, 노력파·리더는 좋아합니다.', apply: (c) => { everyone(c, (p) => { cond(p, 3); const t = traitOf(p); if (t === 'worker' || t === 'leader') addMorale(p, 3); }); c.out.push('정중히 돌려보냈습니다. 체육관은 조용합니다.'); } },
    ],
  },
  comeback: {
    from: '의료진',
    title: (a) => `${a.name}의 복귀`,
    body: (a) => [`며칠 쉬었던 ${josa(a.name, '이', '가')} 내일부터 팀 훈련에 돌아옵니다. 몸이 근질근질하다며 벌써 공을 만지고 있습니다.`],
    pickA: (team) => team.players.filter((p) => p.injuredDays === 1),
    weight: () => 3,
    options: [
      { label: '처음 며칠은 가볍게 몸만 풀게 한다', hint: '컨디션이 오릅니다. 노력파는 답답해합니다.', apply: (c) => { cond(c.a, 15); if (traitOf(c.a) === 'worker') addMorale(c.a, -3); c.out.push(`${josa(c.a.name, '은', '는')} 천천히 몸을 끌어올리기로 했습니다.`); } },
      { label: '트레이너와 하체를 보강한다', hint: '힘·지구력이 오르지만 조금 지칩니다.', apply: (c) => { grow(c, c.a, ['str', 'end'], 0.7); cond(c.a, -6); } },
      { label: '바로 정상 훈련에 합류시킨다', hint: '사기가 오르지만, 15% 확률로 무리하다 다시 다칩니다 (강철 체력은 덜합니다).', apply: (c) => {
        if (c.rng.chance(traitOf(c.a) === 'ironman' ? 0.06 : 0.15)) { c.a.injuredDays = Math.max(c.a.injuredDays, c.rng.int(3, 6)); addMorale(c.a, -5); c.out.push(`${josa(c.a.name, '이', '가')} 첫날부터 무리하다 다시 다쳤습니다. ${c.a.injuredDays}일 더 쉽니다.`); }
        else { addMorale(c.a, 6); c.out.push(`${josa(c.a.name, '은', '는')} 펄펄 날았습니다.`); }
      } },
    ],
  },
  campNight: {
    from: '합숙소',
    title: () => '합숙의 밤',
    body: () => ['불을 끈 뒤에도 방마다 소곤거리는 소리가 들립니다. 다들 들떠서 잠들 기색이 없습니다.'],
    pickA: (team) => healthy(team),
    weight: (s) => (s.day.camp ? 4 : 0),
    options: [
      { label: '못 본 척 수다를 떨게 둔다', hint: '전원의 사기가 오르지만 조금 지칩니다.', apply: (c) => { everyone(c, (p) => { addMorale(p, 5); cond(p, -3); }); c.out.push('새벽까지 웃음소리가 그치지 않았습니다. 부원들이 한층 가까워졌습니다.'); } },
      { label: '불러 모아 전술 노트를 같이 정리한다', hint: '전원의 공격·수비 이해가 조금 오르고 조금 지칩니다.', apply: (c) => { growAll(c, ['oiq', 'diq'], 0.4); everyone(c, (p) => cond(p, -3)); c.out.push('작전판을 펴 놓고 밤늦게까지 이야기했습니다.'); } },
      { label: '불을 끄고 일찍 재운다', hint: '전원의 컨디션이 오릅니다.', apply: (c) => { everyone(c, (p) => cond(p, 8)); c.out.push('합숙소가 조용해졌습니다. 내일 훈련은 가볍겠습니다.'); } },
    ],
  },
  captain: {
    from: '부원들',
    title: () => '올해의 주장',
    body: (a, b) => [`새 시즌이 시작됐습니다. 부원들이 올해 주장을 누가 맡을지 감독의 결정을 기다리고 있습니다. 3학년 ${josa(a.name, '과', '와')} 에이스 ${josa(b!.name, '이', '가')} 거론됩니다.`],
    pickA: (team) => healthy(team).filter((p) => p.year >= 3),
    pickB: (team, a) => best(healthy(team).filter((p) => p !== a)).slice(0, 1),
    weight: (s) => (s.state.dayIndex < 14 ? 6 : 0),
    oncePerYear: true,
    options: [
      { label: (a) => `3학년 ${a.name}에게 맡긴다`, hint: '선배의 사기가 크게 오릅니다. 리더 성격이면 팀 전체도 오릅니다.', apply: (c) => { addMorale(c.a, 10); if (traitOf(c.a) === 'leader') everyone(c, (p) => addMorale(p, 3)); setCaptain(c.state, c.a); c.out.push(`${josa(c.a.name, '이', '가')} 주장 완장을 찼습니다.`); } },
      { label: (_a, b) => `에이스 ${b!.name}에게 맡긴다`, hint: '에이스의 사기가 오르지만 선배는 서운해합니다. 기분파 에이스는 부담을 느낍니다.', apply: (c) => { addMorale(c.b!, traitOf(c.b!) === 'moody' ? -2 : 8); addMorale(c.a, -6); setCaptain(c.state, c.b!); c.out.push(`${josa(c.b!.name, '이', '가')} 주장을 맡았습니다. ${josa(c.a.name, '은', '는')} 애써 웃었습니다.`); } },
      { label: '부원들의 투표에 맡긴다', hint: '전원의 사기가 조금 오릅니다.', apply: (c) => { everyone(c, (p) => addMorale(p, 3)); const w = c.rng.chance(0.5) ? c.a : c.b!; addMorale(w, 4); setCaptain(c.state, w); c.out.push(`투표 끝에 ${josa(w.name, '이', '가')} 주장으로 뽑혔습니다.`); } },
    ],
  },
  seniorLast: {
    from: '3학년',
    title: (a) => `${a.name}의 마지막 대회`,
    body: (a) => [`${a.name}에게는 고교 마지막 대회입니다. 훈련이 끝난 뒤 찾아와 "후회 없이 끝내고 싶습니다"라고 말합니다.`],
    pickA: (team) => healthy(team).filter((p) => p.year >= 3),
    weight: (s) => (!s.state.retired && (s.day.phase === '겨울 훈련' || s.day.phase === '윈터컵 현 예선') ? 5 : 0),
    oncePerYear: true,
    options: [
      { label: '남은 기간 개인 특훈을 붙여 준다', hint: '약한 능력치가 오르고 사기도 오르지만 지칩니다.', apply: (c) => { grow(c, c.a, weakest(c.a, SKILLS), 1); cond(c.a, -8); addMorale(c.a, 6); } },
      { label: '후배들 앞에서 각오를 말하게 한다', hint: '전원의 사기가 오릅니다. 리더 성격이면 효과가 큽니다.', apply: (c) => { const lead = traitOf(c.a) === 'leader'; everyone(c, (p) => addMorale(p, lead ? 5 : 3)); addMorale(c.a, 4); c.out.push('후배들이 숙연해졌습니다. 마지막 대회를 선배와 함께 치르겠다고 입을 모았습니다.'); } },
      { label: '마지막까지 주전 경쟁이라고 못 박는다', hint: '노력파·승부사에게는 자극이 되지만, 다른 선수는 서운해합니다.', apply: (c) => {
        const t = traitOf(c.a);
        if (t === 'worker' || t === 'clutch') { addMorale(c.a, 6); grow(c, c.a, weakest(c.a, SKILLS), 0.5); c.out.push(`${josa(c.a.name, '이', '가')} 눈빛을 바꿨습니다.`); }
        else { addMorale(c.a, -5); c.out.push(`${josa(c.a.name, '은', '는')} 서운한 얼굴로 돌아갔습니다.`); }
      } },
    ],
  },
  principal: {
    from: '교장실',
    title: () => '교장의 호출',
    body: () => ['교장이 감독을 불렀습니다. "올해 성적이 이대로라면 곤란합니다." 농구부를 바라보는 눈이 차갑습니다.'],
    pickA: (team) => healthy(team),
    weight: (s) => ((s.state.trust ?? 50) < 40 ? 3 : 0),
    options: [
      { label: '이번 대회에서 목표를 이루겠다고 약속한다', hint: '신임이 조금 회복되고 부원들은 부담을 느낍니다. 다음에 끝나는 대회에서 올해 목표 이상의 성적을 내면 신임이 크게 오르고, 못 내면 크게 깎입니다.', apply: (c) => {
        trust(c, 2); everyone(c, (p) => addMorale(p, -2));
        c.state.promises = [...(c.state.promises ?? []).filter((pr) => pr.kind !== 'results'), { kind: 'results', tier: c.state.goal?.tier ?? 2, year: c.state.year, skip: c.state.comp?.finish[c.state.userTeamId] ? c.state.comp.key : undefined }];
        c.out.push('교장은 "그 말, 기억해 두겠습니다"라고 했습니다. 다음에 끝나는 대회의 성적으로 판가름 납니다.');
      } },
      { label: '훈련 공개 행사를 연다', hint: '신임이 오르지만, 보여 주기식 훈련으로 전원이 조금 지칩니다.', apply: (c) => { trust(c, 6); everyone(c, (p) => cond(p, -5)); c.out.push('교장과 학부모들이 체육관을 찾았습니다. 박수가 나왔습니다.'); } },
      { label: '선수들이 크고 있다고 차분히 설명한다', hint: '교장이 납득하면 신임이 크게 오릅니다. 반반입니다.', apply: (c) => {
        if (c.rng.chance(0.5)) { trust(c, 7); c.out.push('교장이 고개를 끄덕였습니다. "그렇다면 조금 더 기다려 보지요."'); }
        else { trust(c, -2); c.out.push('교장은 "결과로 보여 주세요"라며 말을 잘랐습니다.'); }
      } },
    ],
  },
  support: {
    from: '후원회',
    title: () => '후원회의 지원 제안',
    body: () => ['요즘 농구부 이야기에 졸업생 후원회가 지원금을 모았습니다. 어디에 쓰면 좋을지 감독에게 묻습니다.'],
    pickA: (team) => healthy(team),
    weight: (s) => ((s.state.trust ?? 50) >= 70 ? 2 : 0),
    oncePerYear: true,
    options: [
      { label: '슈팅 머신을 들여놓는다', hint: '전원의 미들슛·3점슛·자유투가 조금 오릅니다.', apply: (c) => { growAll(c, ['mid', 'tp', 'ft'], 0.4); c.out.push('체육관 한쪽에 슈팅 머신이 들어왔습니다. 쉬는 시간마다 줄이 섭니다.'); } },
      { label: '웨이트 기구를 산다', hint: '전원의 힘·지구력이 조금 오릅니다.', apply: (c) => { growAll(c, ['str', 'end'], 0.5); c.out.push('웨이트실이 새 기구로 채워졌습니다.'); } },
      { label: '새 유니폼과 농구화를 맞춘다', hint: '전원의 사기가 크게 오릅니다.', apply: (c) => { everyone(c, (p) => addMorale(p, 8)); c.out.push('새 유니폼을 입은 부원들이 거울 앞을 떠나지 않습니다.'); } },
    ],
  },
  spy: {
    from: '매니저',
    title: () => '훈련을 엿보는 눈',
    body: () => ['체육관 2층 창문 너머로 다음 상대 학교의 교복이 보입니다. 우리 훈련을 지켜보며 뭔가 적고 있습니다.'],
    pickA: (team) => healthy(team),
    weight: (s) => (s.nextOfficial != null && s.nextOfficial <= 5 && s.readRepeats >= 2 ? 4 : 0),
    options: [
      { label: '문을 잠그고 비공개로 훈련한다', hint: '상대가 우리 전술을 덜 읽습니다 (최근 공식전 기록에서 지금 전술이 한 번 지워집니다).', apply: (c) => forgetTactic(c, 1) },
      { label: '일부러 다른 전술을 연습해 보여 준다', hint: '상대가 헷갈립니다 (지금 전술이 두 번 지워집니다). 훈련이 어수선해 전원이 조금 지칩니다.', apply: (c) => { forgetTactic(c, 2); everyone(c, (p) => cond(p, -4)); } },
      { label: '보든 말든 하던 대로 한다', hint: '아무 일도 없습니다. 주전에 리더가 있으면 부원들이 오히려 힘을 냅니다.', apply: (c) => { if (ledBy(c.team)) { everyone(c, (p) => addMorale(p, 2)); c.out.push('"볼 테면 보라지." 주장의 한마디에 분위기가 달아올랐습니다.'); } else c.out.push('상대는 한참 지켜보다 돌아갔습니다.'); } },
    ],
  },
  gymShare: {
    from: '체육부',
    title: () => '체육관을 나눠 써야 합니다',
    body: () => ['배구부가 대회를 앞두고 오늘 체육관을 절반 써야 한다고 합니다.'],
    pickA: (team) => healthy(team),
    options: [
      { label: '반쪽 코트에서 슛 훈련을 한다', hint: '전원의 미들슛·자유투가 조금 오릅니다.', apply: (c) => { growAll(c, ['mid', 'ft'], 0.3); c.out.push('좁은 코트에서 슛만 던졌습니다.'); } },
      { label: '운동장을 달리며 체력을 다진다', hint: '전원의 지구력·스피드가 조금 오르지만 지칩니다.', apply: (c) => { growAll(c, ['end', 'spd'], 0.4); everyone(c, (p) => cond(p, -6)); c.out.push('운동장을 몇 바퀴나 돌았는지 아무도 세지 않았습니다.'); } },
      { label: '오늘 훈련은 쉰다', hint: '오늘 훈련이 휴식으로 바뀝니다.', apply: (c) => { c.state.forcedRest = true; c.out.push('오늘은 체육관을 배구부에 내줬습니다.'); } },
    ],
  },
};

// 최근 공식전 기록에서 지금 전술을 times번 지운다 (상대가 덜 읽는다)
function forgetTactic(c: EventCtx, times: number) {
  const key = tacticKey(c.team.tactics);
  const log = [...(c.state.tacticLog ?? [])];
  let n = 0;
  for (let i = log.length - 1; i >= 0 && n < times; i--) if (log[i] === key) { log.splice(i, 1); n++; }
  c.state.tacticLog = log;
  c.out.push(n ? `상대가 지금 전술을 덜 읽게 됐습니다 (최근 공식전 ${n}경기분).` : '상대가 알아낸 것은 별로 없어 보입니다.');
}

// 올해 공식전의 최근 연승(+)·연패(-). 마지막 공식전이 엿새보다 오래됐으면 0
function officialStreak(state: Career) {
  const games = new Map<number, boolean>();
  for (const lines of Object.values(state.gameLog ?? {})) for (const g of lines) if (g.official && g.year === state.year) games.set(g.day, g.won);
  const days = [...games.keys()].sort((x, y) => y - x);
  if (!days.length || state.dayIndex + 1 - days[0] > 6) return 0;
  const won = games.get(days[0])!;
  let n = 0;
  for (const d of days) { if (games.get(d) !== won) break; n++; }
  return won ? n : -n;
}

// ---------- 감독의 약속 ----------
// 사건에서 한 약속은 기억해 두었다가 지켰는지 따진다.
//   출전 약속 (면담)  다음 경기에서 그 선수가 10분 이상 뛰면 지킨 것. 다쳐서 못 뛰었으면 그다음 경기로 미룬다
//   성적 약속 (교장)  다음에 끝나는 대회에서 올해 목표 등급 이상이면 지킨 것
// 대상 선수가 팀을 떠났거나 해가 바뀌면 조용히 없앤다.
export const PROMISE = {
  minutes: 600, // 출전 약속: 이만큼(초) 뛰어야 지킨 것
  kept: 6, broken: -14, // 출전 약속을 지켰을 때·어겼을 때 그 선수의 사기
  teamBroken: -1, // 어기면 다른 부원들도 감독의 말을 덜 믿는다
  trustKept: 6, trustBroken: -8, // 성적 약속
};
export interface PromiseOutcome { from: string; title: string; lines: string[]; kept: boolean }

// 경기가 끝난 뒤 출전 약속을 정산한다. minutes: 선수 id -> 뛴 시간(초)
export function settleMinutePromises(state: Career, team: Team, minutes: Record<string, number>): PromiseOutcome[] {
  const out: PromiseOutcome[] = [];
  state.promises = (state.promises ?? []).filter((pr) => {
    if (pr.kind !== 'minutes') return true;
    const p = team.players.find((x) => x.id === pr.playerId);
    if (!p) return false;
    const sec = minutes[p.id] ?? 0;
    if (sec >= PROMISE.minutes) {
      addMorale(p, PROMISE.kept);
      out.push({ from: '선수 면담', title: `${josa(p.name, '과', '와')}의 약속을 지켰습니다`, kept: true, lines: [`${josa(p.name, '이', '가')} ${Math.floor(sec / 60)}분을 뛰었습니다. 약속대로 기회를 줬습니다.`, `${p.name} 사기 +${PROMISE.kept}`] });
      return false;
    }
    if (sec === 0 && p.injuredDays) return true; // 다쳐서 못 뛰었다: 다음 경기로 미룬다
    addMorale(p, PROMISE.broken);
    for (const o of healthy(team)) if (o !== p) addMorale(o, PROMISE.teamBroken);
    out.push({ from: '선수 면담', title: `${josa(p.name, '과', '와')}의 약속을 어겼습니다`, kept: false, lines: [`${josa(p.name, '은', '는')} ${sec ? `${Math.floor(sec / 60)}분밖에` : '한 번도'} 뛰지 못했습니다. 기회를 주겠다던 약속이 지켜지지 않았습니다.`, `${p.name} 사기 ${PROMISE.broken} · 다른 부원들도 감독의 말을 덜 믿게 됐습니다`] });
    return false;
  });
  return out;
}

// 대회가 끝난 뒤 성적 약속을 정산한다. tier: 이번 대회에서 우리 학교의 성적 등급, goal: 약속한 목표의 이름
export function settleResultPromises(state: Career, key: CompetitionKey, tier: number, finish: string, goal: (tier: number) => string): PromiseOutcome[] {
  const out: PromiseOutcome[] = [];
  state.promises = (state.promises ?? []).filter((pr) => {
    if (pr.kind !== 'results') return true;
    if (pr.skip === key) { delete pr.skip; return true; } // 이미 탈락해 있던 대회: 다음 대회로 따진다
    const kept = tier >= pr.tier;
    state.trust = clamp((state.trust ?? 50) + (kept ? PROMISE.trustKept : PROMISE.trustBroken), 0, 100);
    out.push({
      from: '교장실', title: kept ? '교장과의 약속을 지켰습니다' : '교장과의 약속을 지키지 못했습니다', kept,
      lines: [`약속한 목표: ${goal(pr.tier)} · 이번 대회 성적: ${finish}`, kept ? `교장이 흡족해합니다. 신임 +${PROMISE.trustKept}` : `교장의 눈빛이 싸늘합니다. 신임 ${PROMISE.trustBroken}`],
    });
    return false;
  });
  return out;
}

// 해가 바뀌면 남은 약속은 없앤다 (지킬 경기가 더 없다)
export function dropPromises(state: Career) { delete state.promises; }

// 내일을 연습 경기로 바꾼다 (훈련일일 때만)
function bookFriendly(c: EventCtx, strong: boolean) {
  const { state } = c;
  const tomorrow = state.calendar[state.dayIndex + 1];
  if (!tomorrow || tomorrow.type !== 'training' || tomorrow.start) { c.out.push('일정이 맞지 않아 성사되지 않았습니다.'); return; }
  const rivals = state.regionIds.filter((id) => id !== state.userTeamId).map((id) => state.teams[id]);
  const strength = (t: Team) => t.players.slice(0, 5).reduce((s, p) => s + overall(p), 0) / 5;
  const myStrength = strength(c.team);
  const pool = strong
    ? [...rivals].sort((x, y) => strength(y) - strength(x)).slice(0, 4)
    : [...rivals].sort((x, y) => Math.abs(strength(x) - myStrength) - Math.abs(strength(y) - myStrength)).slice(0, 4);
  const opp = pool[c.rng.int(0, pool.length - 1)];
  tomorrow.type = 'practice';
  tomorrow.opponentId = opp.id;
  c.out.push(`내일 ${josa(opp.name, '과', '와')} 연습 경기를 치릅니다.`);
}

const EVENT_KEYS = Object.keys(EVENTS) as EventKey[];

// 오늘 아침의 사건을 정한다 (없으면 null).
// 시기·상황에 맞는 사건(대회 직전, 연승·연패, 합숙, 새 시즌, 마지막 대회 등)은 그때 무겁게 뽑히고,
// 최근에 나온 사건과 올해 이미 나온 '해마다 한 번' 사건은 거른다.
export function rollEvent(state: Career, rng: Rng, hints: EventHints = { nextOfficial: null, readRepeats: 0 }): CareerEvent | null {
  const team = state.teams[state.userTeamId];
  const day = state.calendar[state.dayIndex];
  // 날짜는 해마다 1일로 돌아가므로, 지난해의 기록(오늘보다 뒤 날짜)은 무시한다
  const since = state.dayIndex - (state.lastEventDay ?? -99);
  if (!day || (since >= 0 && since < MORALE.eventCooldown) || !rng.chance(MORALE.eventChance)) return null;
  const s: Situation = { ...hints, state, day, tomorrow: state.calendar[state.dayIndex + 1], streak: officialStreak(state) };
  const history = state.eventHistory ?? [];
  const recent = new Set(history.slice(-MORALE.eventRecent).map((h) => h.key));
  if (state.lastEventKey) recent.add(state.lastEventKey);
  const retired = (p: Player) => !!state.retired && p.year >= 3; // 은퇴한 3학년은 사건의 주인공이 되지 않는다
  const pool: { key: EventKey; weight: number; as: Player[] }[] = [];
  for (const key of EVENT_KEYS) {
    const def = EVENTS[key];
    if (recent.has(key) || (def.oncePerYear && history.some((h) => h.key === key && h.year === state.year))) continue;
    const weight = def.weight ? def.weight(s) : 1;
    if (weight <= 0) continue;
    const as = def.pickA(team, s).filter((p) => !retired(p));
    if (as.length) pool.push({ key, weight, as });
  }
  while (pool.length) {
    const { key, as } = pool.splice(rng.weighted(pool.map((x) => x.weight)), 1)[0];
    const def = EVENTS[key];
    const a = as[rng.int(0, as.length - 1)];
    const bs = def.pickB?.(team, a).filter((p) => !retired(p)) ?? [];
    if (def.pickB && !bs.length) continue;
    state.eventHistory = [...history, { key, year: state.year }].slice(-12);
    return { key, a: a.id, b: def.pickB ? bs[rng.int(0, bs.length - 1)].id : undefined };
  }
  return null;
}

const labelOf = (label: Label, a: Player, b: Player | null) => (typeof label === 'function' ? label(a, b) : label);

export interface EventView {
  from: string;
  title: string;
  body: string[];
  options: { label: string; hint: string }[];
}

// 화면에 보여 줄 사건 내용. 주인공이 팀을 떠났으면 null
export function describeEvent(state: Career, ev: CareerEvent): EventView | null {
  const team = state.teams[state.userTeamId];
  const def = EVENTS[ev.key];
  const a = team.players.find((p) => p.id === ev.a);
  const b = ev.b ? team.players.find((p) => p.id === ev.b) ?? null : null;
  if (!def || !a || (ev.b && !b)) return null;
  return { from: def.from, title: def.title(a, b), body: def.body(a, b), options: def.options.map((o) => ({ label: labelOf(o.label, a, b), hint: o.hint })) };
}

// 감독의 선택을 적용한다. 결과 문장을 돌려준다 (받은 소식에 남긴다)
export function resolveEvent(state: Career, choice: number): (EventView & { chosen: string; result: string[] }) | null {
  const ev = state.event;
  if (!ev) return null;
  const view = describeEvent(state, ev);
  delete state.event;
  state.lastEventDay = state.dayIndex;
  state.lastEventKey = ev.key;
  if (!view) return null;
  const team = state.teams[state.userTeamId];
  const def = EVENTS[ev.key];
  const option = def.options[choice] ?? def.options[0];
  const a = team.players.find((p) => p.id === ev.a)!;
  const b = ev.b ? team.players.find((p) => p.id === ev.b) ?? null : null;
  const before = new Map(team.players.map((p) => [p, moraleOf(p)]));
  const ctx: EventCtx = { state, team, a, b, rng: makeRng((state.seed + state.dayIndex * 7919 + state.year * 104729) >>> 0), out: [] };
  option.apply(ctx);
  // 사기가 눈에 띄게 변한 선수를 덧붙인다
  const moved = team.players.map((p) => ({ p, d: Math.round(moraleOf(p) - before.get(p)!) })).filter((x) => Math.abs(x.d) >= 3);
  if (moved.length && moved.length <= 3) ctx.out.push(moved.map((x) => `${x.p.name} 사기 ${x.d > 0 ? '+' : ''}${x.d}`).join(' · '));
  else if (moved.length > 3) { const avg = Math.round(moved.reduce((s, x) => s + x.d, 0) / moved.length); ctx.out.push(`부원 ${moved.length}명의 사기 ${avg > 0 ? '+' : ''}${avg}`); }
  return { ...view, chosen: labelOf(option.label, a, b), result: ctx.out };
}
