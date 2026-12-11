// 캠페인(임기 5년): 하루 단위로 진행한다. 매일 훈련을 고르고, 경기 날에는 직접 지휘할 수 있다.
// 원작 3학년(채치수 등)이 1학년일 때 부임해, 원작 1학년(강백호 등)이 졸업하면 끝난다.
// 한 해에 전국 대회가 3번 있다: 인터하이(여름), 국민체육대회(가을), 윈터컵(겨울).
// 각 대회는 현 예선을 통과한 학교만 전국 대회에 나간다.
// state는 JSON으로 그대로 저장·불러오기 할 수 있는 순수 데이터다.
//
//   const state = createCareer({ seed: 1 });
//   while (!state.finished) {
//     const day = today(state);                        // 오늘이 훈련일인지, 경기일인지, 상대는 누구인지
//     if (day.userMatch) {
//       const match = prepareUserMatch(state);         // 직접 지휘할 경기 (match.game은 engine의 createGame)
//       ... match.game.step() / substitute / timeout / setTactics ...
//       playDay(state, { match });
//     } else {
//       playDay(state, { program: 'shooting', intensity: 'hard' });
//     }
//   }
//   인자를 생략하면 AI가 대신 결정한다: playDay(state)

import { makeRng } from '../rng.ts';
import { composites, createGame, overall, simulateGame } from '../match/engine.ts';
import {
  createSchool, setLineup, recruitClass, pickTactics, teamOverall, newPlayer, SCHOOL, starRecruitChance, recruitLevel, buzzedOvr, buzzOf, BUZZ, GROWTH,
  trainTeam, applyMatch, overnight, aiTraining, opponentLearning,
} from '../team/school.ts';
import { bracketOrder, leagueOutlook, roundRobin, standings, roundName, BYE } from './competition.ts';
import type { Outlook } from './competition.ts';
import { DATASETS, SUCCESSION, buildSchool, enrollOriginals, seasonPart } from '../team/dataset.ts';
import { keyMoments, playerRating } from '../match/review.ts';
import { aiStaffEffects, hireBlock, makeCandidates, staffEffects, starterStaff } from '../coach/staff.ts';
import { MORALE, addMorale, dropPromises, ensureCaptain, moraleAfterMatch, moraleAfterTraining, moraleOvernight, rollEvent, settleMinutePromises, settleResultPromises, tacticKey } from '../team/people.ts';
import type { TacticPick } from '../team/people.ts';
import type { Rng } from '../rng.ts';
import type { Game } from '../match/engine.ts';
import type {
  Award, AwardKind, CareerRecord, BoardRow, BoxTeam, CalendarDay, Career, Competition, CompetitionKey, CompetitionResult, DatasetKey, DayReport, DayType, Format, Group,
  Farewell, FarewellLine, GameLine, ScrimmageReport, Meeting, IntensityKey, Leader, LeaderKey, Match, NameStyle, Player, PrepInfo, DrawInfo, ProgramKey, Round, SeasonStat, Stage, Team, Today, TrainingChoice, UserMatchInfo, Prospect, YearReview, YearSummary,
} from '../types.ts';

// 직접 지휘하는 경기 (prepareUserMatch의 결과)
export interface UserMatch {
  game: Game;
  side: number; // 내 팀이 홈이면 0, 원정이면 1
  home: string;
  away: string;
  label: string;
}

// 하루의 결정. 생략한 항목은 AI가 대신 정한다.
export interface DayDecision {
  program?: ProgramKey;
  intensity?: IntensityKey;
  match?: Pick<UserMatch, 'game' | 'home' | 'away'> | null;
  events?: boolean; // false면 다음 날 사건을 만들지 않는다 (자동 진행 스크립트용)
}

interface CalendarBlock {
  phase: string;
  days: string;
  start?: CompetitionKey;
  camp?: boolean;
}

// 그날 하루 동안 공유하는 정보
interface DayContext {
  rng: Rng;
  pre: DayDecision['match'] | null; // 직접 지휘한 경기
  played: Set<string>;
  report: DayReport;
}

export const SEASON = {
  // 새 게임의 임기와, 원작 시점(데이터 파일의 학년 기준)이 몇 년차인가.
  // 원작 시점 2년 전, 원작 3학년이 1학년일 때 부임한다. 원작 1학년이 3학년을 마치는 원작 시점 + 2년차가 마지막 해다.
  // 원작 시점 전에 입학하지 않은 원작 선수는 입학하는 해에 그 학교의 신입생으로 들어온다 (dataset.ts enrollOriginals)
  campaignYears: 5,
  originYear: 3,
  prefecture: '가나가와현', // 내 학교가 속한 현
  otherPrefectures: [
    '아이치현', '오사카부', '아키타현', '후쿠오카현', '교토부', '도쿄도', '시즈오카현', '히로시마현', '홋카이도',
    '미야기현', '지바현', '사이타마현', '효고현', '나가노현', '니가타현', '구마모토현', '오키나와현', '이바라키현',
  ],
  regionSize: 16, // 현 예선 참가 학교
  groupSize: 4, // 조별 리그: 4팀씩 4개 조, 각 조 1위가 다음 단계로
  nationalSize: 16, // 전국 대회 본선 참가 학교. 원작 데이터의 인터하이는 대진표(Dataset.draw)대로 59개교가 나온다
  guestPrestige: 58, // 다른 현 대표의 평균 수준
  prestigeByTier: [-1, 0, 1, 2, 2, 3], // 대회 성적(tier)별 학교 수준 변화. 한 해 3개 대회의 평균을 쓴다
  prestigeRegression: 0.25,
  traditionWeight: 0.5, // 수준이 되돌아가는 곳: 평균(50)과 학교의 원래 수준(전통) 사이의 이 비율 지점

  // 대회별 현 예선 방식과 전국 대회 진출 팀 수
  //   group      조별 리그 (3경기)
  //   finalLeague 조 1위 4팀의 풀리그 (3경기)
  //   playoff    조 1위 4팀의 토너먼트 (준결승·결승)
  //   knockout   16강 단판 토너먼트 (4라운드)
  competitions: {
    interhigh: { name: '인터하이', format: ['group', 'finalLeague'], qualifiers: 2 },
    kokutai: { name: '국민체육대회', format: ['knockout'], qualifiers: 1 },
    wintercup: { name: '윈터컵', format: ['group', 'playoff'], qualifiers: 1 },
  } as Record<CompetitionKey, { name: string; format: Format[]; qualifiers: number }>,

  // 한 해 일정. T 훈련일, P 연습 경기, M 공식전, G 졸업식(마지막 날: 이날 일과로 3학년이 졸업하고 새 학년이 시작된다).
  // 공식전(M) 수는 대회 구조와 맞아야 한다: 조별 3, 결승 리그 3, 플레이오프 2, 16강 토너먼트 4, 전국 대회 4 (인터하이는 64강 대진이라 6).
  calendar: [
    { phase: '봄 훈련', days: 'TTTPTTTPTTTPTT' },
    { phase: '인터하이 현 예선', days: 'MTTMTTMTTMTTMTTM', start: 'interhigh' },
    { phase: '여름 합숙', days: 'TTTTTPTT', camp: true },
    { phase: '인터하이', days: 'MTMTMTMTMTM' },
    { phase: '가을 훈련', days: 'TTTPTT' },
    { phase: '국민체육대회 현 예선', days: 'MTMTMTM', start: 'kokutai' },
    { phase: '국민체육대회', days: 'MTMTMTM' },
    { phase: '겨울 훈련', days: 'TTTPTT' },
    { phase: '윈터컵 현 예선', days: 'MTTMTTMTMTM', start: 'wintercup' },
    { phase: '윈터컵', days: 'MTMTMTM' },
    { phase: '졸업식', days: 'G' },
  ] as CalendarBlock[],
};

// 경기 전 준비: 다음 공식전이 window일 안으로 다가오면 훈련 대신 상대를 분석할 수 있다.
// 하루마다 그 상대와의 경기에서만 능력치(키 제외) +perDay, 최대 maxDays일까지 쌓인다. AI 학교는 준비하지 않는다.
// 분석하면 코치가 상대 보고서를 준다 (scouting.ts). 보고서는 정보일 뿐이고, 어떻게 싸울지는 감독이 정한다.
// perDay가 크면 '공식전 전에는 무조건 분석'이 정답이 된다. 3일을 다 써도 전술 선택과 비슷한 크기가 되게 둔다.
export const PREPARATION = { perDay: 0.8, maxDays: 3, window: 3 };

const DAY_TYPE: Record<string, DayType> = { T: 'training', P: 'practice', M: 'official', G: 'graduation' };
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const shuffle = <T>(rng: Rng, xs: T[]) => {
  for (let i = xs.length - 1; i > 0; i--) { const j = rng.int(0, i); [xs[i], xs[j]] = [xs[j], xs[i]]; }
  return xs;
};
// 저장 가능한 난수: 시드 + 사용 횟수로 매번 새 난수열을 만든다
const rngFor = (state: Career) => makeRng((state.seed + Math.imul(++state.counter, 2654435761)) >>> 0);
// 이 캠페인의 임기(년). 예전 저장에는 없다: 그때는 3년이었다
export const campaignYears = (state: Pick<Career, 'years'>) => state.years ?? 3;

// dataset: 'original'이면 src/game/data/original.ts의 학교·선수로 시작한다. 생략하면 전부 무작위 생성.
// nameStyle: 'kr'(한국어판 이름) | 'jp'(원작 이름)
// prefecture: 내 학교가 속한 현 (playablePrefectures 중 하나). 생략하면 데이터의 기본 현. userTeamIndex는 그 현 안에서의 순번이다.
// originYear: 원작 시점이 몇 년차인가. 생략하면 SEASON.originYear (1이면 원작 시점에 부임한다: 원작 그대로의 전력을 재는 스크립트용)
export function createCareer({ seed = 1, userTeamIndex = 0, dataset = null, nameStyle = null, prefecture = null, originYear = SEASON.originYear }: {
  seed?: number;
  userTeamIndex?: number;
  dataset?: DatasetKey | null;
  nameStyle?: NameStyle | null;
  prefecture?: string | null;
  originYear?: number;
} = {}): Career {
  const data = (dataset ? DATASETS[dataset] : null) ?? null;
  const region = data?.regions?.find((r) => r.prefecture === prefecture) ?? null;
  const specs = region?.schools ?? data?.schools;
  const state: Career = {
    seed, counter: 0, nextId: 1, year: 1, years: SEASON.campaignYears, originYear, finished: false,
    dataset: data ? dataset : null, nameStyle: data ? (nameStyle ?? 'kr') : nameStyle,
    prefecture: region?.prefecture ?? data?.prefecture ?? SEASON.prefecture,
    teams: {}, regionIds: [], guestIds: [], userTeamId: '', prep: {},
    results: [], // 지금까지 끝난 대회 기록
    comp: null, stats: {}, yearPoints: {}, calendar: [], dayIndex: 0, // startSeason이 채운다
  };
  const rng = rngFor(state);
  for (let i = 0; i < SEASON.regionSize; i++) {
    const team = specs
      ? buildSchool(rng, state, specs[i], { regional: true })
      : createSchool(rng, state, `제${i + 1}고교`, Math.round(clamp(rng.gauss(50, 5), 35, 65)));
    state.teams[team.id] = team;
    state.regionIds.push(team.id);
  }
  state.userTeamId = state.regionIds[userTeamIndex];
  state.startPrestige = state.teams[state.userTeamId].prestige;
  startSeason(state);
  ensureCaptain(state);
  return state;
}

// 내 학교를 고를 수 있는 현 (데이터의 기본 현이 맨 앞)
// 감독으로 부임할 수 있는 학교: 현 안에서 지금 전력이 높은 순으로 이만큼 (같으면 학교 수준이 높은 쪽).
// 고르는 화면을 줄이려는 것일 뿐, 나머지 학교도 현 예선과 연습 경기에는 그대로 나온다.
// 원작 선수가 있는(또는 입학할) 학교는 지금 전력이 낮아도 고를 수 있다: 원작 시점 전의 북산처럼, 원작의 학교가 아직 약할 수 있다.
export const PLAYABLE_SCHOOLS = 10;
export function playableSchoolIds(state: Career): string[] {
  const t = (id: string) => state.teams[id];
  const sorted = [...state.regionIds].sort((a, b) => teamOverall(t(b)) - teamOverall(t(a)) || t(b).prestige - t(a).prestige);
  const original = sorted.filter((id) => t(id).players.some((p) => p.fixed) || !!t(id).incoming?.length).slice(0, PLAYABLE_SCHOOLS);
  const others = sorted.filter((id) => !original.includes(id)).slice(0, PLAYABLE_SCHOOLS - original.length);
  return sorted.filter((id) => original.includes(id) || others.includes(id));
}

export function playablePrefectures(dataset: DatasetKey): string[] {
  const data = DATASETS[dataset];
  return [data.prefecture, ...(data.regions ?? []).map((r) => r.prefecture)];
}

// 전국 대회에서 만나는 다른 현 대표의 명세와, 인터하이 본선 대진표에서 우리 현 대표가 들어갈 자리(현 1위부터).
// 가나가와현 밖의 학교를 맡으면 가나가와현 대표(해남·북산)도 다른 현 대표로 나온다.
function nationalField(state: Career) {
  const data = state.dataset ? DATASETS[state.dataset] : null;
  if (!data) return { guests: [], slots: [] as number[] };
  const mine = (spec: { prefecture?: string }) => (spec.prefecture ?? data.prefecture) === state.prefecture;
  const all = [...data.schools.filter((spec) => spec.draw), ...data.nationals];
  const slots = all.filter((spec) => mine(spec) && spec.draw).sort((a, b) => b.prestige - a.prestige).map((spec) => spec.draw!);
  return { guests: all.filter((spec) => !mine(spec)), slots };
}

// 이 대회에서 우리 현이 전국 대회에 내보내는 학교 수.
// 원작 데이터의 인터하이는 원작 대진표를 따른다: 가나가와·오사카·아이치처럼 자리가 둘인 현은 2곳, 아키타처럼 하나인 현은 1곳.
export function qualifiersFor(state: Career, key: CompetitionKey) {
  const slots = nationalField(state).slots.length;
  return key === 'interhigh' && slots ? Math.min(slots, 2) : SEASON.competitions[key].qualifiers;
}

// 전국 대회에서 만날 다른 현 대표들의 전력 (학교 선택 화면에서 난이도를 가늠할 때 쓴다). state는 건드리지 않는다
export function nationalRivalOveralls(state: Career): number[] {
  const copy = structuredClone(state);
  const rng = rngFor(copy);
  return nationalField(copy).guests.map((spec) => teamOverall(buildSchool(rng, copy, spec)));
}

// ---------- 시즌 목표 ----------
// 교장은 지금 팀 전력(과 학교 수준)의 현 내 순위에 맞춰 올해 목표를 준다: 세 대회 중 times번 이상 tier 등급의 성적.
// 강한 학교일수록 한 번의 호성적이 아니라 꾸준한 성적을 요구받는다 (한 번이면 되는 목표는 손을 놓고 있어도 이뤄진다).
// 연말에 달성 여부로 학교 수준(다음 신입생의 질)과 교장의 신임이 달라진다.
export const TIER_LABEL = ['조별 리그·초반 탈락', '조 2위 또는 8강', '현 예선 최종 단계', '전국 대회 진출', '전국 8강 이상', '전국 우승'];
export const GOAL_LABEL = ['', '현 예선에서 조 2위 이내 또는 8강', '현 예선 최종 단계(결승 리그·결승) 진출', '전국 대회 진출', '전국 8강 이상', '전국 우승'];
// 목표를 이룬 약한 학교가 수준을 지키고 더 얻는 것 (endYear). until 이상의 학교는 예전 규칙대로다
const RISE = { until: 62, bonus: 1 };
const GOAL_EFFECT: Record<number, { verdict: string; prestige: number; trust: number }> = {
  2: { verdict: '목표를 넘어섰습니다. 학교의 지원이 크게 늘어납니다.', prestige: 3, trust: 15 },
  1: { verdict: '목표를 이뤘습니다. 학교가 농구부를 믿고 지원합니다.', prestige: 2, trust: 8 },
  [-1]: { verdict: '목표에 조금 못 미쳤습니다. 학교의 기대가 식고 있습니다.', prestige: -1, trust: -10 },
  [-2]: { verdict: '목표에 크게 못 미쳤습니다. 농구부 지원이 줄어듭니다.', prestige: -2, trust: -20 },
};

// 기대치: 지금 선수단의 전력이 대부분이고, 학교 수준(명성)이 조금 더해진다
export const GOAL = { strength: 0.7, prestige: 0.3, eliteOverall: 64 };
export interface Goal { tier: number; times: number }
export const goalLabel = (g: { tier: number; times?: number }) => ((g.times ?? 1) >= 2 ? `세 대회 중 두 번 이상 ${GOAL_LABEL[g.tier]}` : GOAL_LABEL[g.tier]);

// id를 주면 그 학교를 맡았을 때의 목표를 미리 알려 준다 (학교 선택 화면)
// 감독 수준별 캠페인(scripts/balance/difficulty.ts)에서 손을 놓으면 4~5할, 잘 준비하면 7~8할쯤 이루는 선으로 잡았다.
export function goalFor(state: Career, id: string = state.userTeamId): Goal {
  const expect = (t: Team) => GOAL.strength * teamOverall(t) + GOAL.prestige * t.prestige;
  const mine = expect(state.teams[id]);
  const rank = state.regionIds.filter((x) => expect(state.teams[x]) > mine).length + 1;
  if (rank === 1) return { tier: teamOverall(state.teams[id]) >= GOAL.eliteOverall ? 4 : 3, times: 2 }; // 현 내 최강: 전국급 전력이면 전국에서의 성적까지
  if (rank === 2) return qualifiersFor(state, 'interhigh') >= 2 ? { tier: 3, times: 1 } : { tier: 2, times: 2 }; // 전국 대회 자리가 하나뿐인 현의 2인자에게 전국 진출을 요구하지는 않는다
  if (rank <= 5) return { tier: 2, times: 2 };
  if (rank <= 8) return { tier: 1, times: 2 };
  return { tier: 1, times: 1 };
}
export const goalTierFor = (state: Career, id: string = state.userTeamId) => goalFor(state, id).tier;

// 올해 목표와 지금까지의 진행 (예전 저장에는 목표가 없으므로 그 자리에서 정한다)
export function seasonGoal(state: Career) {
  state.goal ??= goalFor(state);
  const best = state.bestTier ?? null;
  const times = state.goal.times ?? 1;
  const tiers = yearTiers(state);
  const hits = tiers.filter((t) => t >= state.goal!.tier).length; // 목표 성적에 닿은 대회 수
  return {
    tier: state.goal.tier, times, hits, label: goalLabel(state.goal),
    best, bestLabel: best == null ? null : state.bestFinish ?? TIER_LABEL[best], // 실제 결과를 그대로 보여 준다 (예전 저장에는 없다)
    achieved: hits >= times,
    reached: [...tiers].sort((a, b) => b - a)[times - 1] ?? 0, // times번째로 좋은 성적: 이 등급까지는 요구한 횟수만큼 해냈다
    trust: state.trust ?? 50,
  };
}
// 올해 끝난 대회들의 성적 등급 (예전 저장에는 가장 좋은 성적만 남아 있다)
const yearTiers = (state: Career) => state.yearTiers ?? (state.bestTier != null ? [state.bestTier] : []);

// 교장의 신임이 warn 아래로 떨어지면 연말 평가와 홈에서 경고한다. 감독은 경질되지 않고 임기를 끝까지 맡는다:
// 신임이 낮으면 학교의 지원이 줄어 신입생 영입 확률이 떨어진다 (RECRUITING.perTrust)
export const TRUST = { warn: 30 };

function reviewYear(state: Career, final: boolean): YearReview {
  const goal = seasonGoal(state);
  const best = goal.best ?? 0;
  const diff = goal.reached - goal.tier;
  // 요구한 횟수를 못 채웠어도 한 번은 목표 성적에 닿았으면 '조금 못 미침'으로 본다
  const grade = diff >= 1 ? 2 : diff === 0 ? 1 : diff === -1 || best >= goal.tier ? -1 : -2;
  const effect = GOAL_EFFECT[grade];
  state.trust = clamp((state.trust ?? 50) + effect.trust, 0, 100);
  const warning = !final && state.trust < TRUST.warn;
  delete state.warning; // 예전 저장의 최후통첩은 지운다
  const verdict = warning ? `${effect.verdict} 교장의 신임이 ${state.trust}까지 떨어졌습니다. 학교의 지원이 줄어 신입생을 데려오기 어려워집니다.` : effect.verdict;
  return { goal: goal.label, best: goal.bestLabel ?? TIER_LABEL[best], grade, verdict, prestigeBonus: effect.prestige, trust: state.trust, warning: warning || undefined };
}

// ---------- 신입생 스카우트 ----------
// 해마다 중학 유망주 후보가 생기고, 감독은 그중 몇 명을 영입 목표로 정한다.
// 연말에 목표마다 영입을 시도한다. 학교 수준이 유망주의 눈높이(level)보다 높을수록, 교장의 신임이 클수록 잘 온다.
// 온 선수는 정원(SCHOOL.classSize) 밖으로 더 받는다. 정원은 예전처럼 부족한 포지션 위주로 채운다.
// offsets: 우리 학교의 보통 신입생 대비 유망주의 수준(눈높이). potential: 유망주 잠재력의 평균
// 예전에는 보통 신입생보다 못한 유망주(눈높이 -6, -3)가 가장 잘 와서 고르기 쉬웠고, 온 선수가 정원을 차지해 그 자리의 특급 신입생과
// 포지션 배정을 잃었다. 그래서 영입해도 5년 성적이 오르지 않았다 (시드 24개: 3~5년차 전력 -0.6~+0.3).
// 지금 값: 유망주는 모두 보통 신입생 이상이고 잠재력이 높으며, 눈높이가 높아도 너무 안 오지는 않는다 -> 3~5년차 전력 +1.4~1.8 (코치 영입과 비슷)
// maxOvr: 가장 높은 유망주의 종합 능력치 기준. 신입생 기준이 높은 명문은 눈높이를 이 안으로 줄인다
//   (줄이지 않으면 산왕의 유망주가 평균 75·최고 92에 종합 80이 45% 확률로 와서, 영입만으로 3~5년차 전력이 6 가까이 올랐다)
export const RECRUITING = { prospects: 8, maxTargets: 2, base: 0.6, perLevel: 0.025, perTrust: 0.004, offsets: [0, 2, 4, 6, 8, 10, 13, 16], potential: 65, maxOvr: 70 };

function makeProspects(state: Career, rng: Rng): Prospect[] {
  const prestige = state.teams[state.userTeamId].prestige;
  const positions = shuffle(rng, [1, 2, 3, 4, 5, rng.int(1, 5), rng.int(1, 5), rng.int(1, 5)]);
  const top = Math.max(...RECRUITING.offsets);
  const buzz = state.buzz ?? 0; // 지난해 성적의 소문: 유망주 명단의 기준도 함께 오른다
  const room = clamp(RECRUITING.maxOvr - buzzedOvr(prestige, buzz), 2, top); // 눈높이를 넣을 수 있는 폭
  return shuffle(rng, [...RECRUITING.offsets]).slice(0, RECRUITING.prospects).map((raw, i) => {
    const offset = (raw * room) / top;
    const level = Math.min(80, prestige + offset);
    // 능력치는 우리 학교에 들어오는 보통 신입생의 수준을 기준으로, 눈높이만큼 오르내린다
    const player = newPlayer(rng, state, positions[i % positions.length], recruitLevel(prestige, buzz) + offset);
    player.potential = Math.round(clamp(rng.gauss(RECRUITING.potential, 12), 10, 95));
    return { player, level };
  });
}

export function recruitChance(state: Career, prospect: Prospect) {
  const prestige = state.teams[state.userTeamId].prestige;
  return clamp(RECRUITING.base + RECRUITING.perLevel * (prestige - prospect.level) + RECRUITING.perTrust * ((state.trust ?? 50) - 50) + BUZZ.chance * Math.min(1, state.buzz ?? 0), 0.1, 0.95);
}

// 올해의 유망주 목록 (예전 저장에는 없으므로 그 자리에서 만든다)
export function prospectsOf(state: Career): Prospect[] {
  state.prospects ??= makeProspects(state, rngFor(state));
  return state.prospects;
}

// 영입 목표를 켜고 끈다. 목표 수가 찼으면 false
export function toggleRecruitTarget(state: Career, id: string) {
  const targets = state.recruitTargets ?? [];
  if (targets.includes(id)) { state.recruitTargets = targets.filter((x) => x !== id); return true; }
  if (targets.length >= RECRUITING.maxTargets || !prospectsOf(state).some((p) => p.player.id === id)) return false;
  state.recruitTargets = [...targets, id];
  return true;
}

function resolveRecruiting(state: Career, rng: Rng) {
  const joined: Player[] = [];
  const missed: Player[] = [];
  for (const id of state.recruitTargets ?? []) {
    const prospect = state.prospects?.find((p) => p.player.id === id);
    if (!prospect) continue;
    (rng.chance(recruitChance(state, prospect)) ? joined : missed).push(prospect.player);
  }
  return { joined, missed };
}

function startSeason(state: Career) {
  const rng = rngFor(state);
  state.goal = goalFor(state);
  state.yearTiers = [];
  delete state.bestTier;
  delete state.bestFinish;
  state.prospects = makeProspects(state, rng);
  state.staff ??= starterStaff(state, rng);
  state.coachPool = makeCandidates(state, rng); // 코치 후보는 해마다 새로 나온다
  state.recruitTargets = [];
  delete state.retired;
  for (const id of state.regionIds) {
    const team = state.teams[id];
    setLineup(team);
    if (id !== state.userTeamId) team.tactics = pickTactics(rng, team);
    // 부임 첫날의 내 팀: 공격 방향만 주전 구성에 맞추고, 수비와 템포는 무난한 기본값으로 둔다.
    // (프레스나 빠른 템포는 체력 소모가 커서, 모르고 물려받으면 이유도 모른 채 후반에 무너진다)
    else if (!team.tactics.focus) team.tactics = { focus: pickTactics(rng, team).focus, defense: 'man', pace: 0 };
  }
  state.comp = null; // 진행 중인 대회
  state.stats = {}; // 선수별 공식전 누적 기록 (한 해)
  state.yearPoints = {}; // 학교별 올해 대회 성적 점수
  state.yearStart = Object.fromEntries(state.regionIds.flatMap((id) => state.teams[id].players.map((p) => [p.id, overall(p)]))); // 연말 기량발전상의 기준

  const rivals = state.regionIds.filter((id) => id !== state.userTeamId);
  state.calendar = [];
  for (const block of SEASON.calendar) {
    [...block.days].forEach((ch, i) => {
      const day: CalendarDay = { phase: block.phase, type: DAY_TYPE[ch], camp: !!block.camp };
      if (i === 0 && block.start) day.start = block.start; // 이 날부터 새 대회의 현 예선이 시작된다
      if (day.type === 'practice') day.opponentId = rivals[rng.int(0, rivals.length - 1)];
      state.calendar.push(day);
    });
  }
  state.dayIndex = 0;
  announceDraw(state, rng);
}

// ---------- 대회 ----------

// 대진 발표: 대회 현 예선이 시작되기 DRAW_LEAD일 전에 조 추첨·대진을 미리 정해, 첫 경기 상대도 분석할 수 있게 한다.
// 앞선 대회가 아직 끝나지 않았으면(일정상 그럴 일은 없다) 시작하는 날에 정한다. 발표했으면 그 내용을 돌려준다.
export const DRAW_LEAD = 4;
function announceDraw(state: Career, rng: Rng): DrawInfo | null {
  for (let k = 0; k <= DRAW_LEAD; k++) {
    const key = state.calendar[state.dayIndex + k]?.start;
    if (!key) continue;
    const c = state.comp;
    if (c && c.key === key) return null; // 이미 발표했다
    if (c && c.stage !== 'done' && k > 0) return null;
    startCompetition(state, key, rng);
    const first = officialPairing(state);
    if (!first) return null;
    const me = state.userTeamId;
    const opponentId = first.home === me ? first.away : first.home;
    const group = state.comp!.groups?.find((g) => g.ids.includes(me));
    return {
      competition: state.comp!.name, daysUntil: k, label: first.label, opponentId, opponent: state.teams[opponentId].name,
      group: group ? { name: group.name, teams: group.ids.map((id) => state.teams[id].name) } : undefined,
    };
  }
  return null;
}

function startCompetition(state: Career, key: CompetitionKey, rng: Rng) {
  for (const id of state.guestIds) delete state.teams[id]; // 지난 대회의 타 현 대표는 정리한다
  state.guestIds = [];
  const C = SEASON.competitions[key];
  const c: Competition = {
    key, name: C.name, format: C.format, qualifiers: qualifiersFor(state, key),
    stage: C.format[0], formatIndex: 0,
    groups: null, groupPlayed: 0, league: null, bracket: [], runnerUp: null,
    rounds: [], // 치른 라운드 기록
    finish: {}, // 학교별 최종 성적 (표시용)
    tier: {}, // 0 초반 탈락, 1 조 2위·8강, 2 현 예선 최종 단계, 3 전국 진출, 4 전국 8강 이상, 5 전국 우승
    prefChampion: null, champion: null,
  };
  state.comp = c;
  state.compStats = { key, name: C.name, stats: {} }; // 대회 리더보드용 기록을 새로 쌓는다
  state.prep = {}; // 새 대회: 지난 대회를 위해 한 분석은 버린다
  // 학교 수준(지난 성적 반영) 순으로 시드를 준다
  const seeded = [...state.regionIds].sort((a, b) => state.teams[b].prestige - state.teams[a].prestige);
  if (c.stage === 'knockout') {
    c.bracket = bracketOrder(SEASON.regionSize).map((s) => seeded[s - 1]);
  } else {
    // 조 추첨: 포트를 나눠 강호끼리 같은 조에 몰리지 않게 한다
    const groupCount = SEASON.regionSize / SEASON.groupSize;
    const groups: Group[] = Array.from({ length: groupCount }, (_, i) => ({ name: `${'ABCDEFGH'[i]}조`, ids: [], schedule: [], matches: [] }));
    for (let pot = 0; pot < SEASON.groupSize; pot++) {
      shuffle(rng, seeded.slice(pot * groupCount, (pot + 1) * groupCount)).forEach((id, g) => groups[g].ids.push(id));
    }
    for (const g of groups) g.schedule = roundRobin(g.ids);
    c.groups = groups;
  }
}

function recordStats(state: Career, box: BoxTeam[]) {
  // 한 해 누적(현 리더보드)과 이번 대회 누적(대회 리더보드)에 함께 적는다
  const stores = [state.stats, state.compStats?.stats].filter((x): x is Record<string, SeasonStat> => !!x);
  for (const t of box) {
    for (const p of t.players) {
      if (!p.sec) continue;
      for (const store of stores) {
        const s = (store[p.id] ??= { id: p.id, name: p.name, teamId: t.id!, team: t.name, pos: p.pos, gp: 0, sec: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0 });
        s.gp++;
        s.reb += p.orb + p.drb;
        for (const k of ['sec', 'pts', 'ast', 'stl', 'blk', 'fgm', 'fga', 'tpm', 'tpa'] as const) s[k] += p[k];
      }
    }
  }
}

// 우리 선수의 경기별 기록을 남긴다 (연습 경기 포함)
function logUserGame(state: Career, mine: BoxTeam, opp: BoxTeam, official: boolean) {
  const log = (state.gameLog ??= {});
  for (const p of mine.players) {
    if (!p.sec) continue;
    (log[p.id] ??= []).push({
      year: state.year, day: state.dayIndex + 1, opponent: opp.name, official, won: mine.score > opp.score, score: `${mine.score} - ${opp.score}`,
      sec: Math.round(p.sec), pts: p.pts, reb: p.orb + p.drb, ast: p.ast, stl: p.stl, blk: p.blk, fgm: p.fgm, fga: p.fga, tpm: p.tpm, tpa: p.tpa,
      rating: playerRating(p),
    });
  }
}

// 우리 선수의 종합 능력치가 바뀌었으면 그 시점을 남긴다. day = 그날 일과가 끝난 뒤 (0이면 시즌 시작 전)
function recordTrend(state: Career, day: number) {
  const trend = (state.trend ??= {});
  for (const p of state.teams[state.userTeamId].players) {
    const list = (trend[p.id] ??= []);
    const ovr = overall(p);
    if (list[list.length - 1]?.ovr !== ovr) list.push({ year: state.year, day, ovr });
  }
}

// 졸업한 선수의 기록은 지운다
function pruneHistory(state: Career) {
  const ids = new Set(state.teams[state.userTeamId].players.map((p) => p.id));
  for (const store of [state.gameLog, state.trend]) {
    if (!store) continue;
    for (const id of Object.keys(store)) if (!ids.has(id)) delete store[id];
  }
}

// 공식전에서 내 팀이 받는 준비 보너스 [홈, 원정]
function prepFor(state: Career, home: string, away: string, official: boolean): [number, number] {
  const me = state.userTeamId;
  if (!official || (home !== me && away !== me)) return [0, 0];
  const bonus = prepBonus(state, home === me ? away : home);
  const read = tacticsRead(state).bonus + rivalPrep(state, home === me ? away : home); // 같은 전술을 되풀이했으면 상대가 대비해 오고, 전국 강호는 늘 분석해 온다
  return home === me ? [bonus, read] : [read, bonus];
}

// 전국 강호의 준비: 전국 대회에서 만나는 다른 현의 명문은 우리를 분석해 온다. 학교 수준이 from을 넘는 만큼 그 경기에서 능력치(키 제외)가 오른다.
// 내 팀만 상대 분석과 전술 선택으로 이득을 보면 전국 대회가 감독 한 사람의 수 싸움이 된다:
// 해남을 맡아 숙련으로 운영하면 전력이 산왕보다 7 낮아도 전국 우승이 임기당 2~5번 나왔다 (방치하면 0번, 전원 AI 리그에서는 5년 60번 중 1번)
export const RIVAL_PREP = { from: 64, perPoint: 0.2 };
export function rivalPrep(state: Career, opponentId: string) {
  if (!state.guestIds.includes(opponentId)) return 0;
  return Math.max(0, (state.teams[opponentId]?.prestige ?? 0) - RIVAL_PREP.from) * RIVAL_PREP.perPoint;
}

// 읽히는 전술: 내 팀이 공식전마다 같은 공격 중심·수비를 쓰면 상대가 영상으로 대비해 온다.
// 최근 window번의 공식전 가운데 지금 전술과 같은 경기가 free번을 넘으면, 넘는 한 번마다 상대의 능력치(키 제외)가 그 경기에서 perRepeat씩 오른다.
// 손을 놓고 한 전술만 쓰는 감독에게는 상대 분석 이틀 반쯤의 불이익이고, 상대에 맞춰 전술을 고르는 감독은 거의 걸리지 않는다.
// 예전 값(perRepeat 0.5, max 2)에서는 손을 놓은 상위권 감독도 목표를 이뤘다: 방치한 능남고가 목표 달성 80%·신임 71, 무림고·북산고 67%.
// 지금 값에서는 능남고 53%·신임 45, 무림고 33%, 북산고 40%이고, 보통·숙련 운영의 성적은 그대로다 (scripts/balance/difficulty.ts, 시드 3)
// 템포만 바꾸는 것으로는 풀리지 않는다 (공격 중심이나 수비를 바꿔야 다른 전술로 본다). AI 학교는 한 해 내내 같은 전술을 쓰고, 그건 내가 상대 분석으로 파고든다.
export const READ = { window: 6, free: 2, perRepeat: 1, max: 4 };
export function tacticsRead(state: Career, tactics: TacticPick = state.teams[state.userTeamId].tactics) {
  const repeats = (state.tacticLog ?? []).filter((k) => k === tacticKey(tactics)).length;
  return { repeats, window: READ.window, bonus: clamp((repeats - READ.free) * READ.perRepeat, 0, READ.max) };
}

// 분석 일수 × 하루 보너스
function prepBonus(state: Career, opponentId: string) {
  return Math.min(PREPARATION.maxDays, state.prep?.[opponentId] ?? 0) * PREPARATION.perDay * staffEffects(state.staff ?? []).prep;
}

// ---------- 코치진 ----------
// 우리 학교 코치진과 올해의 영입 후보 (예전 저장에는 없으므로 그 자리에서 만든다)
export function staffOf(state: Career) {
  state.staff ??= starterStaff(state, rngFor(state));
  return state.staff;
}
export function coachPoolOf(state: Career) {
  state.coachPool ??= makeCandidates(state, rngFor(state));
  return state.coachPool;
}
// 후보를 영입한다. 자리가 없거나 학교 수준이 모자라면 false
export function hireCoach(state: Career, id: string) {
  const pool = coachPoolOf(state);
  const c = pool.find((x) => x.id === id);
  if (!c || hireBlock(state, staffOf(state), c)) return false;
  state.coachPool = pool.filter((x) => x.id !== id);
  state.staff = [...staffOf(state), c];
  return true;
}
// 코치를 내보낸다 (돌아오지 않는다)
export function releaseCoach(state: Career, id: string) {
  state.staff = staffOf(state).filter((x) => x.id !== id);
}

function playMatch(state: Career, ctx: DayContext, home: string, away: string, official: boolean): Match {
  if (away === state.userTeamId) [home, away] = [away, home]; // 내 팀은 늘 첫 번째(화면 왼쪽)에 둔다. 홈·원정의 유불리는 없다
  const pre = ctx.pre && ctx.pre.home === home && ctx.pre.away === away ? ctx.pre.game : null;
  const prep = prepFor(state, home, away, official);
  const mine = home === state.userTeamId; // 내 팀은 늘 home이다
  const label = mine ? (official ? officialPairing(state)?.label ?? '공식전' : '연습 경기') : '';
  const g = pre
    ? (pre.finished ? pre.result() : pre.playToEnd())
    : simulateGame(state.teams[home], state.teams[away], { seed: ctx.rng.int(0, 2 ** 31), prep });
  if (home === state.userTeamId || away === state.userTeamId) {
    // 준비는 그 경기로 끝난다. 그 상대를 위해 건 집중 마크도 푼다 (다른 학교 선수를 계속 마크하지 않게).
    const opp = home === state.userTeamId ? away : home;
    if (official) delete state.prep?.[opp];
    else {
      // 다음 공식전 상대와 연습 경기를 하면 상대 분석 하루치를 얻는다
      const up = upcomingOfficial(state);
      if (up && up.opponentId === opp && up.daysUntil > 0) {
        const days = Math.min(PREPARATION.maxDays, (state.prep?.[opp] ?? 0) + PRACTICE.scoutDays);
        state.prep = { ...state.prep, [opp]: days };
        ctx.report.practiceScout = { opponent: state.teams[opp].name, days };
      }
    }
    delete state.teams[state.userTeamId].tactics.denyPlayerId;
    delete state.teams[state.userTeamId].tactics.denyDefenderId;
  }
  if (official) recordStats(state, g.box);
  // 내 팀의 공식전이면 이번에 쓴 전술을 적어 둔다 (경기 시작 때의 전술)
  if (official && (home === state.userTeamId || away === state.userTeamId)) {
    state.tacticLog = [...(state.tacticLog ?? []), tacticKey(state.teams[state.userTeamId].tactics)].slice(-READ.window);
  }
  const match: Match = { home, away, homeScore: g.score.home, awayScore: g.score.away, winner: g.winner === 'home' ? home : away, overtime: g.periods > 4 };
  if (mine) {
    const won = match.homeScore > match.awayScore;
    const grudge = official ? grudgeOf(state, away) : null;
    recordMeeting(state, away, { year: state.year, us: match.homeScore, them: match.awayScore, label }, official);
    if (official) state.lastOfficialGame = { id: away, won };
    if (grudge) {
      ctx.report.grudge = { opponent: state.teams[away].name, reason: grudge, won, us: match.homeScore, them: match.awayScore };
      if (won) {
        for (const p of state.teams[home].players) addMorale(p, GRUDGE.morale);
        delete state.rivals![away].ousted;
      }
    }
  }

  // 경기 경험·컨디션·부상 반영 (우리 현 학교만 추적한다)
  const strength = [teamOverall(state.teams[home]), teamOverall(state.teams[away])];
  [home, away].forEach((id, side) => {
    ctx.played.add(id);
    if (!state.regionIds.includes(id)) return;
    const result = applyMatch(ctx.rng, state.teams[id], g.box[side], strength[1 - side], official);
    if (id === state.userTeamId) {
      const minutes = Object.fromEntries(g.box[side].players.map((p) => [p.id, p.sec]));
      moraleAfterMatch(state.teams[id], minutes, match.winner === id, official, strength[1 - side] - strength[side], state.captain);
      const kept = settleMinutePromises(state, state.teams[id], minutes);
      if (kept.length) (ctx.report.promises ??= []).push(...kept);
      ctx.report.userBox = g.box;
      if (g.log.length) ctx.report.moments = keyMoments(g.log, side);
      logUserGame(state, g.box[side], g.box[1 - side], official);
      ctx.report.growth.push(...result.growth);
      ctx.report.injuries.push(...result.injuries);
    }
  });
  return match;
}

const stageLabel = (c: Competition) => (c.stage === 'national' ? c.name : `${c.name} 현 예선`);

// 토너먼트 한 라운드. tierOf(남은 팀 수) = 그 라운드에서 진 팀의 성적 등급
function playKnockoutRound(state: Career, ctx: DayContext, tierOf: (size: number) => number): Round {
  const c = state.comp!;
  const size = c.bracket.length;
  const name = `${stageLabel(c)} ${roundName(size)}`;
  const matches: Match[] = [];
  const winners: string[] = [];
  for (let i = 0; i < size; i += 2) {
    const [a, b] = [c.bracket[i], c.bracket[i + 1]];
    if (a === BYE || b === BYE) { winners.push(a || b); continue; } // 부전승
    const match = playMatch(state, ctx, a, b, true);
    matches.push(match);
    winners.push(match.winner);
    const loser = match.winner === match.home ? match.away : match.home;
    c.finish[loser] = size === 2 ? `${stageLabel(c)} 준우승` : `${name} 탈락`;
    c.tier[loser] = tierOf(size);
    if (size === 2) c.runnerUp = loser;
  }
  c.bracket = winners;
  const round: Round = { stage: c.stage, name, matches };
  c.rounds.push(round);
  return round;
}

// 대회의 다음 라운드 하나를 치른다
function playRound(state: Career, ctx: DayContext): Round | null {
  const c = state.comp;
  if (!c || c.stage === 'done') return null;

  if (c.stage === 'group') {
    const n = c.groupPlayed;
    const name = `${c.name} 현 예선 조별 리그 ${n + 1}차전`;
    const groups = c.groups!; // 조별 리그 단계에서는 항상 조가 편성되어 있다
    const matches: Match[] = [];
    for (const g of groups) {
      for (const [x, y] of g.schedule[n]) {
        const match = playMatch(state, ctx, x, y, true);
        g.matches.push(match);
        matches.push(match);
      }
    }
    c.groupPlayed++;
    const round: Round = { stage: 'group', name, matches };
    c.rounds.push(round);
    const tables = groups.map((g) => ({ name: g.name, table: standings(g.ids, g.matches) }));
    if (c.groupPlayed === SEASON.groupSize - 1) {
      const winners: string[] = [];
      for (const { name: groupName, table } of tables) {
        winners.push(table[0].id);
        table.slice(1).forEach((row, i) => {
          c.finish[row.id] = `${c.name} 현 예선 ${groupName} ${i + 2}위`;
          c.tier[row.id] = i === 0 ? 1 : 0;
        });
      }
      c.stage = c.format[++c.formatIndex];
      if (c.stage === 'finalLeague') c.league = { ids: winners, schedule: roundRobin(winners), played: 0, matches: [] };
      else c.bracket = winners; // playoff
    }
    return { ...round, groups: tables };
  }

  if (c.stage === 'finalLeague') {
    const L = c.league!;
    const name = `${c.name} 현 예선 결승 리그 ${L.played + 1}차전`;
    const matches = L.schedule[L.played].map(([a, b]) => playMatch(state, ctx, a, b, true));
    L.matches.push(...matches);
    L.played++;
    const round: Round = { stage: 'finalLeague', name, matches };
    c.rounds.push(round);
    const table = standings(L.ids, L.matches);
    if (L.played === L.schedule.length) {
      table.forEach((row, i) => {
        c.finish[row.id] = i < c.qualifiers ? `${c.name} 진출` : `${c.name} 현 예선 결승 리그 ${i + 1}위`;
        c.tier[row.id] = 2;
      });
      c.prefChampion = table[0].id;
      setupNational(state, ctx.rng, table.slice(0, c.qualifiers).map((row) => row.id));
    }
    return { ...round, table };
  }

  if (c.stage === 'knockout' || c.stage === 'playoff') {
    const round = playKnockoutRound(state, ctx, (size) => (size >= 16 ? 0 : size === 8 ? 1 : 2));
    if (c.bracket.length === 1) {
      c.prefChampion = c.bracket[0];
      c.finish[c.prefChampion] = `${c.name} 진출`;
      c.tier[c.prefChampion] = 2;
      const reps = [c.prefChampion];
      if (c.qualifiers > 1) { reps.push(c.runnerUp!); c.finish[c.runnerUp!] = `${c.name} 진출`; }
      setupNational(state, ctx.rng, reps);
    }
    return round;
  }

  if (c.stage === 'national') {
    const round = playKnockoutRound(state, ctx, (size) => (size > 8 ? 3 : 4));
    if (c.bracket.length === 1) {
      c.champion = c.bracket[0];
      c.finish[c.champion] = `${c.name} 우승`;
      c.tier[c.champion] = 5;
      const settled = finishCompetition(state);
      if (settled.length) (ctx.report.promises ??= []).push(...settled);
    }
    return round;
  }
  return null;
}

// 전국 대회: 우리 현 대표 + 다른 현 대표들.
//   원작 데이터의 인터하이  원작 대진표 그대로 59개교. 우리 현 대표가 원작에서 그 현 대표가 있던 자리에 들어간다.
//   그 밖의 대회           16개교를 추첨한다. 같은 현의 두 팀은 결승에서만 만난다.
function setupNational(state: Career, rng: Rng, reps: string[]) {
  const c = state.comp!;
  const data = state.dataset ? DATASETS[state.dataset] : null;
  const { guests: named, slots } = nationalField(state);
  const addGuest = (team: Team) => {
    team.tactics = pickTactics(rng, team);
    state.teams[team.id] = team;
    state.guestIds.push(team.id);
    return team.id;
  };
  state.guestIds = [];
  c.stage = 'national';

  const draw = data?.draw;
  if (draw && c.key === 'interhigh' && reps.length === slots.length) {
    const slot: Record<number, string> = {};
    slots.forEach((no, i) => { slot[no] = reps[i]; });
    for (const spec of named) if (spec.draw) slot[spec.draw] = addGuest(buildSchool(rng, state, spec));
    c.bracket = [];
    for (let no = 1; no <= draw.size; no++) {
      c.bracket.push(slot[no]);
      if (draw.byes.includes(no)) c.bracket.push(BYE);
    }
    return;
  }

  // 데이터에 학교가 있으면 그중에서 뽑는다. 강호일수록 자주 나오지만 해마다 얼굴이 조금씩 바뀐다.
  const count = SEASON.nationalSize - reps.length;
  const invited = named.map((spec) => ({ spec, score: spec.prestige + rng.gauss(0, 4) })).sort((a, b) => b.score - a.score).slice(0, count);
  const prefectures = shuffle(rng, [...SEASON.otherPrefectures]);
  for (let i = 0; i < count; i++) {
    addGuest(invited[i]
      ? buildSchool(rng, state, invited[i].spec)
      : createSchool(rng, state, `${prefectures[i % prefectures.length]} 대표`, Math.round(clamp(rng.gauss(SEASON.guestPrestige + SUCCESSION.growth * (state.year - 1), 5), 45, 75) + SCHOOL.growthPerYear * seasonPart(state))));
  }
  const guests = shuffle(rng, [...state.guestIds]); // 대진 추첨
  const half = SEASON.nationalSize / 2;
  c.bracket = reps.length > 1
    ? [reps[0], ...guests.slice(0, half - 1), reps[1], ...guests.slice(half - 1)]
    : [reps[0], ...guests];
}

// 끝난 대회를 기록한다. 정산된 성적 약속을 돌려준다
function finishCompetition(state: Career) {
  const c = state.comp!;
  c.stage = 'done';
  const tier = c.tier[state.userTeamId] ?? 0;
  const settled = settleResultPromises(state, c.key, tier, c.finish[state.userTeamId] ?? TIER_LABEL[tier], (t) => GOAL_LABEL[t]);
  state.yearTiers = [...yearTiers(state), tier];
  if (state.bestTier == null || tier > state.bestTier) {
    state.bestTier = tier;
    state.bestFinish = c.finish[state.userTeamId];
  }
  for (const id of state.regionIds) {
    state.yearPoints[id] = (state.yearPoints[id] ?? 0) + SEASON.prestigeByTier[c.tier[id] ?? 0];
  }
  // 우리의 마지막 공식전을 진 상대: 다음에 만나면 설욕전이다
  const last = state.lastOfficialGame;
  if (last && !last.won && state.rivals?.[last.id]) state.rivals[last.id].ousted = { year: state.year, comp: c.name };
  delete state.lastOfficialGame;
  const awards = pickAwards(state);
  state.awards = [...(state.awards ?? []), ...awards];
  // 상을 받은 우리 선수는 사기가 오른다
  for (const id of new Set(awards.filter((a) => a.teamId === state.userTeamId).map((a) => a.id))) {
    const p = state.teams[state.userTeamId].players.find((x) => x.id === id);
    if (p) addMorale(p, AWARD.morale);
  }
  state.results.push({
    awards,
    year: state.year, key: c.key, name: c.name,
    userFinish: c.finish[state.userTeamId],
    prefChampion: state.teams[c.prefChampion!].name,
    champion: state.teams[c.champion!].name,
    national: tier >= 3, // 전국 대회에서 지거나 우승한 학교만 3 이상이다 (현 예선에서 끝나면 2 이하)
    title: c.champion === state.userTeamId,
  });
  return settled;
}

// ---------- 대회 시상 ----------
// 우리 현 선수 가운데, 이번 대회에서 minShare(가장 많이 뛴 선수의 경기 수 대비) 이상 뛴 선수만 받는다.
// MVP는 현 예선 우승 학교에서, 베스트 5는 활약(경기당 기록)에 팀 성적을 조금 더해 고른다. 기록왕은 경기당 기록 1위
export const AWARD = { minShare: 0.4, minGames: 2, tierBonus: 0.06, morale: 5, defenseSkill: 0.25, yearGames: 4, yearTierBonus: 0.05 };
export const AWARD_LABEL: Record<AwardKind, string> = { mvp: 'MVP', best5: '베스트 5', pts: '득점왕', reb: '리바운드왕', ast: '어시스트왕', dpoy: '수비상', mip: '기량발전상', rookie: '신인상' };
export const awardText = (a: Pick<Award, 'year' | 'comp' | 'kind'>) => `${a.year}년차 ${a.comp} ${AWARD_LABEL[a.kind]}`;
export const YEAR_AWARDS = '연말 시상식';
// 큰 상은 눈에 띄게 한다 (MVP·수비상·기량발전상·신인상)
export const majorAward = (k: AwardKind) => k === 'mvp' || k === 'dpoy' || k === 'mip' || k === 'rookie';
// 경기당 활약 점수 (득점·리바운드·어시스트·스틸·블록에서 놓친 슛을 뺀다)
const impact = (s: SeasonStat) => (s.pts + 1.2 * s.reb + 1.5 * s.ast + 2 * s.stl + 2 * s.blk - 0.7 * (s.fga - s.fgm)) / s.gp;
// 수비상 점수: 기록에 남는 수비(스틸·블록·리바운드)에, 기록에 잘 안 남는 대인·도움 수비 능력을 더한다
// (스틸·블록만 세면 늘 센터가 받고, 상대 에이스를 묶는 가드는 받지 못한다)
function defenseScore(state: Career, s: SeasonStat) {
  const p = state.teams[s.teamId]?.players.find((x) => x.id === s.id);
  const c = p ? composites(p) : null;
  const skill = c ? 100 * (Math.max(c.defInterior, c.defPerimeter) * 0.6 + Math.max(c.helpInterior, c.helpPerimeter) * 0.4) : 50;
  return (3.5 * s.stl + 2 * s.blk + 0.15 * s.reb) / s.gp + AWARD.defenseSkill * skill;
}
const perGame = (s: SeasonStat, k: 'pts' | 'reb' | 'ast' | 'stl' | 'blk') => (s[k] / s.gp).toFixed(1);
const defenseValue = (s: SeasonStat) => `경기당 스틸 ${perGame(s, 'stl')} · 블록 ${perGame(s, 'blk')} · 리바운드 ${perGame(s, 'reb')}`;

function pickAwards(state: Career): Award[] {
  const c = state.comp!;
  const local = Object.values(state.compStats?.stats ?? {}).filter((s) => state.regionIds.includes(s.teamId) && s.gp > 0);
  if (!local.length) return [];
  const most = Math.max(...local.map((s) => s.gp));
  const pool = local.filter((s) => s.gp >= Math.max(AWARD.minGames, Math.ceil(most * AWARD.minShare)));
  const score = (s: SeasonStat) => impact(s) * (1 + AWARD.tierBonus * (c.tier[s.teamId] ?? 0));
  const award = (s: SeasonStat, kind: AwardKind, value: string): Award => ({
    year: state.year, key: c.key, comp: c.name, kind, id: s.id, name: s.name, teamId: s.teamId, team: state.teams[s.teamId]?.name ?? s.team ?? '?', value,
  });
  const per = (s: SeasonStat, k: 'pts' | 'reb' | 'ast') => (s[k] / s.gp).toFixed(1);
  const out: Award[] = [];
  const champs = pool.filter((s) => s.teamId === c.prefChampion).sort((a, b) => impact(b) - impact(a));
  const mvp = champs[0];
  if (mvp) out.push(award(mvp, 'mvp', `경기당 ${per(mvp, 'pts')}점 ${per(mvp, 'reb')}리바운드 ${per(mvp, 'ast')}어시스트 · ${c.finish[mvp.teamId] ?? '현 예선 우승'}`));
  const five = [...(mvp ? [mvp] : []), ...pool.filter((s) => s !== mvp).sort((a, b) => score(b) - score(a))].slice(0, 5);
  for (const s of five) out.push(award(s, 'best5', `경기당 ${per(s, 'pts')}점 ${per(s, 'reb')}리바운드 ${per(s, 'ast')}어시스트`));
  const unit = { pts: '점', reb: '리바운드', ast: '어시스트' } as const;
  for (const k of ['pts', 'reb', 'ast'] as const) {
    const top = [...pool].sort((a, b) => b[k] / b.gp - a[k] / a.gp)[0];
    if (top) out.push(award(top, k, `경기당 ${per(top, k)}${unit[k]} · ${top.gp}경기`));
  }
  const dpoy = [...pool].sort((a, b) => defenseScore(state, b) - defenseScore(state, a))[0];
  if (dpoy) out.push(award(dpoy, 'dpoy', defenseValue(dpoy)));
  return out;
}

// ---------- 연말 시상식 ----------
// 졸업식 날, 한 해 공식전 기록(state.stats)으로 우리 현 선수에게 준다. 올해 가장 많이 뛴 선수의 경기 수 대비 minShare 이상, yearGames경기 이상 뛴 선수만.
// MVP는 활약에 팀의 올해 대회 성적(yearPoints)을 조금 더해 고른다. 기량발전상은 학년 첫날보다 종합이 가장 많이 오른 선수, 신인상은 1학년 가운데 활약이 가장 큰 선수
export function pickYearAwards(state: Career): Award[] {
  const local = Object.values(state.stats ?? {}).filter((s) => state.regionIds.includes(s.teamId) && s.gp > 0 && state.teams[s.teamId]?.players.some((p) => p.id === s.id));
  if (!local.length) return [];
  const most = Math.max(...local.map((s) => s.gp));
  const pool = local.filter((s) => s.gp >= Math.max(AWARD.yearGames, Math.ceil(most * AWARD.minShare)));
  if (!pool.length) return [];
  const playerOf = (s: SeasonStat) => state.teams[s.teamId].players.find((p) => p.id === s.id)!;
  const score = (s: SeasonStat) => impact(s) * (1 + AWARD.yearTierBonus * (state.yearPoints[s.teamId] ?? 0));
  const award = (s: SeasonStat, kind: AwardKind, value: string): Award => ({
    year: state.year, key: 'year', comp: YEAR_AWARDS, kind, id: s.id, name: s.name, teamId: s.teamId, team: state.teams[s.teamId]?.name ?? s.team ?? '?', value,
  });
  const line = (s: SeasonStat) => `경기당 ${perGame(s, 'pts')}점 ${perGame(s, 'reb')}리바운드 ${perGame(s, 'ast')}어시스트 · ${s.gp}경기`;
  const out: Award[] = [];
  const ranked = [...pool].sort((a, b) => score(b) - score(a));
  const mvp = ranked[0];
  out.push(award(mvp, 'mvp', line(mvp)));
  for (const s of ranked.slice(0, 5)) out.push(award(s, 'best5', line(s)));
  const unit = { pts: '점', reb: '리바운드', ast: '어시스트' } as const;
  for (const k of ['pts', 'reb', 'ast'] as const) {
    const top = [...pool].sort((a, b) => b[k] / b.gp - a[k] / a.gp)[0];
    out.push(award(top, k, `경기당 ${perGame(top, k)}${unit[k]} · ${top.gp}경기`));
  }
  const dpoy = [...pool].sort((a, b) => defenseScore(state, b) - defenseScore(state, a))[0];
  out.push(award(dpoy, 'dpoy', defenseValue(dpoy)));
  // 기량발전상: 학년 첫날의 종합이 있는 선수만 (그 기능 전의 저장이면 건너뛴다)
  const start = state.yearStart ?? {};
  const grown = local.filter((s) => s.gp >= AWARD.minGames && start[s.id] != null).map((s) => ({ s, from: start[s.id], to: overall(playerOf(s)) })).sort((a, b) => b.to - b.from - (a.to - a.from));
  if (grown[0] && grown[0].to > grown[0].from) out.push(award(grown[0].s, 'mip', `종합 ${grown[0].from} → ${grown[0].to} (+${grown[0].to - grown[0].from}) · ${grown[0].s.gp}경기`));
  const rookie = local.filter((s) => s.gp >= AWARD.minGames && playerOf(s).year === 1).sort((a, b) => impact(b) * Math.sqrt(b.gp) - impact(a) * Math.sqrt(a.gp))[0];
  if (rookie) out.push(award(rookie, 'rookie', line(rookie)));
  return out;
}

// 끝난 대회에서 내 팀이 전국 대회에 나갔는지(national), 전국에서 우승했는지(title).
// 성적 문구의 끝이 '우승'인지로 세면 '현 예선 준우승'까지 전국 우승이 된다. 결과에 적어 둔 값을 쓰고,
// 그 값이 없는 예전 저장은 문구의 정확한 형식으로 읽는다: 현 예선에서 끝난 성적에는 늘 '현 예선'이 들어가고, 전국 우승은 정확히 '대회 이름 우승'이다
// 상대 분석 진행을 어디서나 같은 말로 적는다: '분석 1일 완료 · 2일 더 가능'
// (전에는 화면마다 분모가 달랐다: 홈은 최대 일수, 훈련·소식은 이번 경기 전에 채울 수 있는 일수)
export function prepProgress(prep: Pick<PrepInfo, 'days' | 'daysUntil'> & { reachDays?: number }): string {
  const done = prep.days > 0 ? `분석 ${prep.days}일 완료` : '아직 분석 안 함';
  if (prep.daysUntil === 0) return done;
  const more = Math.max(0, (prep.reachDays ?? PREPARATION.maxDays) - prep.days);
  if (more > 0) return `${done} · ${more}일 더 가능`;
  return prep.days >= PREPARATION.maxDays ? `${done} · 준비 끝` : `${done} · 더 분석할 날 없음`;
}

export function finishFlags(r: CompetitionResult): { national: boolean; title: boolean } {
  const text = r.userFinish ?? '';
  return {
    national: r.national ?? (text !== '' && !text.includes('현 예선')),
    title: r.title ?? text === `${r.name} 우승`,
  };
}

// 감독 이력 한 줄 (커리어가 끝난 뒤에 부른다)
export function careerRecord(state: Career): CareerRecord {
  const team = state.teams[state.userTeamId];
  const flags = state.results.map(finishFlags);
  const rank = (i: number) => (flags[i].title ? 3 : flags[i].national ? 2 : state.results[i].prefChampion === team.name ? 1 : 0);
  const bestAt = state.results.reduce((b, _, i) => (b < 0 || rank(i) > rank(b) ? i : b), -1);
  const alumni = state.alumni ?? [];
  const grown = alumni.filter((a) => a.from?.joined).reduce<typeof alumni[number] | null>((t, a) => (!t || a.ovr - a.from!.ovr > t.ovr - t.from!.ovr ? a : t), null);
  const star = alumni.reduce<typeof alumni[number] | null>((t, a) => (!t || a.ovr > t.ovr ? a : t), null);
  const ours = (state.awards ?? []).filter((a) => a.teamId === state.userTeamId);
  return {
    id: `${Date.now().toString(36)}-${state.seed}`,
    endedAt: new Date().toISOString(),
    team: team.name, prefecture: state.prefecture, original: Boolean(state.dataset),
    term: campaignYears(state), served: state.fired ?? Math.min(state.year, campaignYears(state)), fired: Boolean(state.fired),
    titles: flags.filter((f) => f.title).length,
    nationals: flags.filter((f) => f.national).length,
    prefTitles: state.results.filter((r) => r.prefChampion === team.name).length,
    trophies: state.results.filter((_, i) => flags[i].title).map((r) => `${r.year}년차 ${r.name} 우승`),
    best: bestAt >= 0 ? `${state.results[bestAt].year}년차 ${state.results[bestAt].userFinish}` : '-',
    prestige: [state.startPrestige ?? null, team.prestige],
    trust: state.trust ?? 50,
    grown: grown && grown.ovr > grown.from!.ovr ? { name: grown.name, from: grown.from!.ovr, to: grown.ovr } : undefined,
    star: star ? { name: star.name, ovr: star.ovr } : undefined,
    mvps: ours.filter((a) => a.kind === 'mvp' && a.key !== 'year').length, awards: ours.length,
  };
}

// 오늘 내 팀이 치를 경기. 없으면 null
function userPairing(state: Career): { home: string; away: string; official: boolean; label: string } | null {
  const day = state.calendar[state.dayIndex];
  const me = state.userTeamId;
  if (!day) return null;
  if (day.type === 'practice') return { home: me, away: day.opponentId!, official: false, label: '연습 경기' };
  if (day.type !== 'official') return null;
  // 대회 날인데 우리 경기가 없으면 감독이 잡은 연습 경기를 한다
  return officialPairing(state) ?? (day.friendly ? { home: me, away: day.friendly, official: false, label: '연습 경기' } : null);
}

// 대회 진행 상황으로 본 내 팀의 다음 공식전 대진 (대회 중이 아니거나 탈락했으면 null)
// 내 팀을 늘 첫 번째(home)로 놓는다: 경기 화면·점수판·기록에서 우리 팀이 항상 왼쪽에 온다 (playMatch도 같은 순서로 맞춘다)
function officialPairing(state: Career): { home: string; away: string; official: boolean; label: string } | null {
  const p = officialPairingRaw(state);
  return p && p.away === state.userTeamId ? { ...p, home: p.away, away: p.home } : p;
}
function officialPairingRaw(state: Career): { home: string; away: string; official: boolean; label: string } | null {
  const me = state.userTeamId;
  const c = state.comp;
  if (!c) return null;
  if (c.stage === 'group') {
    const group = c.groups!.find((g) => g.ids.includes(me))!;
    const pair = group.schedule[c.groupPlayed].find((p) => p.includes(me))!;
    return { home: pair[0], away: pair[1], official: true, label: `${c.name} 현 예선 ${group.name} ${c.groupPlayed + 1}차전` };
  }
  if (c.stage === 'finalLeague') {
    const league = c.league!;
    const pair = league.schedule[league.played].find((p) => p.includes(me));
    return pair ? { home: pair[0], away: pair[1], official: true, label: `${c.name} 현 예선 결승 리그 ${league.played + 1}차전` } : null;
  }
  if (['knockout', 'playoff', 'national'].includes(c.stage)) {
    const i = c.bracket.indexOf(me);
    if (i < 0) return null;
    const j = i - (i % 2);
    if (c.bracket[j] === BYE || c.bracket[j + 1] === BYE) return null; // 부전승: 이번 라운드는 쉰다
    return { home: c.bracket[j], away: c.bracket[j + 1], official: true, label: `${stageLabel(c)} ${roundName(c.bracket.length)}` };
  }
  return null;
}

// ---------- 진출 조건과 경우의 수 ----------
const STAGE_NAME: Partial<Record<Stage, string>> = { finalLeague: '결승 리그', playoff: '플레이오프', knockout: '토너먼트', national: '전국 대회' };
const TIEBREAK = '승수가 같으면 득실차, 다득점 순';

// 지금 대회 단계에서 다음 단계로 가는 규칙 (대회 화면에 적는다)
export function stageRule(c: Competition): string | null {
  if (c.stage === 'group') return `각 조 1위만 ${STAGE_NAME[c.format[c.formatIndex + 1]]}에 오릅니다 (${TIEBREAK})`;
  if (c.stage === 'finalLeague') return `결승 리그 상위 ${c.qualifiers}곳이 전국 대회에 나갑니다 (${TIEBREAK})`;
  if (c.stage === 'knockout' || c.stage === 'playoff') return `지면 탈락하는 토너먼트입니다. ${c.qualifiers > 1 ? '결승에 오른 두 학교가' : '우승한 학교만'} 전국 대회에 나갑니다`;
  if (c.stage === 'national') return '지면 탈락하는 토너먼트입니다';
  return null;
}

// 리그 단계(조별·결승 리그)에서 우리 학교의 진출 경우의 수. 리그 단계가 아니거나, 우리가 없거나, 남은 경기가 없으면 null
export function userOutlook(state: Career): (Outlook & { next: string }) | null {
  const c = state.comp;
  const me = state.userTeamId;
  if (c?.stage === 'group') {
    const g = c.groups?.find((x) => x.ids.includes(me));
    const o = g && leagueOutlook(g.ids, g.matches, g.schedule.slice(c.groupPlayed), me, 1);
    return o ? { ...o, next: STAGE_NAME[c.format[c.formatIndex + 1]] ?? '다음 단계' } : null;
  }
  if (c?.stage === 'finalLeague' && c.league) {
    const o = leagueOutlook(c.league.ids, c.league.matches, c.league.schedule.slice(c.league.played), me, c.qualifiers);
    return o ? { ...o, next: '전국 대회' } : null;
  }
  return null;
}

// 경우의 수를 한 줄로. today: 오늘이 그 경기 날이다 ("오늘 이기면")
export function outlookText(o: Outlook & { next: string }, today = false) {
  if (o.status === 'in') return `${o.next} 진출 확정`;
  if (o.status === 'out') return `탈락 확정 · ${o.next}에는 오르지 못합니다 (남은 경기는 순위 싸움)`;
  const when = today ? '오늘' : '다음 경기에서';
  const win = o.winNext === 'in' ? `${when} 이기면 ${o.next} 진출 확정`
    : o.winAll === 'in' ? `남은 ${o.left}경기를 다 이기면 자력 진출`
    : `${o.left > 1 ? '다 이겨도' : '이겨도'} 다른 경기 결과나 득실차에 달려 있습니다`;
  const lose = o.loseNext === 'out' ? `${when} 지면 탈락` : '지더라도 다른 경기 결과에 따라 기회가 남습니다';
  return `${win} · ${lose}`;
}

// 내 팀이 이번 라운드를 부전승으로 쉬는지
export function userHasBye(state: Career) {
  const c = state.comp;
  if (!c || c.stage !== 'national') return false;
  const i = c.bracket.indexOf(state.userTeamId);
  return i >= 0 && c.bracket[i ^ 1] === BYE;
}

// ---------- 하루 진행 ----------

// 내 팀이 실제로 뛰는(지금 알기로 뛸 수 있는) 남은 경기일의 달력 위치. 탈락한 대회의 남은 공식전 날은 건너뛴다.
export function userMatchDays(state: Career): number[] {
  const days: number[] = [];
  const bye = userHasBye(state);
  const alive = bye || officialPairing(state) !== null; // 지금 대회에서 아직 다음 경기가 있다
  let newCompetition = false; // 그 날까지 새 대회가 시작되면 다시 처음부터 뛴다
  let skip = bye ? 1 : 0; // 부전승이면 다음 공식전 날은 경기가 없다
  for (let i = state.dayIndex; i < state.calendar.length; i++) {
    const d = state.calendar[i];
    if (i > state.dayIndex && d.start) newCompetition = true;
    if (d.type === 'official' && !newCompetition && skip-- > 0) continue;
    if (d.type === 'practice' || (d.type === 'official' && (alive || newCompetition))) days.push(i);
  }
  return days;
}

// 지금 대회에서 상대가 이미 정해진 내 팀의 공식전: 달력 위치 → 상대 학교 id.
// 조별 리그와 결승 리그는 남은 경기의 상대를 모두 알고, 토너먼트는 다음 경기만 안다.
export function knownOpponents(state: Career): Record<number, string> {
  return Object.fromEntries(Object.entries(knownFixtures(state)).map(([i, f]) => [i, f.id]));
}
// 상대가 정해진 공식전의 상대와 이름 (달력 순번 -> { 상대, '인터하이 현 예선 C조 2차전' })
export function knownFixtures(state: Career): Record<number, { id: string; label: string }> {
  const out: Record<number, { id: string; label: string }> = {};
  const me = state.userTeamId;
  const c = state.comp;
  if (!c || c.stage === 'done') return out;
  const other = (pair?: string[]) => (pair ? (pair[0] === me ? pair[1] : pair[0]) : null);
  let rounds: ({ id: string; label: string } | null)[] = [];
  const fixture = (id: string | null, label: string) => (id ? { id, label } : null);
  if (c.stage === 'group') {
    const group = c.groups!.find((g) => g.ids.includes(me));
    if (group) rounds = group.schedule.slice(c.groupPlayed).map((r, k) => fixture(other(r.find((p) => p.includes(me))), `${c.name} 현 예선 ${group.name} ${c.groupPlayed + k + 1}차전`));
  } else if (c.stage === 'finalLeague') {
    rounds = c.league!.schedule.slice(c.league!.played).map((r, k) => fixture(other(r.find((p) => p.includes(me))), `${c.name} 현 예선 결승 리그 ${c.league!.played + k + 1}차전`));
  } else {
    const pairing = officialPairing(state);
    rounds = [pairing ? fixture(other([pairing.home, pairing.away]), pairing.label) : null];
  }
  // 대진이 미리 발표된 대회는 아직 시작 전이므로, 그 대회의 시작일 하나는 지나가도 된다
  let starts = c.rounds.length ? 0 : 1;
  for (let i = state.dayIndex; i < state.calendar.length && rounds.length; i++) {
    const d = state.calendar[i];
    if (i > state.dayIndex && d.start && starts-- <= 0) break;
    if (d.type !== 'official') continue;
    const f = rounds.shift();
    if (f) out[i] = f;
  }
  return out;
}

// 다음 경기일까지 남은 날 (0이면 오늘). 남은 경기가 없으면 null
function nextMatchIn(state: Career) {
  const next = userMatchDays(state)[0];
  return next == null ? null : next - state.dayIndex;
}

// 올해 내 팀의 경기가 모두 끝난 뒤 남은 날은, 다른 학교의 대회 이름 대신 다음 해를 준비하는 기간으로 보여 준다.
// (임기 마지막 해에는 이런 날이 없다: playDay가 마지막 경기 뒤에 곧바로 임기를 끝낸다)
export const NEW_TEAM_PHASE = '새 팀 훈련';
const seasonOver = (state: Career) => nextMatchIn(state) == null;
const phaseOf = (state: Career) => {
  const day = state.calendar[state.dayIndex];
  return day.type !== 'graduation' && seasonOver(state) && state.year < campaignYears(state) ? NEW_TEAM_PHASE : day.phase;
};
// 졸업식까지 남은 날 (0이면 오늘). 졸업식 날이 없는 예전 저장의 달력은 마지막 날 일과 뒤에 졸업한다
function daysToGraduation(state: Career) {
  const at = state.calendar.findIndex((d) => d.type === 'graduation');
  return Math.max(0, (at < 0 ? state.calendar.length : at) - state.dayIndex);
}

// 은퇴한 3학년: 졸업 때까지 명단에는 남지만 팀 훈련에서 빠진다 (state.retired인 동안의 내 팀에만 쓴다)
export const isRetired = (p: Player) => p.year >= 3;

// 우리 선수의 내 임기 중 기록 (공식전): 처음 봤을 때와 지금의 종합 능력치, 출전 수와 평균, 최다 득점 경기
function careerLine(state: Career, p: Player): FarewellLine {
  const games = (state.gameLog?.[p.id] ?? []).filter((g) => g.official);
  const avg = (k: 'pts' | 'reb' | 'ast') => (games.length ? games.reduce((sum, g) => sum + g[k], 0) / games.length : 0);
  const best = games.reduce<GameLine | null>((top, g) => (!top || g.pts > top.pts ? g : top), null);
  const first = p.joined?.ovr ?? state.trend?.[p.id]?.[0]?.ovr;
  return {
    id: p.id, name: p.name, pos: p.pos, ovr: overall(p),
    from: first == null ? undefined : { ovr: first, joined: !!p.joined },
    games: games.length, pts: avg('pts'), reb: avg('reb'), ast: avg('ast'),
    best: best && best.pts > 0 ? { pts: best.pts, opponent: best.opponent, year: best.year } : undefined,
  };
}

// 우리 학교와 상대의 맞대결 전적에 한 경기를 더한다
// 설욕전: 지난 대회에서 우리를 떨어뜨렸거나 공식전에서 우리가 밀리는 학교와의 공식전.
// 이기면 팀 사기가 더 오르고(morale), 우리를 떨어뜨린 기록은 지운다. 떨어뜨린 기억은 이듬해까지만 간다(memory)
export const GRUDGE = { losses: 3, morale: 4, memory: 1 };
export function grudgeOf(state: Career, oppId: string): string | null {
  const r = state.rivals?.[oppId];
  if (!r) return null;
  if (r.ousted && state.year - r.ousted.year <= GRUDGE.memory) return `${r.ousted.year}년차 ${r.ousted.comp}에서 우리를 떨어뜨린 학교`;
  if (r.l >= GRUDGE.losses && r.l >= r.w + 2) return `공식전 ${r.w}승 ${r.l}패로 밀리는 상대`;
  return null;
}

function recordMeeting(state: Career, oppId: string, m: Meeting, official: boolean) {
  const r = ((state.rivals ??= {})[oppId] ??= { name: state.teams[oppId].name, w: 0, l: 0, pw: 0, pl: 0 });
  const won = m.us > m.them;
  if (official) { if (won) r.w++; else r.l++; r.lastOfficial = m; }
  else { if (won) r.pw++; else r.pl++; r.lastPractice = m; }
}

// 졸업하는 우리 선수를 졸업생 명부에 남긴다 (경기 기록을 지우기 전에)
// 한 선수가 받은 상 (오래된 것부터)
export const playerAwards = (state: Career, id: string) => (state.awards ?? []).filter((a) => a.id === id);

function recordAlumni(state: Career, leaving: Player[]) {
  if (!leaving.length) return;
  state.alumni = [...(state.alumni ?? []), ...leaving.map((p) => ({
    ...careerLine(state, p),
    since: Math.max(1, state.year - (p.year - 1)), graduated: state.year, trait: p.trait,
    scouted: p.joined?.scouted, star: p.joined?.star,
    awards: playerAwards(state, p.id).map(awardText),
  }))];
}

// 은퇴하는 3학년의 기록 (내 임기 중 공식전)
function farewellOf(state: Career): Farewell {
  const me = state.userTeamId;
  const players = state.teams[me].players.filter(isRetired).map((p) => careerLine(state, p)).sort((a, b) => b.ovr - a.ovr);
  return {
    year: state.year, final: state.year >= campaignYears(state),
    finish: state.comp?.finish[me] ?? null,
    daysLeft: daysToGraduation(state),
    players,
  };
}

// 오늘의 일정
export function today(state: Career): Today | null {
  if (state.finished) return null;
  const day = state.calendar[state.dayIndex];
  const pairing = userPairing(state);
  let userMatch: UserMatchInfo | null = null;
  if (pairing) {
    const opponentId = pairing.home === state.userTeamId ? pairing.away : pairing.home;
    userMatch = {
      label: pairing.label, official: pairing.official, opponentId, opponent: state.teams[opponentId].name, opponentOverall: teamOverall(state.teams[opponentId]),
      opener: pairing.official && !state.comp?.rounds.length,
    };
  }
  return {
    year: state.year, day: state.dayIndex + 1, of: state.calendar.length,
    phase: phaseOf(state), type: day.type, camp: day.camp, prep: upcomingOfficial(state),
    daysToNextMatch: nextMatchIn(state), // 0이면 오늘이 경기일. 남은 경기가 없으면 null
    daysToGraduation: daysToGraduation(state),
    // 공식전 날인데 내 팀 경기가 없으면(탈락) 훈련일이 된다
    userTrains: !pairing && day.type !== 'graduation',
    userMatch,
    free: freeDay(state) || undefined,
    scrimmage: (freeDay(state) && day.scrimmage) || undefined,
  };
}

// 오늘 경기를 직접 지휘하기 위한 경기 객체를 만든다. 끝낸 뒤 playDay(state, { match })로 넘긴다.
export function prepareUserMatch(state: Career): UserMatch | null {
  const pairing = userPairing(state);
  if (!pairing) return null;
  const side = pairing.home === state.userTeamId ? 0 : 1;
  const game = createGame(state.teams[pairing.home], state.teams[pairing.away], {
    seed: rngFor(state).int(0, 2 ** 31), log: true, manual: side === 0 ? [true, false] : [false, true],
    prep: prepFor(state, pairing.home, pairing.away, pairing.official),
  });
  return { game, side, home: pairing.home, away: pairing.away, label: pairing.label };
}

// 하루를 진행한다.
//   decision.program / decision.intensity : 오늘의 팀 훈련 (school.ts의 PROGRAMS, INTENSITY)
//   decision.match                        : prepareUserMatch로 만들어 직접 지휘한 경기
// ---------- 연습 경기 상대 고르기 ----------
// 연습 경기 날에는 정해진 상대 대신 현 안의 가장 강한 학교·가장 약한 학교, 대진이 나왔으면 다음 공식전 상대와 붙을 수 있다.
// 강한 상대는 경기 경험이 크고(opponentLearning) 이기면 사기가 크게 오르지만, 지면 조금 떨어진다. 약한 상대는 그 반대다.
// 다음 공식전 상대와 붙으면 상대 분석 하루치(scoutDays)를 얻는다
export const PRACTICE = { scoutDays: 1 };
export interface PracticeOption {
  id: string; name: string; overall: number;
  learn: number; // 경기 경험 배율
  win: number; lose: number; // 이기거나 졌을 때의 팀 사기 변화
  scheduled: boolean; // 원래 정해진 상대
  scout: boolean; // 다음 공식전 상대 (분석 하루치)
}
export function practiceOptions(state: Career): PracticeOption[] {
  const day = state.calendar[state.dayIndex];
  if (state.finished || !day) return [];
  const free = freeDay(state);
  if (!free && (day.type !== 'practice' || !day.opponentId)) return [];
  if (free && friendlyBlock(state)) return [];
  const me = state.userTeamId;
  const ours = teamOverall(state.teams[me]);
  const scheduled = free ? null : day.scheduled ?? day.opponentId!;
  const allowed = free ? freeRivals(state) : state.regionIds.filter((id) => id !== me && state.teams[id]);
  const pool = allowed.map((id) => ({ id, ov: teamOverall(state.teams[id]) }));
  const ranked = [...pool].sort((a, b) => b.ov - a.ov);
  const closest = [...pool].sort((a, b) => Math.abs(a.ov - ours) - Math.abs(b.ov - ours))[0];
  const up = upcomingOfficial(state);
  const scoutId = up && up.daysUntil > 0 && allowed.includes(up.opponentId) ? up.opponentId : null;
  // 대회 날에는 정해진 상대가 없으니 전력이 비슷한 학교를 하나 더 보여 준다
  const ids = [...new Set([scheduled, ranked[0]?.id, free ? closest?.id : null, ranked[ranked.length - 1]?.id, scoutId, free ? day.friendly : null].filter((x): x is string => !!x))];
  return ids.map((id) => {
    const overall = teamOverall(state.teams[id]);
    const surprise = clamp((overall - ours) / MORALE.expectGap, -1, 1);
    return {
      id, name: state.teams[id].name, overall, learn: opponentLearning(overall, ours),
      win: MORALE.win * (1 + surprise), lose: MORALE.loss * (1 - surprise),
      scheduled: id === scheduled, scout: id === scoutId,
    };
  });
}
// 오늘 연습 경기 상대를 바꾼다 (대회 날이면 연습 경기를 잡는다). 후보가 아니면 false
export function pickPractice(state: Career, id: string) {
  const day = state.calendar[state.dayIndex];
  if (!practiceOptions(state).some((o) => o.id === id)) return false;
  if (freeDay(state)) {
    day.friendly = id;
    delete day.scrimmage;
    return true;
  }
  day.scheduled ??= day.opponentId;
  day.opponentId = id;
  return true;
}

// ---------- 대회 날의 연습 경기·자체 청백전 ----------
// 대회 날인데 우리 경기가 없으면(탈락했거나 나가지 못한 대회, 부전승) 그날 경기가 없는 현 안의 학교와 연습 경기를 잡거나,
// 우리 선수끼리 청팀·백팀으로 나눠 청백전을 할 수 있다. 잡지 않으면 평소처럼 훈련한다.
// 연습 경기는 경기 경험이 훈련 하루보다 커서, 빈 날마다 잡으면 한 해 선수 평균 성장이 6.7 → 8.4로 너무 커졌다. 단계마다 1번이면 7.5 (scratch free-check3).
// 다른 학교도 대회 기간이라 받아 주는 곳이 많지 않다는 뜻으로 일정 한 단계(현 예선, 전국 대회…)마다 friendlies번까지만 잡는다.
// 청백전은 훈련 대신 모두가 고르게 뛰어 경기 경험을 얻는다 (벤치 선수가 뛸 기회). learn배만 배워 성장은 훈련 하루와 비슷하고(빈 날마다 하면 6.7 → 6.9), 즐거운 날이라 모두 사기가 조금 오른다(morale, 가장 잘한 선수는 mvpMorale 더)
export const FREE_DAY = { friendlies: 1, scrimmageMin: 10, learn: 0.3, morale: 1, mvpMorale: 2 };
// 오늘 연습 경기를 잡을 수 없는 이유 (잡을 수 있거나 이미 잡았으면 null)
export function friendlyBlock(state: Career): string | null {
  const day = state.calendar[state.dayIndex];
  if (!freeDay(state) || day.friendly) return null;
  return friendliesUsed(state) >= FREE_DAY.friendlies ? `이번 일정 단계(${day.phase})의 연습 경기 ${FREE_DAY.friendlies}번을 모두 치렀습니다. 다른 학교도 대회 중이라 더는 받아 주는 곳이 없습니다.` : null;
}
// 이번 일정 단계에서 이미 치른 연습 경기 수 (지나간 날에 남은 friendly 표시로 센다)
export function friendliesUsed(state: Career) {
  const phase = state.calendar[state.dayIndex]?.phase;
  return state.calendar.filter((x, i) => i < state.dayIndex && x.phase === phase && x.friendly).length;
}
export function freeDay(state: Career) {
  const day = state.calendar[state.dayIndex];
  return !state.finished && day?.type === 'official' && !officialPairing(state);
}
// 오늘 대회 경기가 없는 현 안의 학교
function freeRivals(state: Career) {
  const c = state.comp;
  const busy = new Set<string>();
  if (c && c.stage === 'group') for (const g of c.groups ?? []) for (const p of g.schedule[c.groupPlayed] ?? []) p.forEach((id) => busy.add(id));
  else if (c && c.stage === 'finalLeague' && c.league) for (const p of c.league.schedule[c.league.played] ?? []) p.forEach((id) => busy.add(id));
  else if (c && ['knockout', 'playoff', 'national'].includes(c.stage)) c.bracket.forEach((id) => busy.add(id));
  return state.regionIds.filter((id) => id !== state.userTeamId && state.teams[id] && !busy.has(id));
}
// 청백전을 할 수 없는 이유 (할 수 있으면 null)
export function scrimmageBlock(state: Career): string | null {
  if (!freeDay(state)) return '대회 날 우리 경기가 없을 때만 할 수 있습니다.';
  const fit = state.teams[state.userTeamId].players.filter((p) => !p.injuredDays && !(state.retired && isRetired(p)));
  if (fit.length < FREE_DAY.scrimmageMin) return `뛸 수 있는 선수가 ${FREE_DAY.scrimmageMin}명은 있어야 합니다 (지금 ${fit.length}명).`;
  return null;
}
export function bookScrimmage(state: Career, on: boolean) {
  const day = state.calendar[state.dayIndex];
  if (on && scrimmageBlock(state)) return false;
  if (!freeDay(state)) return false;
  if (on) { day.scrimmage = true; delete day.friendly; } else { delete day.scrimmage; delete day.friendly; }
  return true;
}
// 청백전: 실력 순으로 지그재그로 나눠(1·4·5·8… / 2·3·6·7…) 두 팀을 만들고 한 경기를 치른다
function scrimmage(state: Career, ctx: DayContext, team: Team): ScrimmageReport {
  const fit = team.players.filter((p) => !p.injuredDays && !(state.retired && isRetired(p))).sort((a, b) => overall(b) - overall(a));
  const sides: Player[][] = [[], []];
  fit.forEach((p, i) => sides[[0, 1, 1, 0][i % 4]].push(p));
  const tactics = { ...team.tactics, keyPlayerId: null, denyPlayerId: null, denyDefenderId: null };
  const half = (players: Player[], name: string, key: string): Team => ({ ...team, id: `${team.id}:${key}`, name, players: [...players], lineup: undefined, tactics });
  const blue = half(sides[0], '청팀', 'blue');
  const white = half(sides[1], '백팀', 'white');
  setLineup(blue);
  setLineup(white);
  const g = simulateGame(blue, white, { seed: ctx.rng.int(0, 2 ** 31) });
  // 경기 경험은 훈련보다 커서(모든 능력치가 조금씩 오른다), 그대로 두면 빈 날마다 청백전이 정답이 된다. learn배만 배워 훈련 하루와 비슷하게 맞춘다
  const level = teamOverall(team);
  const results = [applyMatch(ctx.rng, team, g.box[0], level, false, FREE_DAY.learn), applyMatch(ctx.rng, team, g.box[1], level, false, FREE_DAY.learn)];
  for (const p of fit) addMorale(p, FREE_DAY.morale);
  for (const r of results) { ctx.report.growth.push(...r.growth); ctx.report.injuries.push(...r.injuries); }
  const everyone = g.box.flatMap((b) => b.players).filter((p) => p.sec > 0);
  const mvp = everyone.reduce((x, y) => (playerRating(y) > playerRating(x) ? y : x));
  const star = team.players.find((p) => p.id === mvp.id);
  if (star) addMorale(star, FREE_DAY.mvpMorale);
  const lines = [...everyone].sort((a, b) => b.pts - a.pts).slice(0, 3).map((p) => `${p.name} ${p.pts}점 ${p.orb + p.drb}리바운드 ${p.ast}어시스트`);
  return { blue: g.score.home, white: g.score.away, blueNames: sides[0].map((p) => p.name), whiteNames: sides[1].map((p) => p.name), mvp: mvp.name, lines };
}

// 다음 공식전과 준비 상황. 대진이 아직 정해지지 않았으면 null
export function upcomingOfficial(state: Career): PrepInfo | null {
  const next = state.calendar.findIndex((d, i) => i >= state.dayIndex && d.type === 'official');
  if (next < 0) return null;
  const pairing = officialPairing(state);
  if (!pairing) return null;
  const opponentId = pairing.home === state.userTeamId ? pairing.away : pairing.home;
  const days = Math.min(PREPARATION.maxDays, state.prep?.[opponentId] ?? 0);
  const daysUntil = next - state.dayIndex;
  return {
    opponentId, opponent: state.teams[opponentId].name, label: pairing.label, daysUntil, days,
    bonus: prepBonus(state, opponentId),
    canScout: daysUntil >= 1 && daysUntil <= PREPARATION.window && days < PREPARATION.maxDays,
    reachDays: Math.min(PREPARATION.maxDays, days + Math.min(daysUntil, PREPARATION.window)),
  };
}

export function playDay(state: Career, decision: DayDecision = {}): DayReport | null {
  if (state.finished) return null;
  const day = state.calendar[state.dayIndex];
  const upcoming = upcomingOfficial(state); // 오늘 상대 분석을 하면 이 상대에 대한 준비가 쌓인다
  const report: DayReport = {
    year: state.year, day: state.dayIndex + 1, of: state.calendar.length, phase: phaseOf(state), type: day.type,
    round: null, practice: null, training: null, userBox: null, growth: [], injuries: [],
    competitionEnd: null, yearEnd: null, scout: null,
  };
  const ctx: DayContext = { rng: rngFor(state), pre: decision.match ?? null, played: new Set(), report };
  // 주장이 졸업했으면(또는 예전 저장이면) 부원들이 새 주장을 뽑는다
  const named = ensureCaptain(state);
  if (named) report.captain = named.name;
  recordTrend(state, state.dayIndex); // 처음 보는 선수는 오늘 일과 전의 값이 기준점이 된다

  if (day.type === 'official') {
    const before = state.results.length;
    report.round = playRound(state, ctx);
    if (state.results.length > before) report.competitionEnd = state.results[state.results.length - 1];
  }
  if (day.type === 'practice') report.practice = playMatch(state, ctx, state.userTeamId, day.opponentId!, false);
  // 대회 날에 잡은 연습 경기 (상대가 오늘 대회 경기를 치렀으면 하지 않는다)
  else if (day.type === 'official' && day.friendly && !ctx.played.has(state.userTeamId) && !ctx.played.has(day.friendly)) {
    report.practice = playMatch(state, ctx, state.userTeamId, day.friendly, false);
  } else delete day.friendly; // 치르지 못한 연습 경기는 횟수에 넣지 않는다

  // 경기가 없는 팀은 훈련한다. AI는 경기 전날이면 컨디션을 조절한다.
  const tomorrow = state.calendar[state.dayIndex + 1];
  for (const id of state.regionIds) {
    if (ctx.played.has(id) || day.type === 'graduation') continue; // 졸업식 날은 모두 쉰다
    const team = state.teams[id];
    const mine = id === state.userTeamId;
    const matchTomorrow = tomorrow?.type === 'official' || (mine && tomorrow?.type === 'practice');
    let choice: TrainingChoice = mine && decision.program
      ? { program: decision.program, intensity: decision.intensity ?? 'normal' }
      : aiTraining(ctx.rng, team, matchTomorrow, mine);
    if (mine && state.forcedRest) choice = { program: 'rest', intensity: 'normal' }; // 사건의 결과로 오늘은 쉰다
    else if (mine && day.scrimmage && !scrimmageBlock(state)) {
      report.scrimmage = scrimmage(state, ctx, team); // 훈련 대신 청백전
      continue;
    }
    const coach = mine ? staffEffects(state.staff ?? []) : aiStaffEffects(team.prestige);
    const result = trainTeam(ctx.rng, team, choice.program, choice.intensity, { camp: day.camp, skip: mine && state.retired ? isRetired : undefined, coach, loose: mine && decision.program ? GROWTH.lowOvr.mine : undefined });
    if (mine) {
      moraleAfterTraining(team, choice.program, choice.intensity);
      if (choice.program === 'scout' && upcoming?.canScout) {
        const days = upcoming.days + 1;
        state.prep = { ...state.prep, [upcoming.opponentId]: days };
        report.scout = upcomingOfficial(state);
      }
      report.training = choice;
      report.growth.push(...result.growth);
      report.injuries.push(...result.injuries);
    }
  }

  for (const id of state.regionIds) {
    overnight(state.teams[id]);
    setLineup(state.teams[id]);
  }
  moraleOvernight(state.teams[state.userTeamId], state.captain);
  delete state.forcedRest;
  delete state.event; // 고르지 않고 넘어간 사건은 사라진다
  recordTrend(state, state.dayIndex + 1);
  state.dayIndex++;
  // 올해 내 팀의 마지막 경기가 끝났다: 3학년은 이 경기를 끝으로 은퇴한다 (졸업으로 명단에서 빠지기 전에 돌아본다)
  if (!state.retired && seasonOver(state)) {
    state.retired = true;
    const farewell = farewellOf(state);
    if (farewell.players.length) report.farewell = farewell;
  }
  if (state.dayIndex >= state.calendar.length) report.yearEnd = endYear(state, ctx.rng);
  else { const draw = announceDraw(state, ctx.rng); if (draw) report.draw = draw; }
  // 임기 마지막 해: 내 팀의 마지막 경기가 끝났으면 남은 날의 훈련은 어디에도 쓰이지 않는다.
  // 남은 대회만 마저 치르고 곧바로 임기를 끝낸다 (대회 결과와 임기 결산은 오늘의 보고에 싣는다).
  if (!state.finished && state.year >= campaignYears(state) && seasonOver(state)) {
    const rest = playDay(state, { events: false });
    report.competitionEnd ??= rest?.competitionEnd ?? null;
    report.yearEnd = rest?.yearEnd ?? null;
  }
  // 새 날 아침: 경기가 없는 날이면 감독이 결정할 사건이 생길 수 있다
  if (!state.finished && decision.events !== false && !userPairing(state) && state.calendar[state.dayIndex].type !== 'graduation') {
    const event = rollEvent(state, ctx.rng, { nextOfficial: upcomingOfficial(state)?.daysUntil ?? null, readRepeats: tacticsRead(state).repeats });
    if (event) state.event = event;
  }
  return report;
}

// 연도 전환: 성적에 따라 학교 수준이 변하고, 3학년 졸업 -> 진급 -> 신입생 입학. 임기 마지막 해가 끝나면 캠페인 종료.
function endYear(state: Career, rng: Rng): YearSummary {
  dropPromises(state);
  const summary: YearSummary = {
    year: state.year, final: state.year >= campaignYears(state),
    results: state.results.filter((r) => r.year === state.year),
    graduates: [], recruits: [],
  };
  // 연말 시상식: 졸업하기 전에 준다 (졸업생 명부에 수상 기록이 함께 남는다)
  summary.awards = pickYearAwards(state);
  state.awards = [...(state.awards ?? []), ...summary.awards];
  for (const id of new Set(summary.awards.filter((a) => a.teamId === state.userTeamId).map((a) => a.id))) {
    const p = state.teams[state.userTeamId].players.find((x) => x.id === id);
    if (p) addMorale(p, AWARD.morale);
  }
  const scouting = summary.final ? { joined: [], missed: [] } : resolveRecruiting(state, rng); // 평가로 신임이 바뀌기 전의 가능성으로 정한다
  summary.review = reviewYear(state, summary.final); // 올해 목표를 이뤘는지
  // 올해 성적의 소문: 곧 입학하는 신입생과, 내년 한 해 동안의 유망주 영입에 반영된다 (school.ts BUZZ)
  state.buzz = buzzOf(state.yearTiers ?? [], state.teams[state.userTeamId].tradition ?? 50);
  summary.buzz = state.buzz;
  if (summary.final) {
    recordAlumni(state, state.teams[state.userTeamId].players.filter((p) => p.year >= 3)); // 임기 마지막 해의 3학년도 이날 졸업한다
    state.finished = true;
    return summary;
  }

  const comps = Object.keys(SEASON.competitions).length;
  for (const id of state.regionIds) {
    const team = state.teams[id];
    // 성적이 좋으면 오르고, 해마다 평균(50)과 그 학교의 원래 수준(전통)의 중간으로 조금씩 되돌아간다.
    // 명문은 평소처럼 이기는 동안 제 수준을 지킨다: 해남(68)은 59로 끌리지만 해마다 현 1~2위를 하면 68 안팎에 머문다.
    // (모두 50으로 되돌리면 해마다 우승해도 62쯤이라 산왕·해남이 몇 해 만에 평범한 강팀이 되고,
    //  전통 그대로 되돌리면 우승할수록 끝없이 올라 해남이 원작 시점보다 한참 강해진다)
    const mine = id === state.userTeamId;
    const before = team.prestige;
    // 내 학교가 올해 목표를 이뤘으면 수준이 아래로 되돌아가지 않고 달성 보너스도 1 더 받는다: 감독이 쌓은 성과는 학교에 남는다.
    // 다만 이미 강팀 수준(RISE.until)인 학교에는 적용하지 않는다: 명문은 해마다 목표를 이루기 쉬워 수준이 상한까지 올랐고,
    // 그만큼 강한 신입생이 들어와 해남이 4~5년차에 전력 80을 넘겼다 (훈련·영입을 빼도 같았다. scripts/balance/difficulty.ts OFF)
    const achieved = mine && (summary.review.grade ?? 0) > 0;
    const rising = achieved && team.prestige < RISE.until;
    const delta = (state.yearPoints[id] ?? 0) / comps + rng.gauss(0, 2) + (mine ? summary.review.prestigeBonus - (achieved && !rising ? RISE.bonus : 0) + (team.prestige < RISE.until ? BUZZ.prestige * Math.min(1, state.buzz ?? 0) : 0) : 0);
    const pull = (50 + ((team.tradition ?? 50) - 50) * SEASON.traditionWeight - team.prestige) * SEASON.prestigeRegression;
    const kept = rising ? Math.max(0, pull) : pull;
    team.prestige = Math.round(clamp(team.prestige + delta + kept, 30, 75));
    if (mine) summary.prestige = [before, team.prestige];

    if (mine) summary.farewell = farewellOf(state); // 명단에서 빠지기 전에 기록을 남긴다
    const leaving = team.players.filter((p) => p.year >= 3);
    if (mine) recordAlumni(state, leaving);
    team.players = team.players.filter((p) => p.year < 3);
    for (const p of team.players) { p.year++; p.condition = 100; p.injuredDays = 0; }
    const joined = mine ? scouting.joined : [];
    const originals = enrollOriginals(state, team, state.year + 1); // 올해 입학하는 원작 선수
    team.players.push(...originals, ...joined); // 원작 선수와 영입에 성공한 유망주가 먼저 자리를 차지한다
    // 올해 성적이 좋았던 학교일수록 처음부터 능력치가 높은 신입생이 올 확률이 높다
    const starChance = starRecruitChance(state.yearPoints[id] ?? 0);
    const stars: string[] = [];
    const rest = Math.max(0, SCHOOL.classSize - originals.length); // 영입한 유망주는 정원 밖이다
    const recruits = [...originals, ...joined, ...recruitClass(rng, state, team, rest, starChance, stars, mine ? state.buzz : 0)];
    // 원작 선수의 입학으로 정원이 차서 아무도 없는 포지션이 생기면 그 자리에 한 명을 더 받는다
    // (원작 2년 전의 북산은 파워포워드가 모두 3학년이라, 이듬해 원작 선수 네 명이 입학하면 강백호가 올 때까지 파워포워드가 없었다)
    // 정원 밖의 자리이므로 에이스·특급 추첨 없이 그 학교의 보통 신입생으로 받는다
    for (const pos of [1, 2, 3, 4, 5]) {
      if (team.players.some((p) => p.pos === pos)) continue;
      const extra = newPlayer(rng, state, pos, recruitLevel(team.prestige, mine ? state.buzz : 0));
      team.players.push(extra);
      recruits.push(extra);
    }
    if (mine) {
      summary.graduates = leaving; summary.recruits = recruits; summary.scouted = joined.map((p) => p.id); summary.missed = scouting.missed;
      summary.stars = stars; summary.starChance = starChance;
      // 임기 마지막 해에 돌아볼 수 있게, 입학 때의 모습을 선수에게 적어 둔다
      for (const p of recruits) p.joined = { ovr: overall(p), scouted: joined.includes(p) || undefined, star: stars.includes(p.id) || undefined };
    }
  }
  for (const id of state.guestIds) delete state.teams[id];
  state.guestIds = [];
  pruneHistory(state);
  state.year++;
  startSeason(state);
  return summary;
}

// 선수 순위 (공식전 경기당 평균). key: 'pts' | 'reb' | 'ast' | 'stl' | 'blk'
export function leaders(state: Career, key: LeaderKey, n = 5, minGames = 2): Leader[] {
  return Object.values(state.stats)
    .filter((s) => s.gp >= minGames && state.regionIds.includes(s.teamId))
    .map((s) => ({ ...s, team: state.teams[s.teamId].name, avg: s[key] / s.gp }))
    .sort((a, b) => b.avg - a.avg)
    .slice(0, n);
}

// 리더보드: 선수별 경기당 기록.
//   scope 'pref'  올해 공식전에 나온 우리 현 선수 (minGames 경기 이상)
//   scope 'comp'  지금(또는 가장 최근) 대회에 나온 모든 선수. 전국 대회에 나온 다른 현 대표도 포함한다
export function leaderboard(state: Career, scope: 'pref' | 'comp', minGames = scope === 'pref' ? 2 : 1): BoardRow[] {
  const source = scope === 'pref'
    ? Object.values(state.stats).filter((s) => state.regionIds.includes(s.teamId))
    : Object.values(state.compStats?.stats ?? {});
  const pct = (made: number, tried: number) => (tried ? (100 * made) / tried : null);
  return source.filter((s) => s.gp >= minGames).map((s) => {
    const team = state.teams[s.teamId];
    const per = (x: number) => x / s.gp;
    return {
      id: s.id, name: s.name, teamId: s.teamId, team: s.team ?? team?.name ?? '?',
      pos: s.pos ?? team?.players.find((p) => p.id === s.id)?.pos ?? 0,
      mine: s.teamId === state.userTeamId, local: state.regionIds.includes(s.teamId),
      gp: s.gp, min: per(s.sec) / 60, pts: per(s.pts), reb: per(s.reb), ast: per(s.ast), stl: per(s.stl), blk: per(s.blk),
      fg: pct(s.fgm, s.fga), tp: pct(s.tpm, s.tpa),
      fgm: per(s.fgm), fga: per(s.fga), tpm: per(s.tpm), tpa: per(s.tpa),
    };
  });
}
