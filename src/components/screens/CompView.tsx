import { standings } from '@/game/career/competition';
import { SEASON, outlookText, qualifiersFor, stageRule, userOutlook } from '@/game/career/season';
import type { Career, Competition, CompetitionKey, Match, Stage } from '@/game/types';
import { CalendarStrip, PageTitle, Panel, ResultList, SchoolName, isUser, linesOf, teamName, usePhone } from '@/components/shared/ui';
import type { ViewProps } from '@/components/shared/ui';

const STAGE: Record<Stage, string> = {
  group: '조별 리그', finalLeague: '결승 리그', playoff: '플레이오프', knockout: '토너먼트', national: '전국 대회', done: '종료',
};

// cut: 다음 단계로 가는 자리 수 (그 아래에 선을 긋는다)
export function StandingsTable({ career, title, ids, matches, onPick, cut }: { career: Career; title: string; ids: string[]; matches: Match[]; onPick?: (id: string) => void; cut?: number }) {
  return (
    <div className="table-wrap">
      <table className="data">
        <thead><tr><th className="l">{title}</th><th>승</th><th>패</th><th>득점</th><th>실점</th><th>득실</th></tr></thead>
        <tbody>
          {standings(ids, matches).map((r, i) => (
            <tr key={r.id} className={`${isUser(career, r.id) ? 'me' : ''} ${cut && i === cut - 1 && i < ids.length - 1 ? 'cut' : ''}`}>
              <td className="l"><span className="faint num">{i + 1}</span> <SchoolName id={r.id} name={teamName(career, r.id)} onPick={onPick} /></td>
              <td>{r.w}</td><td>{r.l}</td><td>{r.pf}</td><td>{r.pa}</td>
              <td className={r.pf - r.pa > 0 ? 'good' : r.pf - r.pa < 0 ? 'bad' : ''}>{r.pf - r.pa > 0 ? '+' : ''}{r.pf - r.pa}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// 우리 학교의 진출 경우의 수 (리그 단계에서 남은 경기가 있을 때). 대회 화면과 홈의 대회 칸이 함께 쓴다
export function OutlookNotice({ career, today = false }: { career: Career; today?: boolean }) {
  const o = userOutlook(career);
  if (!o) return null;
  return <div className={`notice ${o.status === 'out' ? 'bad' : ''}`}><b>{o.status === 'in' ? '진출 확정' : o.status === 'out' ? '탈락 확정' : '진출 경우의 수'}</b> · {outlookText(o, today)}</div>;
}

function Stepper({ career, c }: { career: Career; c: Competition }) {
  const steps: Stage[] = [...c.format, 'national'];
  const now = c.stage === 'done' ? steps.length : steps.indexOf(c.stage);
  return (
    <div className="stepper">
      {steps.map((s, i) => <span key={s} className={i < now ? 'done' : i === now ? 'now' : ''}>{i + 1}. {STAGE[s]}</span>)}
      <span className={c.stage === 'done' ? 'now' : ''}>{c.champion ? `우승 · ${teamName(career, c.champion)}` : '우승'}</span>
    </div>
  );
}

export default function CompView({ S, act }: ViewProps) {
  const phone = usePhone(); // 휴대폰: 다른 조 순위와 지난 라운드는 빼고, 우리 학교의 자리와 방금 끝난 라운드만
  const pick = (id: string) => act('school', id);
  const career = S.career;
  const c = career.comp;
  if (!c) {
    const i = career.calendar.findIndex((day, idx) => idx >= career.dayIndex && day.start);
    const start = i >= 0 ? career.calendar[i].start : undefined;
    return (
      <div className="page">
        <PageTitle title="대회" sub={start ? `다음 대회: ${SEASON.competitions[start].name} 현 예선 · ${i - career.dayIndex}일 후` : '올해 남은 대회가 없습니다'} />
        <Panel title={`${career.year}년차 일정`}><CalendarStrip career={career} /></Panel>
        <Panel title="대회 방식">
          <ul className="lines">
            {(Object.keys(SEASON.competitions) as CompetitionKey[]).map((key) => ({ key, ...SEASON.competitions[key] })).map((x) => (
              <li key={x.name}><b>{x.name}</b><span className="muted">{x.format.map((f) => STAGE[f]).join(' → ')} → 전국 대회 · <span className="nowrap">현 대표 {qualifiersFor(career, x.key)}곳</span></span></li>
            ))}
          </ul>
        </Panel>
      </div>
    );
  }
  const me = career.userTeamId;
  const mine = c.finish[me];
  const allRounds = [...c.rounds].reverse();
  const rounds = phone ? allRounds.slice(0, 1) : allRounds;
  const groups = phone ? (c.stage === 'group' ? c.groups?.filter((g) => g.ids.includes(me)) : undefined) : c.groups;
  return (
    <div className="page">
      <PageTitle title={c.name} sub={phone ? `현 대표 ${c.qualifiers}곳이 전국 대회에 나갑니다` : `${career.year}년차 · 현 대표 ${c.qualifiers}곳이 전국 대회에 나갑니다 · 학교 이름을 누르면 학교 정보`} />
      <Panel title="진행 단계">
        <Stepper career={career} c={c} />
        {stageRule(c) && <p className="hint" style={{ margin: '8px 0 0' }}>{stageRule(c)}</p>}
        {mine ? <div className="notice">우리 학교: {mine}</div> : <OutlookNotice career={career} />}
      </Panel>
      <div className="split">
        <div className="stack">
          {c.league && (
            <Panel title="결승 리그" flush><StandingsTable career={career} title="학교" ids={c.league.ids} matches={c.league.matches} onPick={pick} cut={c.qualifiers} /></Panel>
          )}
          {groups && groups.length > 0 && (
            <Panel title={phone ? '우리 조' : '조별 리그'} flush>
              <div className="groups">
                {groups.map((g) => (
                  <div key={g.name}><StandingsTable career={career} title={g.name} ids={g.ids} matches={g.matches} onPick={pick} cut={c.stage === 'group' ? 1 : undefined} /></div>
                ))}
              </div>
            </Panel>
          )}
          {(c.stage === 'knockout' || c.stage === 'playoff' || c.stage === 'national') && c.bracket.length > 1 && (
            <Panel title={`남은 학교 ${c.bracket.filter(Boolean).length}곳`}>
              <div className="row">
                {c.bracket.filter(Boolean).map((id) => <span key={id} className={`pill ${id === me ? 'club' : ''}`}><SchoolName id={id} name={teamName(career, id)} onPick={pick} /></span>)}
              </div>
            </Panel>
          )}
        </div>
        <Panel title={phone ? '최근 라운드' : '경기 결과'}>
          {rounds.length
            ? rounds.map((r, i) => <div key={rounds.length - i} className="stack" style={{ gap: 6 }}><h3 className="hint">{r.name}</h3><ResultList lines={linesOf(career, r.matches)} onPick={pick} /></div>)
            : <p className="muted">아직 치른 경기가 없습니다.</p>}
        </Panel>
      </div>
    </div>
  );
}
