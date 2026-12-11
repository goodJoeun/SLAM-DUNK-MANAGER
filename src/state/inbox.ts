// 받은 소식: 하루 결과(DayReport)를 감독에게 오는 메시지 여러 통으로 나눈다.
// 메시지는 화면에만 쓰이고 따로 저장되므로, 나중에 팀이 사라져도 읽을 수 있게 이름을 미리 풀어 둔다.
import { overall } from '@/game/match/engine';
import { scoutReport } from '@/game/coach/scouting';
import { reviewMatch } from '@/game/match/review';
import type { ScoutSection } from '@/game/coach/scouting';
import { PROGRAMS, INTENSITY, teamOverall, buzzedOvr } from '@/game/team/school';
import { CAPTAIN, josa } from '@/game/team/people';
import { GRUDGE, YEAR_AWARDS, PREPARATION, RECRUITING, campaignYears, prospectsOf, recruitChance, seasonGoal, today } from '@/game/career/season';
import { originalsEntering } from '@/game/team/dataset';
import type { Award, BoxTeam, Career, CompetitionResult, DayReport, Farewell, GrowthEvent, InjuryEvent, YearReview } from '@/game/types';

export type MessageKind = 'welcome' | 'match' | 'training' | 'round' | 'competition' | 'injury' | 'season' | 'scout' | 'event';

export interface MatchLine {
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  overtime: boolean;
  mine: boolean;
  homeId?: string; // 화면에서 바로 만든 줄에만 있다 (받은 소식에 저장된 줄에는 없다)
  awayId?: string;
}

export interface PlayerNote {
  name: string;
  pos: number;
  ovr: number;
  potential?: number;
  scouted?: boolean; // 영입 목표로 정해 데려온 신입생
  star?: boolean; // 특급 신입생
  original?: boolean; // 원작 선수 (원작 시점 전에 부임하면 입학하는 해에 들어온다)
}

export interface Message {
  id: number;
  year: number;
  day: number;
  phase: string;
  kind: MessageKind;
  from: string;
  title: string;
  summary: string;
  unread: boolean;
  box?: BoxTeam[];
  review?: string[]; // 코치 총평
  moments?: string[]; // 승부처 요약
  yearReview?: YearReview; // 연말 평가
  prestige?: [number, number]; // 학교 수준 [올해, 내년]
  won?: boolean;
  official?: boolean;
  growth?: GrowthEvent[];
  injuries?: InjuryEvent[];
  round?: { name: string; matches: MatchLine[] };
  competition?: CompetitionResult;
  awards?: Award[]; // 연말 시상식 (season.ts pickYearAwards)
  graduates?: PlayerNote[];
  recruits?: PlayerNote[];
  missed?: PlayerNote[]; // 영입 목표였지만 놓친 유망주
  starChance?: number; // 올해 성적으로 정해진 특급 신입생 확률 (신입생 한 명당)
  buzz?: [number, number, number]; // 올해 성적의 소문: [소문(0~1), 소문이 없을 때의 보통 신입생 종합, 소문이 반영된 종합]
  final?: boolean;
  farewell?: Farewell; // 3학년의 마지막 경기 (은퇴)
  results?: CompetitionResult[];
  body?: string[];
  days?: number; // 훈련 보고: 이 보고에 묶인 훈련 일수
  programs?: Record<string, number>; // 훈련 보고: 메뉴별 일수
  scout?: { opponent: string; label: string; days: number; bonus: number; players: PlayerNote[]; tactics: string; hints: string[]; sections?: ScoutSection[]; more?: boolean }; // hints: 예전 저장에 남은 코치 메모
}

export type MessageDraft = Omit<Message, 'id' | 'unread'>;

// 하루를 진행하기 전에 잡아 둔다. 진행 중에 다른 현 대표 학교가 정리될 수 있다.
export const teamNames = (career: Career): Record<string, string> =>
  Object.fromEntries(Object.values(career.teams).map((t) => [t.id, t.name]));

const RECRUIT_REMINDER = 14; // 학년 종료 며칠 전에 영입 목표를 상기시킬지

export function welcomeMessage(career: Career): MessageDraft {
  const team = career.teams[career.userTeamId];
  const d = today(career);
  return {
    year: d?.year ?? 1, day: d?.day ?? 1, phase: d?.phase ?? '',
    kind: 'welcome', from: '교장',
    title: `${team.name} 농구부 감독 부임을 환영합니다`,
    summary: `${career.prefecture}에서 ${campaignYears(career)}년 동안 팀을 이끌어 주세요.`,
    body: [
      `${team.name} 농구부를 맡아 주셔서 감사합니다. 학교의 기대 수준은 ${team.prestige}입니다.`,
      '매일 훈련 메뉴를 정하고, 경기 날에는 벤치에서 직접 지휘하거나 코치진에게 맡길 수 있습니다.',
      '한 해에 인터하이, 국민체육대회, 윈터컵 세 대회가 열립니다.',
      `올해 목표는 "${seasonGoal(career).label}"입니다. ${seasonGoal(career).times > 1 ? '한 번의 호성적으로는 부족하고, 세 대회 중 두 번은 이 성적을 내야 합니다.' : '세 대회 중 한 번이라도 이루면 됩니다.'} 연말에 달성 여부에 따라 학교의 지원(학교 수준)이 달라지고, 학교 수준은 신입생의 질을 좌우합니다.`,
    ],
  };
}

// 올해의 중학 유망주 명단이 나왔다는 안내 (부임 첫날과 새 학년 첫날)
export function recruitMessage(career: Career): MessageDraft {
  const d = today(career);
  const best = [...prospectsOf(career)].sort((a, b) => overall(b.player) - overall(a.player))[0];
  const originals = originalsEntering(career, career.teams[career.userTeamId], career.year + 1); // 내년에 입학이 정해진 원작 선수
  return {
    year: d?.year ?? career.year, day: d?.day ?? 1, phase: d?.phase ?? '',
    kind: 'welcome', from: '코치진',
    title: '올해의 중학 유망주 명단이 나왔습니다',
    summary: `선수단 › 신입생 스카우트에서 영입 목표를 ${RECRUITING.maxTargets}명까지 정하세요.`,
    body: [
      `내년에 입학할 중학 유망주 ${prospectsOf(career).length}명을 추렸습니다. 이 중 ${RECRUITING.maxTargets}명까지 영입 목표로 정할 수 있습니다.`,
      best ? `가장 눈에 띄는 선수는 ${best.player.name}(종합 ${overall(best.player)})이고, 지금 우리 학교로 올 가능성은 ${Math.round(recruitChance(career, best) * 100)}%입니다.` : '',
      originals.length ? `내년에는 ${originals.map((p) => p.name).join(', ')}도 우리 학교에 입학합니다. 이 선수들은 영입 목표로 정하지 않아도 들어옵니다.` : '',
      '학교 수준이 높고 교장의 신임이 클수록, 지난해 대회 성적이 좋았을수록 잘 옵니다. 결과는 학년이 바뀔 때 나오고, 목표로 정하지 않은 자리는 코치가 부족한 포지션 위주로 채웁니다.',
      '선수단 화면의 "신입생 스카우트" 탭이나 홈의 팀 상태에서 정할 수 있습니다.',
    ].filter(Boolean),
  };
}

// 3학년 은퇴를 알리는 글 (받은 소식과 은퇴 창이 같이 쓴다)
// 받침에 맞춘 조사: "2위로", "탈락으로", "우승으로"
const euro = (word: string) => {
  const jong = (word.charCodeAt(word.length - 1) - 0xac00) % 28;
  return `${word}${jong === 0 || jong === 8 ? '로' : '으로'}`;
};
export const farewellLead = (f: Farewell) =>
  `${f.finish ? `${euro(f.finish)} ` : ''}올해 일정을 모두 마쳤습니다. 3학년 ${f.players.length}명이 유니폼을 벗습니다.`;
export const farewellNext = (f: Farewell) => (f.final
  ? `감독님의 ${f.year}년 임기도 이 경기와 함께 끝났습니다.`
  : f.daysLeft > 0
    ? `졸업식까지 남은 ${f.daysLeft}일 동안 3학년은 팀 훈련에서 빠지고, 1·2학년이 새 팀을 준비합니다.`
    : '곧 졸업식이 열리고, 새 학년이 시작됩니다.');

export function buildMessages(
  career: Career,
  r: DayReport,
  names: Record<string, string>,
  { training = true }: { training?: boolean } = {},
): MessageDraft[] {
  const when = { year: r.year, day: r.day, phase: r.phase };
  const me = career.userTeamId;
  const nameOf = (id: string) => career.teams[id]?.name ?? names[id] ?? '?';
  const out: MessageDraft[] = [];

  if (r.userBox) {
    const mine = r.userBox.find((t) => t.id === me);
    const opp = r.userBox.find((t) => t.id !== me);
    if (mine && opp) {
      const won = mine.score > opp.score;
      const official = r.type === 'official';
      const top = mine.players.reduce((a, b) => (b.pts > a.pts ? b : a));
      out.push({
        ...when, kind: 'match', from: '코치진',
        title: `${won ? '승리' : '패배'} · ${mine.name} ${mine.score} : ${opp.score} ${opp.name}`,
        summary: `${official ? r.round?.name ?? '공식전' : '연습 경기'} · 최다 득점 ${top.name} ${top.pts}점`,
        box: r.userBox, won, official,
        moments: r.moments,
        review: reviewMatch(mine, opp, career.teams[me].tactics, career.teams[opp.id ?? ''] ? [teamOverall(career.teams[me]), teamOverall(career.teams[opp.id!])] : undefined),
        growth: r.training ? undefined : r.growth, // 경기한 날은 훈련 대신 경기 경험으로 성장한다
      });
    }
  }

  if (r.scout) {
    const sc = r.scout;
    const opp = career.teams[sc.opponentId];
    // 오늘 분석을 마친 뒤 경기 전까지 남은 훈련일 (오늘 포함 daysUntil일 중 하루를 썼다)
    const daysLeft = Math.max(0, sc.daysUntil - 1);
    const reach = Math.min(PREPARATION.maxDays, sc.days + daysLeft);
    // 날마다 그때까지 알아낸 내용을 모두 담은 보고서를 다시 보낸다 (가장 최근 것만 보면 된다)
    out.push({
      ...when, kind: 'scout', from: '코치진',
      title: `상대 분석 보고서: ${sc.opponent} (분석 ${sc.days}일${reach > sc.days ? ` · ${reach - sc.days}일 더 가능` : ''})`,
      summary: `${sc.label} · 그 경기 능력치 +${sc.bonus.toFixed(1)}`,
      scout: {
        opponent: sc.opponent, label: sc.label, days: sc.days, bonus: sc.bonus, hints: [], more: sc.days < reach,
        ...(opp ? scoutReport(opp, sc.days) : { players: [], tactics: '', sections: [] }),
      },
    });
  }

  if (r.draw) {
    const w = r.draw;
    out.push({
      ...when, kind: 'welcome', from: '대회 운영',
      title: `${w.competition} 현 예선 대진 발표: 첫 상대 ${w.opponent}`,
      summary: `${w.daysUntil}일 뒤 ${w.label}`,
      body: [
        `${w.competition} 현 예선 대진이 나왔습니다. 우리 학교의 첫 경기는 ${w.daysUntil}일 뒤 ${w.label}, 상대는 ${w.opponent}입니다.`,
        w.group ? `${w.group.name}: ${w.group.teams.join(', ')}. 조 1위만 다음 단계로 올라갑니다.` : '지면 바로 탈락하는 토너먼트입니다.',
        `경기 전 ${PREPARATION.window}일 안의 훈련일에 훈련 대신 상대 분석을 할 수 있습니다. 대회 화면에서 전체 대진을 볼 수 있습니다.`,
      ],
    });
  }

  if (training && r.training && r.training.program !== 'scout') {
    const { program, intensity } = r.training;
    const label = program === 'rest' ? '휴식' : `${PROGRAMS[program].label} · ${INTENSITY[intensity].label}`;
    out.push({
      ...when, kind: 'training', from: '코치진',
      title: `훈련 보고: ${label}`,
      summary: milestones(r.growth) || (r.growth.length ? `능력치 상승 ${r.growth.length}건` : '눈에 띄는 변화 없음'),
      growth: r.growth, days: 1, programs: { [label]: 1 },
    });
  }

  if (r.round) {
    const matches = r.round.matches.map((m) => ({
      home: nameOf(m.home), away: nameOf(m.away), homeScore: m.homeScore, awayScore: m.awayScore,
      overtime: m.overtime, mine: m.home === me || m.away === me,
    }));
    const mine = r.round.matches.find((m) => m.home === me || m.away === me);
    out.push({
      ...when, kind: 'round', from: '대회 운영',
      title: r.round.name,
      summary: mine ? `우리 학교 ${mine.winner === me ? '승리' : '패배'} · 전체 ${matches.length}경기` : `${matches.length}경기 결과`,
      round: { name: r.round.name, matches },
    });
  }

  if (r.competitionEnd) {
    const c = r.competitionEnd;
    out.push({
      ...when, kind: 'competition', from: '대회 운영',
      title: `${c.name} 종료 · 우승 ${c.champion}`,
      summary: `우리 학교: ${c.userFinish}`,
      competition: c,
    });
  }

  if (r.injuries.length) {
    out.push({
      ...when, kind: 'injury', from: '의료진',
      title: `부상 보고: ${r.injuries.map((i) => i.name).join(', ')}`,
      summary: r.injuries.map((i) => `${i.name} ${i.days}일 결장`).join(' · '),
      injuries: r.injuries,
    });
  }

  // 부원들이 새 주장을 뽑았다
  if (r.scrimmage) {
    const s = r.scrimmage;
    out.push({
      ...when, kind: 'event', from: '코치진',
      title: `자체 청백전 · 청팀 ${s.blue} : ${s.white} 백팀`,
      summary: `가장 잘한 선수 ${s.mvp} · ${milestones(r.growth) || (r.growth.length ? `능력치 상승 ${r.growth.length}건` : '눈에 띄는 변화 없음')}`,
      body: [
        `청팀: ${s.blueNames.join(', ')}`,
        `백팀: ${s.whiteNames.join(', ')}`,
        `눈에 띈 선수: ${s.lines.join(' · ')}`,
        `가장 잘한 ${josa(s.mvp, '은', '는')} 자신감이 붙었습니다. 모두 고르게 뛰어 경기 경험을 얻었고, 즐거운 하루라 부원들의 사기가 조금 올랐습니다.`,
      ],
      growth: r.growth,
    });
  }

  if (r.captain) {
    out.push({
      ...when, kind: 'event', from: '부원들', title: `새 주장 · ${r.captain}`, summary: `부원들이 ${josa(r.captain, "을", "를")} 주장으로 뽑았습니다. 선수 카드에서 바꿀 수 있습니다.`,
      body: [
        `부원들이 ${josa(r.captain, "을", "를")} 새 주장으로 뽑았습니다.`,
        '주장이 선발로 뛰면 진 경기 뒤 팀 사기가 덜 떨어지고, 주장의 기분은 날마다 부원들에게 번집니다.',
        `다른 선수에게 맡기려면 그 선수의 카드에서 '주장으로 세우기'를 누르세요. 물러나는 주장은 서운해합니다 (사기 -${CAPTAIN.change}).`,
      ],
    });
  }

  // 설욕전에서 이겼다
  if (r.grudge?.won) {
    const g = r.grudge;
    out.push({
      ...when, kind: 'event', from: '코치진', title: `설욕했습니다 · ${g.opponent}`, summary: `${g.us} : ${g.them} 승리. ${g.reason}를 꺾었습니다.`,
      body: [`${g.reason}인 ${g.opponent}를 ${g.us} : ${g.them}으로 꺾었습니다.`, `선수들의 사기가 한층 올랐습니다 (모두 +${GRUDGE.morale}).`],
    });
  }

  // 오늘 정산된 감독의 약속
  for (const pr of r.promises ?? []) {
    out.push({ ...when, kind: 'event', from: pr.from, title: pr.title, summary: pr.lines[0], body: pr.lines });
  }

  if (r.farewell) {
    const f = r.farewell;
    out.push({
      ...when, kind: 'season', from: '코치진',
      title: '3학년의 마지막 경기',
      summary: farewellLead(f),
      body: [farewellNext(f)],
      farewell: f,
    });
  }

  // 학년이 끝나기 2주 전인데 영입 목표가 비어 있으면 한 번 알려 준다
  const left = career.calendar.length - career.dayIndex;
  if (!r.yearEnd && left === RECRUIT_REMINDER && career.year < campaignYears(career) && (career.recruitTargets?.length ?? 0) < RECRUITING.maxTargets) {
    const n = career.recruitTargets?.length ?? 0;
    out.push({
      ...when, kind: 'welcome', from: '코치진',
      title: `신입생 영입 목표가 ${n ? '한 자리 비어' : '비어'} 있습니다`,
      summary: `학년이 ${left}일 뒤에 끝납니다. 영입 목표 ${n}/${RECRUITING.maxTargets}명`,
      body: [
        `학년이 ${left}일 뒤에 끝나는데 영입 목표가 ${n}/${RECRUITING.maxTargets}명입니다. 정하지 않은 자리는 코치가 부족한 포지션 위주로 채웁니다.`,
        '선수단 화면의 "신입생 스카우트" 탭에서 정할 수 있습니다.',
      ],
    });
  }

  if (r.yearEnd) {
    const y = r.yearEnd;
    if (y.awards?.length) {
      const mvp = y.awards.find((a) => a.kind === 'mvp');
      const ours = [...new Set(y.awards.filter((a) => a.teamId === me).map((a) => a.name))];
      out.push({
        ...when, kind: 'competition', from: '현 고교농구연맹',
        title: `${YEAR_AWARDS} — ${y.year}년차 ${career.prefecture}`,
        summary: `MVP ${mvp ? `${mvp.name} (${mvp.team})` : '없음'} · ${ours.length ? `우리 학교 수상 ${ours.join(', ')}` : '우리 학교 수상자 없음'}`,
        awards: y.awards,
      });
    }
    if (y.final) {
      out.push({
        ...when, kind: 'season', from: '교장',
        title: career.fired ? `경질 — ${y.year}년차를 끝으로 감독직에서 물러납니다` : `${y.year}년의 임기를 마쳤습니다`,
        summary: career.fired ? `교장의 신임을 잃었습니다. 지난 ${y.year}년의 기록을 확인해 보세요.` : `그동안 수고 많으셨습니다. 지난 ${y.year}년의 기록을 확인해 보세요.`,
        final: true, results: career.results, yearReview: y.review,
      });
    } else {
      // 졸업식(지난 학년의 마지막 날)과 입학(새 학년 첫날)은 따로 알린다
      const now = today(career);
      const newYear = { year: now?.year ?? y.year + 1, day: now?.day ?? 1, phase: now?.phase ?? '' };
      const send = y.farewell?.players.length ? y.farewell : undefined; // 임기 중의 기록이 있으면 이름만 적는 대신 함께 돌아본다
      out.push({
        ...when, kind: 'season', from: '교장',
        title: `졸업식 — ${y.year}년차를 마쳤습니다`,
        summary: `3학년 ${y.graduates.length}명이 졸업했습니다. 올해의 평가와 대회 성적을 확인해 보세요.`,
        farewell: send,
        graduates: send ? undefined : y.graduates.map((p) => ({ name: p.name, pos: p.pos, ovr: overall(p) })),
        results: y.results, yearReview: y.review, prestige: y.prestige,
      });
      out.push({
        ...newYear, kind: 'season', from: '코치진',
        title: `${y.year + 1}년차 시작 — 신입생 ${y.recruits.length}명이 입학했습니다`,
        summary: `신입생 ${y.recruits.length}명${y.scouted?.length || y.missed?.length ? ` · 영입 목표 ${y.scouted?.length ?? 0}명 성공${y.missed?.length ? `, ${y.missed.length}명 실패` : ''}` : ''}`,
        recruits: y.recruits.map((p) => ({ name: p.name, pos: p.pos, ovr: overall(p), potential: p.potential, scouted: y.scouted?.includes(p.id), star: y.stars?.includes(p.id), original: p.fixed })),
        starChance: y.starChance,
        buzz: y.buzz && y.prestige ? [y.buzz, Math.round(buzzedOvr(y.prestige[1])), Math.round(buzzedOvr(y.prestige[1], y.buzz))] : undefined,
        missed: y.missed?.map((p) => ({ name: p.name, pos: p.pos, ovr: overall(p), potential: p.potential })),
      });
      if (career.year < campaignYears(career)) out.push(recruitMessage(career));
      out.push({
        ...newYear, kind: 'season', from: '교장',
        title: `${y.year + 1}년차 목표: ${seasonGoal(career).label}`,
        summary: seasonGoal(career).times > 1 ? '세 대회 중 두 번 이상 이뤄야 달성입니다.' : '세 대회 중 한 번이라도 이루면 달성입니다.',
        body: [
          `새 학년의 목표는 "${seasonGoal(career).label}"입니다. 지금 선수단의 전력과 학교 수준(${career.teams[me].prestige})을 현 내 다른 학교와 견주어 정했습니다.`,
          `인터하이, 국민체육대회, 윈터컵 중 ${seasonGoal(career).times > 1 ? '두 번 이상' : '한 번이라도'} 이 성적에 닿으면 됩니다. 연말에 달성 여부로 학교의 지원과 신임이 달라집니다.`,
        ],
      });
    }
  }
  return out;
}

// 눈에 띄는 성장: 능력치가 10 단위 고비(60, 70, 80...)를 넘은 것만 추린다
export function milestones(growth: GrowthEvent[]) {
  const hit = growth.filter((g) => g.to >= 60 && g.to % 10 === 0);
  return hit.slice(0, 2).map((g) => `${g.name} ${g.label} ${g.to} 돌파`).join(' · ') + (hit.length > 2 ? ` 외 ${hit.length - 2}건` : '');
}

// ---------- 받은 소식 정리 ----------
// 소식이 날마다 한 통씩 쌓이지 않도록, 새 소식을 넣기 전에 묶거나 바꿔치기할 이전 소식을 찾는다.
const weekOf = (day: number) => Math.ceil(day / 7);

// 새 소식 d가 대신할 이전 소식 (없으면 null)
export function supersedes(inbox: Message[], d: MessageDraft): Message | null {
  // 훈련 보고는 주 단위로 한 통에 모은다 (직접 지시한 훈련만. AI 코치 보고는 이미 묶여 있다)
  if (d.kind === 'training' && d.days === 1) {
    return inbox.find((m) => m.kind === 'training' && m.programs && m.year === d.year && weekOf(m.day) === weekOf(d.day)) ?? null;
  }
  // 상대 분석 보고서는 같은 상대의 최신판만 남긴다
  if (d.kind === 'scout' && d.scout) {
    return inbox.find((m) => m.kind === 'scout' && m.year === d.year && m.scout?.opponent === d.scout!.opponent && m.scout.label === d.scout!.label) ?? null;
  }
  return null;
}

// 이전 훈련 보고에 오늘 훈련을 더한다
export function mergeTraining(old: Message, d: MessageDraft): MessageDraft {
  const programs = { ...old.programs };
  for (const [label, n] of Object.entries(d.programs ?? {})) programs[label] = (programs[label] ?? 0) + n;
  const days = (old.days ?? 1) + (d.days ?? 1);
  const all = [...(old.growth ?? []), ...(d.growth ?? [])];
  const growth = all.filter((g, i) => !all.some((x, j) => j > i && x.id === g.id && x.key === g.key)); // 같은 능력치가 또 올랐으면 최근 값만
  const menu = Object.entries(programs).sort((a, b) => b[1] - a[1]).map(([label, n]) => `${label} ${n}일`).join(', ');
  return {
    ...d,
    title: `주간 훈련 보고: ${weekOf(d.day)}주차 (${days}일)`,
    summary: `${milestones(growth) || (growth.length ? `능력치 상승 ${growth.length}건` : '눈에 띄는 변화 없음')} · ${menu}`,
    growth, days, programs,
  };
}

// 우리 학교와 상관없는 참고용 소식은 읽지 않은 소식으로 세지 않는다
export const quiet = (d: MessageDraft) => d.kind === 'round' && !d.round?.matches.some((m) => m.mine);

// AI 코치에게 여러 날을 맡겼을 때의 훈련 요약
// plan: 감독이 정한 훈련으로 넘겼으면 그 훈련 (없으면 AI 코치가 맡았다)
export function trainingDigest(last: DayReport, days: number, growth: GrowthEvent[], plan: string | null = null): MessageDraft {
  return {
    year: last.year, day: last.day, phase: last.phase,
    kind: 'training', from: plan ? '코치진' : 'AI 코치',
    title: plan ? `훈련 보고 (${days}일 · ${plan})` : `AI 코치 훈련 보고 (${days}일)`,
    summary: milestones(growth) || (growth.length ? `능력치 상승 ${growth.length}건` : '눈에 띄는 변화 없음'),
    growth,
  };
}
