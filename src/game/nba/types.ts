// NBA 판(1984~)이 고교 판 위에 더하는 데이터 모양. 설계는 docs/NBA_PLAN.md.
// 경기 엔진(match/)·능력치(Ratings)·전술(Tactics)은 그대로 쓰고, 여기에는 리그·드래프트·계약처럼 프로에만 있는 것을 둔다.
import type { BasePlayer, Player, Ratings, Tactics } from '../types.ts';

export interface NbaName { kr: string; en: string }

// ---------- 구단·리그 ----------

export type Conference = 'east' | 'west';
export type Division = 'atlantic' | 'central' | 'midwest' | 'pacific';

// season: 시즌이 시작하는 해 (1984 = 1984-85 시즌). 드래프트 연도와 같다: 1984 드래프트 -> 1984 시즌
export interface FranchiseSpec {
  id: string; // 약칭 (BOS, CHI …). 연고지를 옮겨도 바뀌지 않는다
  city: NbaName;
  name: NbaName;
  conference: Conference;
  division: Division;
  from: number; // 리그에 들어오는 시즌. 1984보다 뒤면 창단 구단 (그해 확장 드래프트)
  moves?: { season: number; city: NbaName; name?: NbaName }[]; // 연고지 이전·개명
}

export interface NbaTeam {
  id: string;
  players: NbaPlayer[];
  tactics: Partial<Tactics>;
  lineup?: (string | null)[];
  prestige: number; // 구단 수준: 구단주 목표·FA 선호·AI 코치진에 쓴다 (고교 판의 학교 수준과 같은 자리)
  payroll?: number; // 3단계(계약·샐러리캡)부터
}

// ---------- 선수 ----------

// 고교 판 Player에서 학년(year)과 입학 경위(joined)를 빼고 나이·경력·계약을 더한다.
export interface NbaPlayer extends Omit<Player, 'year' | 'joined'> {
  age: number;
  exp: number; // NBA 경력(년). 0 = 신인
  // 성장 곡선: peak까지 오르고 declineAge부터 내려간다. 실제 선수는 데이터에서, 생성 선수는 무작위로
  curve: { peak: number; peakAge: number; declineAge: number };
  fragile?: number; // 부상 위험 배율 (1이 보통). 부상으로 기대에 못 미친 실존 선수는 높다
  draft?: { year: number; round: number; pick: number; teamId: string }; // 이 세계에서 실제로 뽑힌 자리
  realId?: string; // 실존 선수의 데이터 id (초상화·실제 기록 비교용)
  contract?: Contract; // 3단계부터. 없으면 구단에 묶여 있다고 본다
}

export interface Contract { salary: number; years: number; rookie?: boolean }

// ---------- 드래프트 ----------

// 데이터 파일의 드래프트 대상자 한 명. 연도별 풀은 실제 역사 그대로이고, 누가 몇 번째로 뽑는지만 이 세계의 성적이 정한다.
export interface ProspectSpec {
  id: string; // 'jordan-michael-1984'
  name: NbaName;
  pos: number; // 1 PG ~ 5 C
  age: number; // 드래프트 때 나이
  level: number; // 신인 때 종합 능력치 수준
  peak: number; // 전성기 수준 (실제 커리어에서 환산)
  // 드래프트 당시의 기대치. 실제 전성기가 여기에 못 미친 선수(기대만큼 크지 못한 선수)에게만 적는다.
  // 이 세계에서는 기대만큼 클 수도 있다 (draft.ts rollPeak). 없으면 peak와 같다고 본다
  ceiling?: number;
  // 기대에 못 미친 까닭. injury: 부상 (그렉 오든). 전성기는 ceiling으로 두고 대신 잘 다친다: 건강하게 관리하면 기대만큼 큰다
  //                    other: 그 밖 (기량·적응). 새 게임 때 peak와 ceiling 사이에서 정해진다
  shortfall?: 'injury' | 'other';
  peakAge: number;
  declineAge: number;
  consistency: number;
  tweaks: Partial<Ratings>; // 포지션 원형에서 벗어나는 개성 (고교 판 PlayerSpec.tweaks와 같은 뜻)
  real?: { pick: number; teamId: string }; // 실제 지명 (1984년은 이대로 지명한 채 시작한다. 그 뒤로는 참고·AI 평가용)
  arrives?: number; // 지명되고도 늦게 온 선수가 실제로 합류한 시즌 (예: 사보니스 1986 지명 -> 1995)
}

export interface DraftClass {
  year: number;
  prospects: ProspectSpec[]; // 실제 지명자 + 그해 미지명으로 리그에 들어온 선수
}

// 드래프트 방에 올라온 선수: 능력치를 굴려 만든 실제 선수와, 스카우트가 본 값
export interface Prospect {
  spec: ProspectSpec;
  player: BasePlayer;
  ovr: number;
  // 구단이 아는 전성기 예상치. 스카우팅을 하지 않으면 오차가 크다 (고교 판의 '입학 전에는 정확한 능력치를 모른다'와 같은 자리)
  seenPeak: Record<string, number>; // teamId -> 예상 peak
}

export interface DraftSlot {
  round: number;
  pick: number; // 라운드 안 순번
  overall: number; // 전체 순번
  originalTeamId: string; // 성적으로 이 자리를 받은 구단
  teamId: string; // 지금 이 지명권을 가진 구단 (트레이드 전에는 originalTeamId와 같다)
}

export interface DraftState {
  year: number;
  order: DraftSlot[];
  index: number; // 다음에 지명할 자리
  pool: Prospect[]; // 아직 남은 선수
  picks: { slot: DraftSlot; prospectId: string }[];
}

// 전년도 성적 한 줄: 드래프트 순서를 정하는 데 필요한 만큼만
export interface StandingLine {
  teamId: string;
  wins: number;
  losses: number;
  playoff: boolean;
}

// ---------- 시즌 ----------

export type SeasonPhase = 'preseason' | 'regular' | 'playoffs' | 'draft' | 'offseason';

export interface Series {
  round: number; // 1 = 1라운드 … 4 = 파이널
  high: string; // 상위 시드 (홈 어드밴티지)
  low: string;
  wins: [number, number];
  bestOf: 5 | 7;
}

export interface Fixture { day: number; home: string; away: string; score?: [number, number] }

// 저장되는 커리어 전체. 고교 판 Career와 나란히 두되, 화면이 함께 쓰는 필드(seed·counter·teams·userTeamId·staff·event …)는 이름을 맞춘다.
export interface NbaCareer {
  version: 1;
  seed: number;
  counter: number;
  nextId: number;
  season: number; // 1984 = 1984-85
  phase: SeasonPhase;
  userTeamId: string;
  teams: Record<string, NbaTeam>;
  freeAgents: NbaPlayer[];
  schedule: Fixture[];
  dayIndex: number;
  playoffs?: { series: Series[]; champion?: string };
  draft?: DraftState;
  pickOwners?: Record<string, string>; // `${year}-${round}-${originalTeamId}` -> 지금 가진 구단 (트레이드 단계부터)
  history: { season: number; standings: StandingLine[]; champion: string }[];
  lastSeason: number; // 마지막 시즌 (2026 = 2026-27). 이 시즌의 파이널이 끝나면 게임이 끝난다
}
