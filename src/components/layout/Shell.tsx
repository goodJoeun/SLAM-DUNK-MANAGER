// 화면 틀: 위쪽 학교 머리띠(날짜·다음 경기·계속 버튼)와 왼쪽 메뉴
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { campaignYears, today } from '@/game/career/season';
import { PROGRAMS, INTENSITY, teamOverall } from '@/game/team/school';
import type { Today } from '@/game/types';
import type { ScreenKey } from '@/state/useGame';
import { REST_ADVICE, currentBundle } from '@/state/useGame';
import { deliverFile, encodeSave, saveFileName } from '@/state/transfer';
import { Attr, CondBar, Crest, Icon, clubVars, mean, usePhone, userTeam } from '@/components/shared/ui';
import { useDialog } from '@/components/shared/dialog';
import EventModal, { eventKey, resultKey } from './EventModal';
import FarewellModal from './FarewellModal';
import FeedbackModal from './FeedbackModal';
import Tutorial, { tutorialDone } from './Tutorial';
import type { IconName, ViewProps } from '@/components/shared/ui';

const NAV: { key: ScreenKey; label: string; icon: IconName }[] = [
  { key: 'home', label: '홈', icon: 'home' },
  { key: 'inbox', label: '받은 소식', icon: 'inbox' },
  { key: 'squad', label: '선수단', icon: 'squad' },
  { key: 'tactics', label: '전술', icon: 'tactics' },
  { key: 'training', label: '훈련', icon: 'training' },
  { key: 'schedule', label: '일정', icon: 'calendar' },
  { key: 'comp', label: '대회', icon: 'trophy' },
  { key: 'schools', label: '학교', icon: 'school' },
  { key: 'leaders', label: '리더보드', icon: 'chart' },
  { key: 'records', label: '기록', icon: 'records' },
];

// 휴대폰 화면의 아래쪽 탭: 날마다 쓰는 네 곳과 '더보기'.
// 받은 소식은 머리띠의 아이콘으로 열고, 대회·일정·학교·리더보드·기록은 더보기 창에 모은다
const TAB_KEYS: ScreenKey[] = ['home', 'squad', 'tactics', 'training'];
const TABS = NAV.filter((n) => TAB_KEYS.includes(n.key));
const MORE: { key: ScreenKey; note: string }[] = [
  { key: 'comp', note: '대진·순위·진출 조건' },
  { key: 'schedule', note: '다가오는 경기와 올해 달력' },
  { key: 'schools', note: '다음 상대와 현 내 학교' },
  { key: 'leaders', note: '선수별 기록 순위' },
  { key: 'records', note: '우리 선수 기록과 역대 성적' },
];
const MORE_KEYS = MORE.map((x) => x.key);

// 휴대폰의 더보기 창: 아래쪽 탭에 없는 화면으로 간다. 지금 보고 있는 화면을 표시하고, 닫으면 더보기 버튼으로 초점이 돌아간다.
// 화면 전체를 덮으므로 열려 있는 동안에는 뒤의 '계속' 버튼이 눌리지 않는다
// 휴대폰에는 옆 메뉴가 없으므로 '표지로 나가기'도 여기에 둔다 (다른 칸의 게임, 내보내기, 새 게임은 표지에서)
function MoreSheet({ current, onPick, onFeedback, onExit, onClose }: { current: ScreenKey | null; onPick: (key: ScreenKey) => void; onFeedback: () => void; onExit: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useDialog(box, onClose);
  return (
    <div className="more-backdrop" onClick={onClose}>
      <div ref={box} className="more-sheet" role="dialog" aria-modal="true" aria-label="더보기 메뉴" onClick={(e) => e.stopPropagation()}>
        <div className="more-h">
          <b>더보기</b>
          <button className="btn ghost small" onClick={onClose}>닫기</button>
        </div>
        <nav className="more-list" aria-label="더보기 메뉴">
          {MORE.map(({ key, note }) => {
            const n = NAV.find((x) => x.key === key)!;
            const on = current === key;
            return (
              <button key={key} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined} data-autofocus={on ? '' : undefined} onClick={() => onPick(key)}>
                <Icon name={n.icon} />
                <span><b>{n.label}</b><small>{note}</small></span>
                {on ? <i className="pill club">지금 화면</i> : <Icon name="next" />}
              </button>
            );
          })}
          <button onClick={onFeedback}>
            <Icon name="send" />
            <span><b>의견·버그 보내기</b><small>개선 의견이나 버그를 메일로 알려 주세요</small></span>
            <Icon name="next" />
          </button>
          <button onClick={onExit}>
            <Icon name="back" />
            <span><b>표지로 나가기</b><small>게임은 저장됩니다 · 다른 게임 이어 하기·내보내기·새로 시작</small></span>
            <Icon name="next" />
          </button>
        </nav>
      </div>
    </div>
  );
}


function NextChip({ d }: { d: Today }) {
  const next = d.userMatch ? `오늘 · ${d.userMatch.opponent}` : d.daysToNextMatch == null ? '올해 남은 경기 없음' : `${d.daysToNextMatch}일 후`;
  return <div className="next-chip" data-tour="next"><span>다음 경기</span><b>{next}</b></div>;
}

const inMatchNow = (S: ViewProps['S']) => Boolean(S.match);

export default function Shell({ S, act, children }: ViewProps & { children: ReactNode }) {
  // 머리띠 높이를 재어 두면, 그 아래에 붙는 요소(경기 점수판, 메뉴)가 머리띠가 두 줄로 늘어나도 겹치지 않는다
  const appRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  // 휴대폰 화면 아래에 고정된 줄(계속 버튼·메뉴)의 높이도 잰다. 화면을 가득 채우는 표가 그 위까지만 차지하게 한다
  const dockRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const header = headerRef.current;
    const app = appRef.current;
    if (!header || !app) return;
    const update = () => {
      app.style.setProperty('--header-h', `${header.offsetHeight}px`);
      app.style.setProperty('--dock-h', `${dockRef.current?.offsetHeight ?? 0}px`);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(header);
    if (dockRef.current) ro.observe(dockRef.current);
    return () => ro.disconnect();
  }, [inMatchNow(S)]);

  // 화면을 바꾸면 맨 위에서 시작한다 (이전 화면의 스크롤 위치가 남아 제목이 가려지지 않게).
  // 화면 전환 효과가 새 화면을 찍기 전에 올려야 하므로 그리기 전에(layout effect) 한다
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [S.screen, S.playerId, S.schoolId, inMatchNow(S)]);

  // 오늘의 결정 팝업: 닫은 사건·결과의 이름을 기억해 둔다 (새 사건이 생기면 다시 뜬다)
  const [closed, setClosed] = useState<string | null>(null);
  const popupKey = eventKey(S) ?? resultKey(S);
  const popup = !inMatchNow(S) && popupKey != null && popupKey !== closed;
  const farewell = !inMatchNow(S) ? S.farewell : null; // 3학년의 마지막 경기 (경기 결과 화면을 떠난 뒤에 띄운다)

  // 화면 안내: 새 게임의 부임 첫날, 안내를 아직 끝까지(또는 건너뛰어) 본 적이 없으면 저절로 띄운다
  const [tour, setTour] = useState(() => S.career.year === 1 && S.career.dayIndex === 0 && !S.match && !tutorialDone());
  const touring = tour && !inMatchNow(S);
  // 휴대폰의 더보기 창
  const [moreOpen, setMoreOpen] = useState(false);
  const moreShown = moreOpen && !inMatchNow(S);
  // 의견·버그 보내기 창
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const feedbackShown = feedbackOpen && !inMatchNow(S);

  // 스페이스: 평소에는 '계속', 경기 중에는 진행/일시정지. 입력 칸이나 버튼에 초점이 있으면 건드리지 않는다.
  const onSpace = useRef<() => void>(() => {});
  onSpace.current = () => {
    if (touring || moreShown || feedbackShown) return;
    if (S.match) {
      if (!S.match.game.finished) act(S.match.playing ? 'pause' : 'play');
    } else if (S.farewell) {
      act('dismissFarewell');
    } else if (S.career.event && !today(S.career)?.userMatch) {
      setClosed(null); // 결정을 미뤄 둔 사건이 있으면 하루를 넘기는 대신 창을 다시 연다
    } else if (today(S.career)) act('proceed');
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest?.('input, select, textarea, button, a, summary, [role="button"], [role="dialog"], [role="alertdialog"]')) return;
      e.preventDefault();
      onSpace.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const phone = usePhone();
  const c = S.career;
  const team = userTeam(c);
  const d = today(c); // 캠페인이 끝났으면 null
  const unread = S.inbox.filter((m) => m.unread).length;
  const inMatch = Boolean(S.match);
  const note = S.dayNote;
  const cond = Math.round(mean(team.players.filter((p) => !p.injuredDays).map((p) => p.condition)));
  const plan = S.program === 'rest' || S.program === 'scout' ? PROGRAMS[S.program].label : `${PROGRAMS[S.program].label} · ${INTENSITY[S.intensity].label}`;
  // 계속 버튼이 지금 무엇을 하는지, 누르기 전에 알아야 할 것을 버튼에 적는다
  const decision = Boolean(c.event) && !d?.userMatch; // 감독의 결정을 기다리는 사건: 고르기 전에는 하루가 넘어가지 않는다
  const training = S.program !== 'rest' && S.program !== 'scout';
  // 지친 채로 훈련을 이어 가려 할 때의 휴식 권고 (경기 전날은 기준을 높인다)
  const ceremony = d?.type === 'graduation'; // 졸업식 날: 훈련 없이 '계속'으로 졸업식을 치른다
  const restAdvice = !d || d.userMatch || decision || !training || ceremony || d.scrimmage ? null
    : cond < REST_ADVICE.low ? `컨디션 ${cond} · 휴식 권장`
      : d.daysToNextMatch === 1 && cond < REST_ADVICE.beforeMatch ? `내일 경기 · 컨디션 ${cond} · 휴식 권장` : null;

  // 의견·버그 보내기에 덧붙이는 지금 게임 상태 (개인정보는 넣지 않는다)
  const screenName = inMatch ? '경기' : S.schoolId ? '학교 정보' : NAV.find((n) => n.key === S.screen)?.label ?? S.screen;
  const feedbackContext: [string, string][] = [
    ['학교', `${team.name} (${c.prefecture} · 학교 수준 ${team.prestige})`],
    ['날짜', d ? `${d.year}년차 · ${d.day}일째 · ${d.phase}` : `${c.year}년차 · 캠페인 종료`],
    ['화면', `${screenName}${S.playerId ? ' · 선수 정보 창' : ''}`],
    ['세이브 칸', S.slot ? `${S.slot}번` : '없음'],
  ];

  // 하루를 넘기는 버튼들. 넓은 화면에서는 머리띠에, 휴대폰에서는 아래쪽 고정 줄에 놓인다
  const actions = !inMatch && d && (
    <>
      {!d.userMatch && !ceremony && (
        d.daysToNextMatch == null
          ? <button className="btn ghost" data-tour="auto" onClick={() => (decision ? setClosed(null) : act('auto'))} title={decision ? '먼저 오늘의 결정을 내려야 합니다. 누르면 결정 창을 엽니다' : `올해 경기는 모두 끝났습니다. 학년이 끝나는 날까지 ${S.prefs.skip === 'mine' ? `정해 둔 훈련(${plan})으로` : 'AI 코치가 훈련을 맡아'} 넘어갑니다. 방식은 훈련 화면에서 바꿉니다`}>졸업식까지 진행</button>
          // 결정을 기다리는 사건이 있으면 넘어가지 않으므로, 조용히 무시하는 대신 결정 창을 다시 연다
          // 훈련 화면에서 마지막으로 고른 방식(내 훈련 / AI 코치)으로 넘긴다
          : <button className="btn ghost skip" data-tour="auto" onClick={() => (decision ? setClosed(null) : act('auto'))}
            title={decision ? '먼저 오늘의 결정을 내려야 합니다. 누르면 결정 창을 엽니다'
              : S.prefs.skip === 'mine' ? `정해 둔 훈련(${plan})으로 다음 경기일까지 넘어갑니다. 팀 컨디션이 ${REST_ADVICE.low} 아래인 날(경기 전날은 ${REST_ADVICE.beforeMatch} 아래)은 쉽니다. 감독이 결정할 일이 생기면 멈춥니다. 방식은 훈련 화면에서 바꿉니다`
                : 'AI 코치가 다음 경기일까지 훈련을 맡습니다. 감독이 결정할 일이 생기면 멈춥니다. 방식은 훈련 화면에서 바꿉니다'}>
            다음 경기까지<span className="d-only"> · {S.prefs.skip === 'mine' ? '내 훈련' : 'AI 훈련'}</span>
            <small className="m-only">{S.prefs.skip === 'mine' ? '내 훈련' : 'AI 훈련'}</small>
          </button>
      )}
      {restAdvice && (
        <button className="btn rest-today" onClick={() => act('restDay')} title="정해 둔 훈련 메뉴는 그대로 두고 오늘 하루만 쉽니다">오늘은 휴식</button>
      )}
      <button
        className={`btn continue ${decision || restAdvice ? 'alert' : ''}`}
        data-tour="continue"
        onClick={() => (decision ? setClosed(null) : act('proceed'))}
        title={decision ? '"오늘의 결정"을 먼저 골라야 하루가 넘어갑니다. 누르면 결정 창을 다시 엽니다' : d.userMatch ? '경기장으로 갑니다. 선발·전술을 확인한 뒤 1쿼터를 직접 시작합니다. 시작 전에는 홈으로 돌아올 수 있습니다. (단축키: 스페이스)' : restAdvice ? '컨디션이 낮으면 훈련 효율이 떨어지고 다치기 쉬우며, 경기력도 떨어집니다. 훈련 화면에서 휴식을 고를 수 있습니다. (단축키: 스페이스)' : '단축키: 스페이스'}
      >
        <span className="c-main">{d.userMatch ? '경기 준비' : decision ? '결정 필요' : ceremony ? '졸업식' : '계속'}<Icon name="next" /></span>
        <small>{d.userMatch ? d.userMatch.label : decision ? '오늘의 결정을 먼저 고르세요' : ceremony ? '3학년을 떠나보냅니다' : d.scrimmage ? '자체 청백전' : restAdvice ?? `훈련: ${plan}`}</small>
      </button>
    </>
  );

  return (
    <div ref={appRef} className={`app ${inMatch ? 'in-match' : ''}`} style={clubVars(team.name)}>
      <header ref={headerRef} className="app-header">
        <div className="club">
          <Crest name={team.name} size={34} />
          <div><b>{team.name}</b><span>{phone ? c.prefecture : `${c.prefecture} · 학교 수준 ${team.prestige}`}</span></div>
        </div>
        <div className="hdr-date" data-tour="date">
          <b>{d ? `${d.year}년차 · ${d.day}일째` : '캠페인 종료'}</b>
          <span>{d ? d.phase : `${c.year}년차`}</span>
        </div>
        <div className="spacer" />
        {inMatch && <span className="pill live">{S.match?.game.finished ? '경기 종료' : S.match && (S.match.possessions > 0 || S.match.feed.length > 0) ? '경기 중' : '경기 전'}</span>}
        {!inMatch && d && <NextChip d={d} />}
        <div className="hdr-act">{actions}</div>
        {/* 휴대폰: 받은 소식은 탭 대신 머리띠의 아이콘으로 */}
        {!inMatch && (
          <button className="hdr-inbox hdr-guide m-only" data-tour="guide" aria-label="화면 안내 다시 보기" onClick={() => setTour(true)}>
            <Icon name="help" />
          </button>
        )}
        {!inMatch && (
          <button className={`hdr-inbox m-only ${S.screen === 'inbox' && !S.schoolId ? 'on' : ''}`} data-tour="inbox" aria-label={unread ? `받은 소식, 읽지 않은 소식 ${unread}건` : '받은 소식'} onClick={() => act('screen', 'inbox')}>
            <Icon name="inbox" />
            {unread > 0 && <i className="badge">{unread > 9 ? '9+' : unread}</i>}
          </button>
        )}
      </header>

      {!inMatch && (
        <nav className="sidebar" aria-label="메뉴">
          {/* 넓은 화면: 메뉴 맨 위에 우리 학교 (머리띠의 학교 표시는 숨긴다) */}
          <div className="side-club">
            <Crest name={team.name} size={46} />
            <div><b>{team.name}</b><span>{c.prefecture} · <span className="nowrap">학교 수준 {team.prestige}</span></span></div>
          </div>
          {NAV.map((n) => (
            <button key={n.key} data-tour={n.key} className={`nav-item ${n.key === 'leaders' ? 'sep' : ''} ${S.screen === n.key && !S.schoolId ? 'on' : ''}`} onClick={() => act('screen', n.key)}>
              <Icon name={n.icon} />{n.label}
              {n.key === 'inbox' && unread > 0 && <span className="badge">{unread}</span>}
            </button>
          ))}
          <div className="side-foot">
            <div className="row"><span>팀 전력</span><Attr v={teamOverall(team)} /></div>
            <div className="row"><span>컨디션 {cond}</span><CondBar value={cond} /></div>
          </div>
          {/* 게임을 나가는 버튼이라 "계속" 옆이 아니라 메뉴 맨 끝에 둔다 */}
          <button className="nav-item nav-guide" data-tour="guide" onClick={() => setTour(true)}><Icon name="help" />화면 안내 보기</button>
          <button className="nav-item nav-feedback" aria-haspopup="dialog" title="개선 의견이나 버그를 만든 사람에게 메일로 알립니다" onClick={() => setFeedbackOpen(true)}><Icon name="send" />의견·버그 보내기</button>
          <button className="nav-item nav-reset" data-tour="exit" title="지금 게임은 그대로 저장됩니다. 표지에서 다른 칸의 게임을 이어 하거나 새 게임을 시작할 수 있습니다." onClick={() => act('menu')}><Icon name="back" />표지로 나가기</button>
        </nav>
      )}

      {/* 휴대폰 화면: '계속' 버튼과 메뉴를 엄지가 닿는 화면 아래에 고정한다 */}
      {!inMatch && (
        <div ref={dockRef} className="dock">
          {actions && <div className="dock-act">{actions}</div>}
          <nav className="tabbar" aria-label="아래쪽 메뉴">
            {TABS.map((n) => (
              <button key={n.key} data-tour={n.key} className={S.screen === n.key && !S.schoolId ? 'on' : ''} onClick={() => act('screen', n.key)}>
                <Icon name={n.icon} /><span>{n.label}</span>
              </button>
            ))}
            <button data-tour="more" className={MORE_KEYS.includes(S.screen) && !S.schoolId ? 'on' : ''} aria-haspopup="dialog" aria-expanded={moreShown} onClick={() => setMoreOpen(true)}>
              <Icon name="more" /><span>더보기</span>
            </button>
          </nav>
        </div>
      )}

      <div className="content">
        {S.saveFailed && <SaveWarning S={S} act={act} />}
        {/* 방금 보낸 하루의 결과: 다음 날로 넘어가거나 닫기 전까지 어느 화면에서든 보인다 */}
        {!inMatch && note && note.year === c.year && note.dayIndex === c.dayIndex && (
          <div key={`${note.year}-${note.dayIndex}`} className="day-note" role="status">
            <Icon name="training" />
            <b>{note.title}</b>
            {note.items.map((item) => <span key={item.text} className={`pill ${item.tone ?? ''}`}>{item.text}</span>)}
            <span className="spacer" />
            <button className="btn ghost small d-only" onClick={() => act('screen', 'inbox')}>소식에서 자세히</button>
            <button className="btn ghost small" aria-label="닫기" onClick={() => act('dismissDayNote')}>닫기</button>
          </div>
        )}
        {children}
      </div>
      {moreShown && !touring && (
        <MoreSheet
          current={S.schoolId ? null : S.screen}
          onClose={() => setMoreOpen(false)}
          onPick={(key) => { setMoreOpen(false); act('screen', key); }}
          onFeedback={() => { setMoreOpen(false); setFeedbackOpen(true); }}
          // 창을 닫지 않고 바로 나간다: 닫으면(setMoreOpen) 게임을 비운 뒤에 이 화면이 한 번 더 그려져 멈춘다. 표지로 가면 이 창도 함께 사라진다
          onExit={() => act('menu')}
        />
      )}
      {feedbackShown && !touring && <FeedbackModal context={feedbackContext} onClose={() => setFeedbackOpen(false)} />}
      {/* 은퇴 창이 먼저다: 닫고 나면 그날 아침의 결정 창이 이어서 뜬다 */}
      {touring
        ? <Tutorial team={team.name} years={campaignYears(S.career)} origin={S.career.originYear ?? 1} onClose={() => setTour(false)} />
        : farewell
          ? <FarewellModal f={farewell} onClose={() => act('dismissFarewell')} />
          : popup && <EventModal S={S} act={act} onClose={() => setClosed(popupKey)} />}
    </div>
  );
}

// 저장 실패 알림: 브라우저 저장 공간이 가득 찼거나 막혀 진행이 저장되지 않을 때. 지금 게임을 파일로 내보내게 한다
function SaveWarning({ S, act }: Pick<ViewProps, 'S' | 'act'>) {
  const [msg, setMsg] = useState('');
  const exportNow = async () => {
    const bundle = currentBundle(S);
    if (!bundle) return;
    try {
      const how = await deliverFile(await encodeSave(bundle), saveFileName(bundle));
      if (how !== 'cancel') setMsg(`파일로 ${how === 'shared' ? '보냈습니다' : '내려받았습니다'}. 표지의 "이어하기 → 파일로 이어하기"로 다시 열 수 있습니다.`);
    } catch {
      setMsg('파일을 만들지 못했습니다. 다시 시도해 주세요.');
    }
  };
  return (
    <div className="day-note save-warning" role="alert">
      <Icon name="alert" />
      <b>저장하지 못했습니다</b>
      <span>{msg || '브라우저 저장 공간이 가득 찼거나 막혀 있습니다. 이대로 창을 닫으면 마지막 저장 뒤의 진행이 사라지니, 지금 게임을 파일로 내보내 두세요.'}</span>
      <span className="spacer" />
      <button className="btn small primary" onClick={exportNow}>파일로 내보내기</button>
      <button className="btn ghost small" onClick={() => act('retrySave')}>다시 저장</button>
    </div>
  );
}
