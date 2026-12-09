// 드래프트: 풀은 실제 역사, 순서는 이 세계의 전년도 성적.
//   1) draftOrder  전년도 성적 + 그 시대의 로터리 규칙으로 지명 순서를 만든다
//   2) openDraft   그해 풀(ProspectSpec)을 실제 선수로 굴려 드래프트 방을 연다
//   3) advanceDraft / userSelect  AI 구단은 스스로 뽑고, 내 차례에서 멈춘다
// 1984년은 예외다: DraftClass의 real 대로 이미 지명된 상태로 게임이 시작한다 (league.ts가 로스터에 넣는다).
import { ARCHETYPE, RATING_KEYS } from '../team/generate.ts';
import { overall } from '../match/engine.ts';
import type { Rng } from '../rng.ts';
import type { BasePlayer, Ratings } from '../types.ts';
import type { DraftClass, DraftSlot, DraftState, NbaTeam, Prospect, ProspectSpec, StandingLine } from './types.ts';

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

// ---------- 순서 ----------

// 시대별 로터리 규칙 (실제 역사).
//   1985~86  플레이오프 탈락 팀 전부를 같은 확률로 추첨해 모든 자리를 정한다
//   1987~89  같은 확률로 1~3순위만 추첨, 나머지는 성적 역순
//   1990~    가중 추첨으로 1~3순위만: 탈락 팀이 N개면 최하위가 N, 그다음이 N-1 … 의 몫
//            (1994년부터의 더 가파른 가중치와 2019년의 4자리 추첨은 5단계에서 넣는다)
export interface LotteryRule { drawn: number | 'all'; weighted: boolean }
export const lotteryRule = (year: number): LotteryRule =>
  year <= 1986 ? { drawn: 'all', weighted: false } : year <= 1989 ? { drawn: 3, weighted: false } : { drawn: 3, weighted: true };

const winPct = (s: StandingLine) => s.wins / Math.max(1, s.wins + s.losses);

// 성적이 나쁜 순. 승률이 같으면 추첨(실제로도 동전 던지기)
function worstFirst(rng: Rng, lines: StandingLine[]) {
  return lines
    .map((s) => ({ s, tie: rng.next() }))
    .sort((a, b) => winPct(a.s) - winPct(b.s) || a.tie - b.tie)
    .map((x) => x.s);
}

// year: 드래프트가 열리는 해. standings: 직전 시즌(year-1 시즌)의 성적.
// owners: 지명권 트레이드 (`${year}-${round}-${originalTeamId}` -> 지금 가진 구단). 없으면 모두 자기 지명권을 쓴다.
export function draftOrder(rng: Rng, year: number, standings: StandingLine[], rounds: number, owners: Record<string, string> = {}): DraftSlot[] {
  const rule = lotteryRule(year);
  const lottery = worstFirst(rng, standings.filter((s) => !s.playoff));
  const rest = worstFirst(rng, standings.filter((s) => s.playoff));
  const inverse = worstFirst(rng, standings); // 2라운드부터는 추첨 없이 성적 역순

  const drawn: StandingLine[] = [];
  const left = [...lottery];
  const count = rule.drawn === 'all' ? left.length : Math.min(rule.drawn, left.length);
  for (let i = 0; i < count; i++) {
    // left는 성적이 나쁜 순이다: 가중 추첨이면 맨 앞(최하위)의 몫이 가장 크다
    const weights = left.map((_, k) => (rule.weighted ? left.length - k : 1));
    drawn.push(left.splice(rng.weighted(weights), 1)[0]);
  }
  const first = [...drawn, ...left, ...rest];

  const order: DraftSlot[] = [];
  for (let round = 1; round <= rounds; round++) {
    (round === 1 ? first : inverse).forEach((s, i) => {
      order.push({
        round, pick: i + 1, overall: order.length + 1,
        originalTeamId: s.teamId, teamId: owners[`${year}-${round}-${s.teamId}`] ?? s.teamId,
      });
    });
  }
  return order;
}

// ---------- 풀 ----------

// 명세 한 줄을 능력치가 있는 선수로. 고교 판 dataset.ts의 선수 만들기와 같은 방식(포지션 원형 + tweaks)이다
function rollPlayer(rng: Rng, spec: ProspectSpec): BasePlayer {
  const ratings = {} as Ratings;
  for (const k of RATING_KEYS) {
    const base = spec.level + (k === 'ft' ? 8 : 0) + (ARCHETYPE[spec.pos][k] ?? 0) + (spec.tweaks[k] ?? 0);
    ratings[k] = Math.round(clamp(rng.gauss(base, 3), 5, 99));
  }
  return { id: spec.id, name: spec.name.kr, pos: spec.pos, ratings };
}

// 스카우팅: 구단마다 전성기 예상치가 다르다. scoutError가 작을수록 실제 peak에 가깝게 본다.
// 구단이 보는 것은 실제 전성기가 아니라 기대치(ceiling)다. 실제 지명 순위도 조금 참고한다: 역사에서 높게 뽑힌 선수는 이 세계에서도 대체로 높게 평가된다 (보위가 조던 앞에 뽑힐 수 있다)
export const SCOUT = { aiError: 6, userError: 9, perScoutDay: 2, minError: 2, realPickPull: 0.35 };

// 이 세계에서의 전성기. 실존 선수는 역사와 비슷하게(±jitter) 크고, 기대에 못 미쳤던 선수는 기대만큼 클 수도 있다.
//   부상 탓(injury): 전성기는 기대치 그대로, 대신 잘 다친다(fragile). 실제로 못 크는지는 이 세계의 부상이 정한다
//   그 밖(other):    reach 확률로 기대치까지, 아니면 실제 전성기와 기대치 사이 어딘가 (실제 쪽에 가깝게)
export const PEAK = { jitter: 2, reach: 0.3, fragile: 2.5 };
export function rollPeak(rng: Rng, spec: ProspectSpec): { peak: number; fragile?: number } {
  const ceiling = Math.max(spec.peak, spec.ceiling ?? spec.peak);
  const noise = rng.gauss(0, PEAK.jitter);
  if (ceiling === spec.peak) return { peak: Math.round(clamp(spec.peak + noise, 30, 99)) };
  if (spec.shortfall === 'injury') return { peak: Math.round(clamp(ceiling + noise, 30, 99)), fragile: PEAK.fragile };
  const t = rng.chance(PEAK.reach) ? 1 : rng.next() ** 2;
  return { peak: Math.round(clamp(spec.peak + (ceiling - spec.peak) * t + noise, 30, 99)) };
}

function seenPeak(rng: Rng, spec: ProspectSpec, error: number, classSize: number) {
  const byPick = spec.real ? 90 - (30 * (spec.real.pick - 1)) / Math.max(1, classSize - 1) : spec.level; // 1순위 90 … 마지막 순위 60
  const belief = Math.max(spec.peak, spec.ceiling ?? 0) * (1 - SCOUT.realPickPull) + byPick * SCOUT.realPickPull;
  return Math.round(clamp(rng.gauss(belief, error), 30, 99));
}

export function openDraft(rng: Rng, cls: DraftClass, order: DraftSlot[], userTeamId: string, scoutDays: Record<string, number> = {}): DraftState {
  const teamIds = [...new Set(order.map((s) => s.teamId))];
  const pool = cls.prospects.map((spec): Prospect => {
    const player = rollPlayer(rng, spec);
    const seen: Record<string, number> = {};
    for (const id of teamIds) {
      const error = id === userTeamId
        ? Math.max(SCOUT.minError, SCOUT.userError - SCOUT.perScoutDay * (scoutDays[spec.id] ?? 0))
        : SCOUT.aiError;
      seen[id] = seenPeak(rng, spec, error, cls.prospects.length);
    }
    return { spec, player, ovr: overall(player), seenPeak: seen };
  });
  return { year: cls.year, order, index: 0, pool, picks: [] };
}

// ---------- 지명 ----------

export const AI_PICK = { peak: 0.65, now: 0.35, need: 3 };

// AI 구단의 선택: 전성기 예상 + 당장의 실력 + 얕은 포지션 보강
export function aiChoice(team: Pick<NbaTeam, 'id' | 'players'>, pool: Prospect[]): Prospect {
  const depth = [0, 0, 0, 0, 0, 0];
  for (const p of team.players) depth[p.pos]++;
  const value = (x: Prospect) => AI_PICK.peak * (x.seenPeak[team.id] ?? x.spec.peak) + AI_PICK.now * x.ovr + (depth[x.spec.pos] < 2 ? AI_PICK.need : 0);
  return pool.reduce((best, x) => (value(x) > value(best) ? x : best));
}

function take(state: DraftState, prospect: Prospect) {
  const slot = state.order[state.index];
  state.pool.splice(state.pool.indexOf(prospect), 1);
  state.picks.push({ slot, prospectId: prospect.spec.id });
  state.index++;
  return { slot, prospect };
}

export const draftDone = (state: DraftState) => state.index >= state.order.length || state.pool.length === 0;
export const onTheClock = (state: DraftState) => (draftDone(state) ? null : state.order[state.index]);

// 내 차례(또는 끝)까지 AI 구단의 지명을 진행한다. 돌려주는 값: 이번에 이루어진 지명들
export function advanceDraft(state: DraftState, teams: Record<string, Pick<NbaTeam, 'id' | 'players'>>, userTeamId: string | null) {
  const made: ReturnType<typeof take>[] = [];
  while (!draftDone(state) && state.order[state.index].teamId !== userTeamId) {
    made.push(take(state, aiChoice(teams[state.order[state.index].teamId], state.pool)));
  }
  return made;
}

export function userSelect(state: DraftState, userTeamId: string, prospectId: string) {
  const prospect = state.pool.find((x) => x.spec.id === prospectId);
  if (!prospect || onTheClock(state)?.teamId !== userTeamId) return null;
  return take(state, prospect);
}
// 지명이 끝나고 남은 선수(state.pool)는 자유계약 시장으로 간다 (NbaCareer.freeAgents)
