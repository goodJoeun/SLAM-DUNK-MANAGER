// 일정: 올해 달력 전체를 시기별로 보여 준다. 지난 경기는 결과를, 남은 연습 경기와 상대가 정해진 공식전은 상대를 함께 적는다.
import { useState } from 'react';
import { knownFixtures, today, userMatchDays } from '@/game/career/season';
import { teamOverall } from '@/game/team/school';
import type { CalendarDay } from '@/game/types';
import { Attr, CalendarStrip, PageTitle, Panel, SchoolName, Seg, usePhone } from '@/components/shared/ui';
import type { ViewProps } from '@/components/shared/ui';

export default function ScheduleView({ S, act }: ViewProps) {
  const c = S.career;
  const d = today(c);
  const ours = new Set(userMatchDays(c)); // 우리 팀이 뛰는 날 (달력 순번)
  // 상대가 정해진 공식전 (조별·결승 리그는 남은 경기 모두, 토너먼트는 다음 경기만)
  const fixtures = knownFixtures(c);
  // 올해 치른 우리 경기의 결과 소식 (날짜 -> 소식)
  const results = new Map(S.inbox.filter((m) => m.kind === 'match' && m.year === c.year).map((m) => [m.day, m]));
  const pick = (id: string) => act('school', id);
  // 휴대폰에서는 긴 달력을 다 내려 보지 않게, 먼저 앞으로 남은 경기만 보여 준다
  const phone = usePhone();
  const [mode, setMode] = useState<'upcoming' | 'all'>(phone ? 'upcoming' : 'all');
  // 다가오는 경기: 오늘부터의 연습 경기, 우리가 뛰는 공식전, 졸업식
  const upcoming = ({ i, day }: { i: number; day: CalendarDay }) =>
    i >= c.dayIndex && (day.type === 'practice' || day.type === 'graduation' || (day.type === 'official' && ours.has(i)));

  // 이어지는 같은 시기끼리 묶는다
  const groups: { phase: string; days: { i: number; day: CalendarDay }[] }[] = [];
  c.calendar.forEach((day, i) => {
    const last = groups[groups.length - 1];
    if (last && last.phase === day.phase) last.days.push({ i, day });
    else groups.push({ phase: day.phase, days: [{ i, day }] });
  });

  const left = c.calendar.slice(c.dayIndex);
  const practiceLeft = left.filter((x) => x.type === 'practice').length;
  const officialLeft = [...ours].filter((i) => c.calendar[i].type === 'official').length;
  const next = d?.userMatch ? `오늘 · ${d.userMatch.opponent}` : d?.daysToNextMatch == null ? '올해 남은 경기 없음' : `${d.daysToNextMatch}일 후`;

  const row = ({ i, day }: { i: number; day: CalendarDay }) => {
    const past = i < c.dayIndex;
    const now = i === c.dayIndex && !c.finished;
    const result = results.get(i + 1);
    const opp = day.opponentId ? c.teams[day.opponentId] : undefined;
    let what;
    if (result) {
      // 소식 제목: "승리 · 우리 76 : 70 상대"
      what = (
        <button className="name-link sched-result" title="경기 소식 보기" onClick={() => act('openMessage', result.id)}>
          <span className={`pill ${result.won ? 'good' : 'bad'}`}>{result.won ? '승' : '패'}</span>
          {result.title.replace(/^(승리|패배) · /, '')}
        </button>
      );
    } else if (day.type === 'practice') {
      what = <>연습 경기{opp && <> · <SchoolName id={opp.id} name={opp.name} onPick={pick} /> <Attr v={teamOverall(opp)} /></>}</>;
    } else if (day.type === 'official') {
      const f = fixtures[i];
      const fo = f ? c.teams[f.id] : undefined;
      what = past || !ours.has(i) ? <span className="faint">공식전 · 우리 경기 없음</span>
        : fo ? <><b>{c.comp ? f.label.replace(`${c.comp.name} 현 예선 `, '').replace(`${c.comp.name} `, '') : f.label}</b> · <SchoolName id={fo.id} name={fo.name} onPick={pick} /> <Attr v={teamOverall(fo)} /></>
        : <b>공식전{day.start ? ' · 대회 첫날' : ' · 상대 미정'}</b>;
    } else if (day.type === 'graduation') {
      what = <b>졸업식 · 3학년 졸업, 다음 날 신입생 입학</b>;
    } else {
      what = <span className="faint">{day.camp ? '합숙 훈련' : '훈련'}</span>;
    }
    return (
      <li key={i} className={`sched-day ${day.type} ${past ? 'past' : ''} ${now ? 'now' : ''}`}>
        <span className="num">{i + 1}일</span>
        <span className="what">{what}</span>
        {now && <span className="pill club">오늘</span>}
      </li>
    );
  };

  return (
    <div className="page">
      <PageTitle title="일정" sub={`${c.year}년차 · 전체 ${c.calendar.length}일 · 학교 이름을 누르면 학교 정보, 지난 경기를 누르면 경기 소식`}>
        <Seg label="일정 보기" options={{ upcoming: '다가오는 경기', all: '전체 일정' }} value={mode} onChange={(v) => setMode(v as 'upcoming' | 'all')} />
      </PageTitle>
      <Panel title={`${c.year}년차 달력`}>
        <div className="kv">
          <div><small>오늘</small><b>{c.finished ? '종료' : `${c.dayIndex + 1}일째`}</b><span className="muted">{d?.phase ?? '캠페인 종료'}</span></div>
          <div><small>다음 경기</small><b>{next}</b></div>
          <div><small>남은 연습 경기</small><b>{practiceLeft}경기</b></div>
          <div><small>남은 공식전</small><b>{officialLeft}일</b><span className="muted">대회에서 살아남는 동안</span></div>
        </div>
        <CalendarStrip career={c} />
      </Panel>
      <div className="sched">
        {mode === 'upcoming' && !groups.some((g) => g.days.some(upcoming)) && <Panel title="다가오는 경기"><p className="muted">올해 남은 경기가 없습니다.</p></Panel>}
        {groups.map((g) => {
          const from = g.days[0].i;
          const to = g.days[g.days.length - 1].i;
          const days = mode === 'upcoming' ? g.days.filter(upcoming) : g.days;
          if (!days.length) return null;
          const state = to < c.dayIndex ? '지남' : from > c.dayIndex ? `${from - c.dayIndex}일 후 시작` : '진행 중';
          return (
            <Panel key={from} title={g.phase} flush action={<span className="hint">{from + 1}~{to + 1}일 · {state}</span>} className={to < c.dayIndex ? 'sched-past' : ''}>
              <ul className="sched-list">{days.map(row)}</ul>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
