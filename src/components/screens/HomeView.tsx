import { GOAL_LABEL, rivalPrep, tacticsRead, PREPARATION, SEASON, campaignYears, finishFlags, knownOpponents, prepProgress, seasonGoal, today, userHasBye, userMatchDays, RECRUITING, TRUST, grudgeOf, practiceOptions, PRACTICE, FREE_DAY, friendlyBlock, friendliesUsed, scrimmageBlock } from '@/game/career/season';
import { PROGRAMS, INTENSITY, teamOverall } from '@/game/team/school';
import type { Career, Team, Today } from '@/game/types';
import type { Act, PlayingState } from '@/state/useGame';
import { overall } from '@/game/match/engine';
import { OutlookNotice, StandingsTable } from './CompView';
import { AlumniTable, HeadToHead, rivalGames } from './RecordsView';
import { EventPeople } from '@/components/layout/EventModal';
import {
  Attr, CalendarStrip, CondBar, Crest, DEFENSE, FOCUS, FormPills, Icon, PageTitle, Panel, PosBadge, ResultList, SchoolName, clubColor, mean, teamName, usePhone, userTeam,
} from '@/components/shared/ui';
import { scoutReport } from '@/game/coach/scouting';
import { PROMISE, describeEvent, josa, moraleLabel, teamMorale } from '@/game/team/people';
import type { ViewProps } from '@/components/shared/ui';
import { HistoryCard, rankHistory } from '@/components/shared/History';

const STAGE_SHORT: Record<string, string> = { group: '조별 리그', finalLeague: '결승 리그', playoff: '플레이오프', knockout: '토너먼트', national: '전국 대회', done: '종료' };

// 우리 팀이 실제로 뛰는 다음 경기 (탈락한 대회의 남은 경기일은 건너뛴다)
function nextFixture(c: Career) {
  const i = userMatchDays(c)[0];
  return i == null ? null : { inDays: i - c.dayIndex, day: c.calendar[i] };
}

// 경기 당일의 상대 정보. 주요 선수는 누구나 아는 정보이고, 전술과 강·약점은 상대 분석을 한 만큼만 보인다.
function OpponentBrief({ S, d }: { S: PlayingState; d: Today }) {
  const m = d.userMatch;
  const opp = m && S.career.teams[m.opponentId];
  if (!m || !opp) return null;
  const days = m.official && d.prep?.daysUntil === 0 && d.prep.opponentId === m.opponentId ? d.prep.days : 0;
  const report = scoutReport(opp, days);
  const mine = userTeam(S.career).tactics;
  return (
    <div className="brief">
      <div>
        <h3 className="hint">{m.opponent} 주요 선수</h3>
        <ul className="lines">
          {report.players.map((p) => <li key={p.name}><span><PosBadge pos={p.pos} /> <b>{p.name}</b></span><Attr v={p.ovr} /></li>)}
        </ul>
      </div>
      <div>
        <h3 className="hint">상대 분석 {days ? `${days}일` : '없음'}</h3>
        {days ? (
          <ul className="lines">
            <li><span>즐겨 쓰는 전술</span><b>{report.tactics}</b></li>
            {report.sections.flatMap((sec) => sec.lines).map((l) => <li key={l}><span>{l}</span></li>)}
          </ul>
        ) : (
          <p className="muted">
            {!m.official ? '연습 경기는 상대 분석 없이 치릅니다. 잠깐 뛴 선수도 많이 배우니(10분만 뛰어도 풀타임의 절반) 후보를 고르게 내보내 보세요. 벤치만 지킨 선수는 배우지 못합니다.'
              : '이 경기는 상대 분석 없이 치릅니다. 공식전 전 훈련일에 훈련 대신 상대 분석을 하면 상대의 전술과 강·약점을 미리 알 수 있습니다.'}
          </p>
        )}
        <p className="hint">우리 전술: {FOCUS[mine.focus ?? 'balanced']} 공격 · {DEFENSE[mine.defense ?? 'man']} 수비</p>
      </div>
    </div>
  );
}

// 오늘의 결정: 감독이 선택지를 골라야 하루를 진행할 수 있는 사건. 고른 뒤에는 그날 동안 결과를 보여 준다.
function EventPanel({ S, act }: { S: PlayingState; act: Act }) {
  const c = S.career;
  const view = c.event ? describeEvent(c, c.event) : null;
  if (view) {
    return (
      <Panel title={`오늘의 결정 · ${view.from}`} className="span-12 event">
        <h3 style={{ margin: '0 0 6px' }}>{view.title}</h3>
        {view.body.map((line) => <p key={line} style={{ margin: '0 0 10px' }}>{line}</p>)}
        <EventPeople S={S} />
        <div className="opts event-opts">
          {view.options.map((o, i) => (
            <button key={o.label} className="opt" onClick={() => act('eventChoice', i)}>
              <b>{o.label}</b><span>{o.hint}</span>
            </button>
          ))}
        </div>
        <p className="hint" style={{ marginTop: 8 }}>결정을 내려야 오늘 하루를 진행할 수 있습니다.</p>
      </Panel>
    );
  }
  const last = S.lastEvent;
  if (!last || last.day !== c.dayIndex) return null;
  return (
    <Panel title="오늘의 결정 · 결과" className="span-12">
      <p style={{ margin: '0 0 6px' }}><b>{last.title}</b> <span className="muted">— {last.chosen}</span></p>
      <ul className="lines">{last.result.map((line) => <li key={line}><span>{line}</span></li>)}</ul>
    </Panel>
  );
}

// 감독이 사건에서 한 약속 (지켰는지는 다음 경기·다음에 끝나는 대회에서 따진다)
// 출전 약속은 선발로 세우면 거의 지켜진다 (벤치에 두면 AI 교체로는 네 번에 한 번쯤)
function PromiseNotice({ c, act }: { c: Career; act: Act }) {
  const team = c.teams[c.userTeamId];
  const list = (c.promises ?? []).flatMap((pr) => {
    if (pr.kind === 'results') return [{ key: 'results', text: `교장에게: ${pr.skip ? '다음 대회' : '다음에 끝나는 대회'}에서 ${GOAL_LABEL[pr.tier]}`, start: null }];
    const i = team.players.findIndex((x) => x.id === pr.playerId);
    const p = team.players[i];
    if (!p) return [];
    return [{
      key: p.id,
      text: `${josa(p.name, '을', '를')} 다음 경기에서 ${PROMISE.minutes / 60}분 이상 뛰게 하기${p.injuredDays ? ' (부상 중 · 돌아온 뒤 경기로 미룸)' : i < 5 ? ' · 선발' : ''}`,
      start: !p.injuredDays && i >= 5 ? p : null,
    }];
  });
  if (!list.length) return null;
  return (
    <div className="notice" title="지키면 사기·신임이 오르고, 어기면 크게 깎입니다">
      <b>감독의 약속</b>
      {list.map((x) => (
        <div key={x.key} className="row" style={{ gap: 8, marginTop: 4 }}>
          <span style={{ flex: 1, minWidth: 180 }}>{x.text}</span>
          {x.start && <button className="btn small" onClick={() => act('starter', Math.min(4, Math.max(0, x.start!.pos - 1)), x.start!.id)} title="선발로 세우면 AI 교체로도 대개 10분 넘게 뜁니다. 직접 지휘하며 교체로 채워도 됩니다">선발로 세우기</button>}
        </div>
      ))}
    </div>
  );
}

// 연습 경기 상대 고르기: 정해진 상대 대신 현에서 가장 강한·약한 학교, 다음 공식전 상대와 붙을 수 있다 (season.ts practiceOptions)
function PracticePicker({ c, act, current, d, free = false }: { c: PlayingState['career']; act: Act; current: string | null; d: Today; free?: boolean }) {
  const opts = practiceOptions(c);
  if (opts.length < (free ? 1 : 2)) return null;
  const signed = (x: number) => (Math.round(x) > 0 ? `+${Math.round(x)}` : `${Math.round(x)}`);
  return (
    <div className="practice-pick">
      <p style={{ margin: 0 }}>
        <b>{free && !current ? '연습 경기 잡기' : '연습 상대 고르기'}</b>{' '}
        <span className="muted">{free ? `오늘 대회 경기가 없는 현 안의 학교입니다. 일정 한 단계마다 ${FREE_DAY.friendlies}번까지 잡을 수 있습니다 (지금 ${friendliesUsed(c)}번). ` : ''}강한 상대일수록 경기 경험이 크고 이기면 사기가 크게 오릅니다. 약한 상대에게 지면 사기가 크게 떨어집니다</span>
      </p>
      <div className="practice-opts" role="radiogroup" aria-label="연습 경기 상대">
        {opts.map((o) => (
          <button key={o.id} role="radio" aria-checked={o.id === current} className={`btn ${o.id === current ? 'primary' : ''}`} onClick={() => act('practice', o.id)}>
            <b>{o.name} <span className="muted">전력 {Math.round(o.overall)}</span></b>
            <span>경기 경험 ×{o.learn.toFixed(2)}</span>
            <span className="muted">이기면 사기 {signed(o.win)} · 지면 {signed(o.lose)}</span>
            {(o.scheduled || o.scout) && (
              <span>
                {o.scheduled && <span className="pill">정해진 상대</span>}
                {o.scout && <span className="pill good" title="다음 공식전 상대와 연습 경기를 하면 상대 분석 하루치를 얻습니다">다음 공식전 상대 · 분석 +{PRACTICE.scoutDays}일</span>}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

// 대회 날인데 우리 경기가 없을 때: 연습 경기를 잡거나 자체 청백전을 할 수 있다. 아무것도 잡지 않으면 평소처럼 훈련한다
function FreeDayPanel({ c, act, d }: { c: Career; act: Act; d: Today }) {
  const friendly = friendlyBlock(c);
  const scrim = scrimmageBlock(c);
  return (
    <div className="free-day">
      <p style={{ margin: 0 }}>
        <b>오늘은 우리 경기가 없습니다.</b>{' '}
        <span className="muted">다른 학교들의 대회 경기가 열리는 날입니다. 연습 경기를 잡거나 자체 청백전을 할 수 있고, 잡지 않으면 평소처럼 훈련합니다.</span>
      </p>
      {friendly ? <p className="hint" style={{ margin: 0 }}>{friendly}</p> : <PracticePicker c={c} act={act} current={null} d={d} free />}
      <div className="free-scrim">
        <span style={{ flex: 1, minWidth: 200 }}>
          <b>자체 청백전</b>{' '}
          <span className="muted">부원들을 청팀·백팀으로 나눠 한 경기를 합니다. 오늘 훈련 대신 모두가 고르게 뛰어 경기 경험을 얻고, 승패가 없어 사기가 떨어지지 않습니다. 벤치 선수들에게 좋은 기회입니다.</span>
        </span>
        {d.scrimmage
          ? <><span className="pill club">오늘 청백전 예정</span><button className="btn small ghost" onClick={() => act('scrimmage', false)}>취소</button></>
          : <button className="btn small primary" disabled={!!scrim} title={scrim ?? '오늘 훈련 대신 청백전을 합니다. 날짜는 \'계속\'을 눌러야 넘어갑니다'} onClick={() => act('scrimmage', true)}>청백전 하기</button>}
      </div>
      {scrim && !d.scrimmage && <p className="hint" style={{ margin: 0 }}>{scrim}</p>}
    </div>
  );
}

function NextMatchPanel({ S, act, d, team }: { S: PlayingState; act: Act; d: Today; team: Team }) {
  const c = S.career;
  if (d.userMatch) {
    const m = d.userMatch;
    const mine = teamOverall(team);
    const share = (100 * mine) / (mine + m.opponentOverall);
    return (
      <Panel title={`오늘의 경기 · ${m.official ? '공식전' : '연습 경기'}`} className="h-today" action={<button className="btn ghost small" onClick={() => act('screen', 'schedule')}>전체 일정</button>}>
        <div className="versus">
          <div className="side"><Crest name={team.name} size={48} /><b>{team.name}</b><span className="muted">팀 전력 <Attr v={mine} /></span></div>
          <div className="vs">VS</div>
          <div className="side"><Crest name={m.opponent} size={48} /><b><SchoolName id={m.opponentId} name={m.opponent} onPick={(id) => act('school', id)} /></b><span className="muted">팀 전력 <Attr v={m.opponentOverall} /></span></div>
        </div>
        <div className="strength" style={{ ['--club' as string]: clubColor(team.name) }}>
          <span>{mine}</span>
          <div className="bar"><i style={{ width: `${share}%` }} /><i style={{ width: `${100 - share}%` }} /></div>
          <span>{m.opponentOverall}</span>
        </div>
        <p className="muted" style={{ textAlign: 'center' }}>{m.label}</p>
        {c.rivals?.[m.opponentId] && rivalGames(c.rivals[m.opponentId]) > 0 && <p className="hint" style={{ textAlign: 'center', margin: 0 }}>우리와의 전적 · <HeadToHead r={c.rivals[m.opponentId]} /></p>}
        {m.official && grudgeOf(c, m.opponentId) && (
          <p style={{ textAlign: 'center', margin: '6px 0 0' }}>
            <span className="pill bad">설욕전</span> <span className="muted">{grudgeOf(c, m.opponentId)} · 이기면 팀 사기가 한층 오릅니다</span>
          </p>
        )}
        {m.official && d.prep && d.prep.daysUntil === 0 && (
          <p style={{ textAlign: 'center' }}>{d.prep.days
            ? <span className="pill good">상대 분석 {d.prep.days}일 · 능력치 +{d.prep.bonus.toFixed(1)}</span>
            : null}</p>
        )}
        {m.official && rivalPrep(S.career, m.opponentId) > 0 && (
          <p style={{ textAlign: 'center' }}><span className="pill" title="전국 대회에서 만나는 다른 현의 명문은 우리를 분석해 옵니다. 학교 수준이 높을수록 큽니다">전국 강호의 분석 · 상대 능력치 +{rivalPrep(S.career, m.opponentId).toFixed(1)}</span></p>
        )}
        {m.official && tacticsRead(S.career).bonus > 0 && (
          <p style={{ textAlign: 'center' }}><span className="pill bad" title="같은 공격 중심·수비를 되풀이해 상대가 대비해 왔습니다. 전술 화면에서 공격 중심이나 수비를 바꾸면 풀립니다">전술이 읽힘 · 상대 능력치 +{tacticsRead(S.career).bonus.toFixed(1)}</span></p>
        )}
        {!m.official && <PracticePicker c={c} act={act} current={m.opponentId} d={d} free={d.free} />}
        {d.free && !m.official && (
          <p style={{ textAlign: 'center', margin: 0 }}>
            <button className="btn small ghost" onClick={() => act('scrimmage', false)} title="잡아 둔 연습 경기를 취소하고 평소처럼 훈련합니다">연습 경기 취소 · 훈련하기</button>
          </p>
        )}
        <PromiseNotice c={c} act={act} />
        <OpponentBrief S={S} d={d} />
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn" onClick={() => act('screen', 'tactics')}><Icon name="tactics" />전술·선발 확인</button>
          {/* 휴대폰에서는 아래에 고정된 '경기 준비' 버튼이 같은 일을 한다 */}
          <button className="btn primary d-only" onClick={() => act('command')} title="경기장으로 갑니다. 선발과 전술을 확인한 뒤 1쿼터를 직접 시작합니다. 시작 전에는 홈으로 돌아올 수 있습니다">경기 준비 · 직접 지휘</button>
          <button className="btn" onClick={() => act('simulate')} title="AI 코치가 교체와 작전 타임까지 맡아 경기를 끝까지 치르고, 바로 결과 화면을 보여 줍니다. 되돌릴 수 없습니다">AI로 경기 진행</button>
        </div>
        <p className="hint" style={{ textAlign: 'center', margin: 0 }}>
          <b>경기 준비</b>는 경기장에서 선발·전술을 확인한 뒤 직접 지휘합니다. <b>AI로 경기 진행</b>은 AI 코치가 처음부터 끝까지 맡고 바로 결과를 보여 줍니다.
        </p>
      </Panel>
    );
  }
  if (d.type === 'graduation') {
    const seniors = team.players.filter((p) => p.year >= 3).sort((a, b) => overall(b) - overall(a));
    return (
      <Panel title="오늘 · 졸업식" className="h-today">
        <p style={{ margin: 0 }}>{d.year}년차의 마지막 날입니다. 3학년 <b>{seniors.length}명</b>이 오늘 학교를 떠나고, 내일 신입생이 들어옵니다.</p>
        <ul className="lines">
          {seniors.map((p) => <li key={p.id}><span><PosBadge pos={p.pos} /> <b>{p.name}</b></span><Attr v={overall(p)} /></li>)}
        </ul>
        <p className="hint">졸업식을 마치면 교장의 올해 평가가 나오고, 영입 목표의 결과는 새 학년 첫날에 알 수 있습니다.</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn" onClick={() => act('recruit')}>영입 목표 확인</button>
          <button className="btn primary" onClick={() => act('proceed')}>졸업식 진행</button>
        </div>
      </Panel>
    );
  }
  const next = nextFixture(c);
  const plan = S.program === 'rest' || S.program === 'scout' ? PROGRAMS[S.program].label : `${PROGRAMS[S.program].label} · ${INTENSITY[S.intensity].label}`;
  const prep = d.prep;
  return (
    <Panel title="오늘" className="h-today" action={<button className="btn ghost small" onClick={() => act('screen', 'schedule')}>전체 일정</button>}>
      <PromiseNotice c={c} act={act} />
      <div className="kv">
        <div><small>오늘의 훈련</small><b style={{ fontSize: 15 }}>{d.scrimmage ? '자체 청백전' : plan}</b></div>
        <div>
          <small>다음 경기</small>
          <b style={{ fontSize: 15 }}>
            {next ? (next.day.type === 'practice' ? `연습 경기 · ${teamName(c, next.day.opponentId ?? '')}` : `공식전 · ${next.day.phase}`) : '올해 남은 경기 없음'}
          </b>
          {next && <span className="muted">{next.inDays}일 후</span>}
        </div>
        {d.camp && <div><small>특별 일정</small><b style={{ fontSize: 15 }}>여름 합숙</b><span className="muted">성장 ×1.4</span></div>}
      </div>
      {d.free ? <FreeDayPanel c={c} act={act} d={d} /> : d.type === 'official' && <p className="hint">오늘은 다른 학교들의 대회 경기가 열립니다. 우리 팀은 훈련합니다.</p>}
      {d.daysToNextMatch == null && (
        <div className="notice" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ flex: 1, minWidth: 200 }}>
            올해 경기를 모두 마쳤습니다. 졸업식까지 <b>{d.daysToGraduation}일</b> 남았고, 그날 3학년이 졸업하고 신입생이 들어옵니다. {c.retired ? '은퇴한 3학년은 훈련에서 빠지고, 1·2학년이 내년의 팀을 준비합니다.' : '남은 훈련은 내년의 팀을 위한 것입니다.'}
          </span>
          <button className="btn small" onClick={() => act('recruit')}>영입 목표 확인</button>
          <button className="btn small primary" onClick={() => act('auto')} title={`학년이 끝나는 날까지 ${S.prefs.skip === 'mine' ? '정해 둔 훈련으로' : 'AI 코치가 훈련을 맡아'} 넘어갑니다. 감독이 결정할 일이 생기면 멈춥니다. 방식은 훈련 화면에서 바꿉니다`}>졸업식까지 진행</button>
        </div>
      )}
      {prep && (
        <div className="notice" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ flex: 1, minWidth: 200 }}>
            다음 공식전 <b><SchoolName id={prep.opponentId} name={prep.opponent} onPick={(id) => act('school', id)} /></b> ({prep.daysUntil}일 후) · {prepProgress(prep)}
            {prep.days > 0 && <> · 그 경기 능력치 +{prep.bonus.toFixed(1)}</>}
          </span>
          {prep.canScout && S.program !== 'scout' && <button className="btn small primary" onClick={() => act('program', 'scout')} title="오늘의 훈련 메뉴를 상대 분석으로 바꿉니다. 날짜는 '계속'을 눌러야 넘어갑니다.">오늘 훈련을 상대 분석으로</button>}
          {S.program === 'scout' && <span className="pill club">오늘 분석 예정</span>}
        </div>
      )}
      {/* 휴대폰에서는 아래쪽 탭이 같은 곳으로 간다 */}
      <div className="row d-only">
        <button className="btn" onClick={() => act('screen', 'training')}><Icon name="training" />훈련 설정</button>
        <button className="btn" onClick={() => act('screen', 'tactics')}><Icon name="tactics" />전술 확인</button>
      </div>
    </Panel>
  );
}

function CompetitionPanel({ c, act }: { c: Career; act: Act }) {
  const comp = c.comp;
  if (!comp) {
    const i = c.calendar.findIndex((day, idx) => idx >= c.dayIndex && day.start);
    const start = i >= 0 ? c.calendar[i].start : undefined;
    return (
      <Panel title="대회" className="h-comp" action={<button className="btn ghost small" onClick={() => act('screen', 'comp')}>대회 보기</button>}>
        <p className="muted">진행 중인 대회가 없습니다.</p>
        {start && <p>다음 대회: <b>{SEASON.competitions[start].name}</b> 현 예선 · {i - c.dayIndex}일 후</p>}
      </Panel>
    );
  }
  const me = c.userTeamId;
  const group = comp.groups?.find((g) => g.ids.includes(me));
  const showGroup = comp.stage === 'group' && group;
  const showLeague = comp.stage === 'finalLeague' && comp.league;
  return (
    <Panel title={comp.name} className="h-comp" action={<span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><span className="pill club">{STAGE_SHORT[comp.stage]}</span><button className="btn ghost small" onClick={() => act('screen', 'comp')}>대회 보기</button></span>}>
      {comp.finish[me] && <div className="notice">우리 학교: {comp.finish[me]}</div>}
      {showGroup && <StandingsTable career={c} title={group.name} ids={group.ids} matches={group.matches} onPick={(id) => act('school', id)} cut={1} />}
      {showLeague && <StandingsTable career={c} title="결승 리그" ids={comp.league!.ids} matches={comp.league!.matches} onPick={(id) => act('school', id)} cut={comp.qualifiers} />}
      {!comp.finish[me] && <OutlookNotice career={c} today={!!today(c)?.userMatch?.official} />}
      {!showGroup && !showLeague && comp.bracket.length > 1 && (
        <p>남은 학교 <b>{comp.bracket.filter(Boolean).length}</b>곳 · {comp.bracket.includes(me) ? <span className="good">{userHasBye(c) ? '우리 학교 부전승 (이번 라운드는 쉽니다)' : '우리 학교 생존'}</span> : <span className="muted">우리 학교 탈락</span>}</p>
      )}
    </Panel>
  );
}

function EndView({ S, act }: ViewProps) {
  const c = S.career;
  const team = userTeam(c);
  // 전국 진출·우승은 대회가 끝날 때 적어 둔 값으로 센다 (성적 문구의 끝 글자로 세면 '현 예선 준우승'이 우승이 된다)
  const flags = c.results.map(finishFlags);
  const titles = flags.filter((f) => f.title).length;
  const nationals = flags.filter((f) => f.national).length;
  const prefTitles = c.results.filter((r) => r.prefChampion === team.name).length;
  // 내가 키운 선수: 졸업생 명부에서 고른다 (임기 마지막 해의 3학년도 졸업식 날 명부에 들어간다)
  const alumni = c.alumni ?? [];
  const most = <T,>(list: T[], score: (x: T) => number) => list.reduce<T | null>((top, x) => (top == null || score(x) > score(top) ? x : top), null);
  const grown = most(alumni.filter((a) => a.from?.joined), (a) => a.ovr - a.from!.ovr);
  const scorer = most(alumni.filter((a) => a.games >= 6), (a) => a.pts);
  const oneGame = most(alumni.filter((a) => a.best), (a) => a.best!.pts);
  const best = most(alumni, (a) => a.ovr);
  const picks = [
    grown && grown.ovr > grown.from!.ovr && { label: '가장 크게 자란 선수', a: grown, text: `입학 ${grown.from!.ovr} → 졸업 ${grown.ovr} (+${grown.ovr - grown.from!.ovr})` },
    best && { label: '졸업 때 가장 강했던 선수', a: best, text: `종합 ${best.ovr} · ${best.graduated}년차 졸업` },
    scorer && { label: '득점 기계', a: scorer, text: `공식전 ${scorer.games}경기 · 경기당 ${scorer.pts.toFixed(1)}점` },
    oneGame && { label: '한 경기 최다 득점', a: oneGame, text: `${oneGame.best!.pts}점 · ${oneGame.best!.year}년차 ${oneGame.best!.opponent}전` },
  ].filter(Boolean) as { label: string; a: { name: string }; text: string }[];
  const mineJoined = alumni.filter((a) => a.from?.joined).length;
  return (
    <div className="page">
      <PageTitle title={c.fired ? `${c.fired}년 만의 경질` : `${campaignYears(c)}년의 기록`} sub={c.fired ? `${team.name} · 교장의 신임을 잃어 ${c.fired}년차를 끝으로 물러났습니다 (임기 ${campaignYears(c)}년)` : `${team.name} · 캠페인 종료`}>
        <button className="btn primary" title="이 기록은 세이브 칸에 남습니다" onClick={() => act('menu')}>표지로 나가기</button>
      </PageTitle>
      <div className="kv">
        <div><small>전국 우승</small><b>{titles}회</b></div>
        <div><small>전국 진출</small><b>{nationals}회</b></div>
        <div><small>현 예선 1위</small><b>{prefTitles}회</b></div>
        <div><small>마지막 팀 전력</small><b><Attr v={teamOverall(team)} /></b></div>
        <div><small>학교 수준</small><b>{team.prestige}</b></div>
      </div>
      {picks.length > 0 && (
        <Panel title="내가 키운 선수" action={<span className="hint">졸업생 {alumni.length}명 · 그중 내 임기 중 입학 {mineJoined}명</span>}>
          <div className="kv">
            {picks.map((x) => <div key={x.label}><small>{x.label}</small><b>{x.a.name}</b><span className="muted">{x.text}</span></div>)}
          </div>
        </Panel>
      )}
      <Panel title="대회별 성적" flush>
        <div className="table-wrap"><table className="data">
          <thead><tr><th className="l">연도</th><th className="l">대회</th><th className="l">우리 학교</th><th className="l">현 예선 1위</th><th className="l">전국 우승</th></tr></thead>
          <tbody>
            {c.results.map((r, i) => (
              <tr key={i} className={flags[i].title ? 'me' : ''}>
                <td className="l">{r.year}년차</td><td className="l">{r.name}</td>
                <td className="l">{r.userFinish}{flags[i].title ? <span className="pill club" style={{ marginLeft: 8 }}>전국 우승</span> : flags[i].national ? <span className="pill" style={{ marginLeft: 8 }}>전국 진출</span> : null}</td>
                <td className="l">{r.prefChampion}</td><td className="l">{r.champion}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </Panel>
      {S.history.length > 0 && (() => {
        const ranked = rankHistory(S.history);
        const at = ranked.findIndex((r) => r.id === c.recorded);
        const shown = ranked.slice(0, 5);
        if (at >= 5) shown.push(ranked[at]);
        return (
          <Panel title="감독 이력" action={<span className="hint">{at >= 0 ? `역대 커리어 ${ranked.length}번 중 ${at + 1}위` : `역대 커리어 ${ranked.length}번`} · 표지의 '감독 이력'에서 언제든 봅니다</span>}>
            <div className="history-list">{shown.map((r) => <HistoryCard key={r.id} r={r} rank={ranked.indexOf(r) + 1} mine={r.id === c.recorded} />)}</div>
          </Panel>
        );
      })()}
      <Panel title="졸업생 명부" flush action={<span className="hint">기록은 내 임기 중 공식전</span>}>
        {alumni.length ? <AlumniTable list={alumni} /> : <p className="empty">졸업생 기록이 없습니다 (졸업생 명부가 생기기 전의 저장입니다).</p>}
      </Panel>
    </div>
  );
}

export default function HomeView({ S, act }: ViewProps) {
  const phone = usePhone();
  const c = S.career;
  const d = today(c);
  if (!d) return <EndView S={S} act={act} />;
  const team = userTeam(c);
  const fit = team.players.filter((p) => !p.injuredDays);
  const cond = Math.round(mean(fit.map((p) => p.condition)));
  const goal = seasonGoal(S.career);
  const morale = teamMorale(team);
  const injured = team.players.filter((p) => p.injuredDays);
  const tired = fit.filter((p) => p.condition < 60);
  const matches = S.inbox.filter((m) => m.kind === 'match');
  const upcoming = c.calendar.slice(c.dayIndex, c.dayIndex + 8).map((day, i) => ({ day, n: c.dayIndex + i + 1 }));
  const opponents = knownOpponents(c); // 상대가 정해진 공식전 (조별 리그는 남은 경기 모두, 토너먼트는 다음 경기만)
  const ours = new Set(userMatchDays(c).map((i) => i + 1)); // 우리 팀이 뛰는 날
  const targets = c.recruitTargets?.length ?? 0;

  const recentPanel = (
        <Panel title="최근 경기" className="h-recent" action={<FormPills results={matches.map((m) => Boolean(m.won))} />}>
          {matches.length ? (
            <ul className="lines">
              {matches.slice(0, 5).map((m) => (
                <li key={m.id} className="click">
                  <button type="button" className="line-btn" onClick={() => act('openMessage', m.id)}>
                    <span className="ellipsis"><b>{m.title.replace(/^(승리|패배) · /, '')}</b></span>
                    <span className={`pill ${m.won ? 'good' : 'bad'}`}>{m.won ? '승' : '패'}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="muted">아직 치른 경기가 없습니다.</p>}
        </Panel>
  );
  const newsPanel = (
        <Panel
          title="최근 소식"
          className="h-news"
          action={<button className="btn small ghost" onClick={() => act('screen', 'inbox')}>모두 보기</button>}
        >
          <ul className="lines">
            {S.inbox.slice(0, 6).map((m) => (
              <li key={m.id} className="click">
                <button type="button" className="line-btn" onClick={() => act('openMessage', m.id)}>
                  <span className="ellipsis">{m.unread && <span className="badge" style={{ marginRight: 6 }} aria-label="읽지 않음">N</span>}<b>{m.title}</b> <span className="muted">· {m.from}</span></span>
                  <span className="faint num">{m.year}년차 {m.day}일</span>
                </button>
              </li>
            ))}
          </ul>
          {(() => {
            const last = S.inbox.find((m) => m.kind === 'round');
            return last?.round ? <><h3 className="hint">{last.round.name}</h3><ResultList lines={last.round.matches.filter((x) => x.mine).concat(last.round.matches.filter((x) => !x.mine)).slice(0, 4)} /></> : null;
          })()}
        </Panel>
  );

  return (
    <div className="page">
      <PageTitle title="홈" sub={`${d.year}년차 ${d.day}일째 · ${d.phase}`} />
      {/* 왼쪽 넓은 칸에 오늘 할 일과 경기·소식, 오른쪽 좁은 칸에 팀 상태와 일정.
          칸마다 따로 쌓여서 옆 상자의 높이 때문에 빈 자리가 생기지 않는다 */}
      <div className="home">
        {c.year === 1 && c.dayIndex === 0 && (phone ? (
          <Panel title="부임 첫날 · 이렇게 진행합니다" className="span-12">
            <ol className="first-steps">
              <li><button onClick={() => act('screen', 'tactics')}><b>전술과 선발 보기</b><span>코치 추천을 그대로 써도 됩니다.</span></button></li>
              <li><button onClick={() => act('screen', 'training')}><b>훈련 메뉴 고르기</b><span>어떤 능력을 키울지 정합니다.</span></button></li>
              <li><div><b>아래 "계속" 누르기</b><span>훈련하고 다음 날로 넘어갑니다. 경기일이 오면 버튼이 "경기 준비"로 바뀝니다.</span></div></li>
            </ol>
          </Panel>
        ) : (
          <Panel title="부임 첫날 · 먼저 할 일" className="span-12" action={<span className="hint">첫날에만 보입니다. 건너뛰고 바로 "계속"을 눌러도 됩니다.</span>}>
            <ol className="first-steps">
              <li><button onClick={() => act('screen', 'squad')}><b>선수단 살펴보기</b><span>누가 주전인지, 능력치와 컨디션을 확인합니다.</span></button></li>
              <li><button onClick={() => act('screen', 'tactics')}><b>선발과 전술 정하기</b><span>선발 다섯 명과 공격·수비 방식을 고릅니다.</span></button></li>
              <li><button onClick={() => act('screen', 'training')}><b>훈련 정하기</b><span>팀 훈련 메뉴와 강도, 선수별 개인 훈련을 정합니다.</span></button></li>
              <li><button onClick={() => act('recruit')}><b>신입생 영입 목표 정하기</b><span>내년에 데려올 중학 유망주를 고릅니다.</span></button></li>
              <li><div><b>"계속"으로 하루 보내기</b><span>오른쪽 위의 계속 버튼(스페이스)을 누르면 훈련하고 다음 날로 넘어갑니다.</span></div></li>
            </ol>
          </Panel>
        ))}
        <EventPanel S={S} act={act} />
        <div className="home-main">
          <NextMatchPanel S={S} act={act} d={d} team={team} />
          <div className="home-pair">
            {!phone && recentPanel}
            <CompetitionPanel c={c} act={act} />
          </div>
          {!phone && newsPanel}
        </div>

        <div className="home-side">
        <Panel title="팀 상태" className="h-status">
          <div className="kv">
            <div><small>팀 전력</small><b><Attr v={teamOverall(team)} /></b></div>
            <div title="컨디션이 낮으면 경기 내내 능력이 떨어지고(60이면 약 5%) 더 빨리 지칩니다. 훈련 효율과 부상 위험에도 영향을 줍니다."><small>컨디션</small><b>{cond}</b><CondBar value={cond} wide /></div>
            <div title="60이 보통입니다. 승패·출전 시간·훈련 강도·감독의 결정에 따라 오르내리고, 경기력과 훈련 효율에 영향을 줍니다."><small>팀 사기</small><b>{moraleLabel(morale)}</b><span className="muted">{Math.round(morale)} / 100</span></div>
          </div>
          <div className="notice" style={{ marginTop: 8 }}>
            <b>올해 목표</b> · {goal.label}<br />
            <span className="muted">
              {goal.achieved ? <span className="good">달성 ({goal.bestLabel})</span> : goal.bestLabel ? `아직 미달${goal.times > 1 ? ` (${goal.hits}/${goal.times}번)` : ''} · 올해 최고 성적: ${goal.bestLabel}` : '아직 끝난 대회가 없습니다'}
              {' · '}교장의 신임 {goal.trust}
            </span>
            {goal.trust < TRUST.warn && c.year < campaignYears(c) && <><br /><span className="bad">신임이 낮습니다. 학교의 지원이 줄어 신입생을 데려오기 어려워집니다. 목표를 이루면 신임이 오릅니다.</span></>}
          </div>
          {c.year < campaignYears(c) && (
            <button type="button" className="notice notice-btn" style={{ marginTop: 8 }} onClick={() => act('recruit')}>
              <b>신입생 스카우트</b> · 영입 목표 {targets}/{RECRUITING.maxTargets}명<br />
              <span className="muted">{targets < RECRUITING.maxTargets ? (phone ? '내년에 데려올 선수를 정하세요.' : '중학 유망주 중 데려올 선수를 정하세요. 학년이 바뀔 때 결과가 나옵니다.') : '학년이 바뀔 때 영입 결과가 나옵니다.'}</span>
            </button>
          )}
          {injured.length > 0 && (
            <ul className="lines">
              {injured.map((p) => (
                <li key={p.id} className="click">
                  <button type="button" className="line-btn" onClick={() => act('player', p.id)}>
                    <span><PosBadge pos={p.pos} /> <b>{p.name}</b></span><span className="pill bad">부상 {p.injuredDays}일</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {tired.length > 0 && <p className="hint">지친 선수 {tired.length}명: {tired.map((p) => p.name).join(', ')}</p>}
          {!injured.length && !tired.length && <p className="hint">부상자 없음 · 선수단 상태 양호</p>}
        </Panel>

        {!phone && (
          <>
        <Panel title="다가오는 일정" className="h-upcoming" action={<button className="btn ghost small" onClick={() => act('screen', 'schedule')}>전체 일정</button>}>
          <ul className="lines">
            {upcoming.map(({ day, n }) => (
              <li key={n}>
                <span><b className="num">{n}일</b> <span className="muted">{day.phase}</span></span>
                {day.type === 'graduation'
                  ? <span className="pill warn">졸업식</span>
                  : day.type === 'training'
                  ? <span className="pill">{day.camp ? '합숙 훈련' : '훈련'}</span>
                  : day.type === 'practice'
                    ? <span className="pill club">연습 · {teamName(c, day.opponentId ?? '')}</span>
                    : !ours.has(n) ? <span className="pill">다른 학교 경기 · 훈련</span>
                      : <span className="pill warn">{opponents[n - 1] ? `공식전 · ${teamName(c, opponents[n - 1])}` : '공식전 · 상대 미정'}</span>}
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title={`${c.year}년차 일정`} className="h-year">
          <CalendarStrip career={c} />
        </Panel>
          </>
        )}
        </div>
      </div>
      {/* 휴대폰: 게임을 나가는 버튼은 눈에 덜 띄게 홈 맨 아래에 둔다 */}
      <button className="btn ghost small home-exit m-only" title="지금 게임은 그대로 저장됩니다" onClick={() => act('menu')}><Icon name="back" />표지로 나가기 · 게임은 저장됩니다</button>
    </div>
  );
}
