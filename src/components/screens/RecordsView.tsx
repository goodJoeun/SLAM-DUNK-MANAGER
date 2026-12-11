import { POS, PageTitle, Panel, pct } from '@/components/shared/ui';
import type { ViewProps } from '@/components/shared/ui';
import { TRAITS } from '@/game/team/people';
import type { Alumnus } from '@/game/types';

// 졸업생 명부: 내 임기 중에 졸업한 선수 (최근 졸업 먼저, 같은 해는 종합 능력치 순)
export function AlumniTable({ list }: { list: Alumnus[] }) {
  const rows = [...list].sort((a, b) => b.graduated - a.graduated || b.ovr - a.ovr);
  return (
    <div className="table-wrap"><table className="data">
      <thead><tr>
        <th className="l name">선수</th><th className="l">재학</th><th title="처음 봤을 때 → 졸업할 때의 종합 능력치">종합</th>
        <th title="내 임기 중 공식전 출전 수">공식전</th><th title="경기당 득점">득점</th><th title="경기당 리바운드">리바</th><th title="경기당 어시스트">어시</th><th className="l">최다 득점 경기</th>
      </tr></thead>
      <tbody>
        {rows.map((a) => {
          const grew = a.from ? a.ovr - a.from.ovr : 0;
          return (
            <tr key={a.id}>
              <td className="l name">
                <b>{a.name}</b> <span className="faint">{POS[a.pos]}</span>
                {a.trait && <span className="faint" title={TRAITS[a.trait].info}> · {TRAITS[a.trait].label}</span>}
                {a.star ? <span className="pill club" style={{ marginLeft: 6 }}>특급 신입생</span> : a.scouted ? <span className="pill" style={{ marginLeft: 6 }}>영입</span> : null}
              </td>
              <td className="l">{a.since === a.graduated ? `${a.graduated}년차` : `${a.since}~${a.graduated}년차`}{a.from && !a.from.joined && <span className="faint"> · 부임 전 입학</span>}</td>
              <td>{a.from ? <>{a.from.ovr} → <b>{a.ovr}</b> {grew !== 0 && <span className={grew > 0 ? 'good' : 'bad'}>({grew > 0 ? '+' : ''}{grew})</span>}</> : <b>{a.ovr}</b>}</td>
              <td>{a.games}</td>
              <td>{a.games ? <b>{a.pts.toFixed(1)}</b> : '-'}</td><td>{a.games ? a.reb.toFixed(1) : '-'}</td><td>{a.games ? a.ast.toFixed(1) : '-'}</td>
              <td className="l">{a.best ? <>{a.best.pts}점 <span className="faint">· {a.best.year}년차 {a.best.opponent}</span></> : <span className="faint">-</span>}</td>
            </tr>
          );
        })}
      </tbody>
    </table></div>
  );
}

export default function RecordsView({ S, act }: ViewProps) {
  const c = S.career;
  const roster = new Set(c.teams[c.userTeamId].players.map((p) => p.id));
  const mine = Object.values(c.stats).filter((s) => s.teamId === c.userTeamId && s.gp > 0).sort((a, b) => b.pts / b.gp - a.pts / a.gp);
  return (
    <div className="page">
      <PageTitle title="기록" sub={`${c.year}년차 공식전 기준 · 우리 학교 선수 기록, 졸업생 명부, 역대 대회 성적`}>
        <button className="btn small" onClick={() => act('screen', 'leaders')}>현·대회 선수 순위는 리더보드에서</button>
      </PageTitle>
      <Panel title="우리 학교 선수 기록 · 경기당 평균" flush action={mine.length > 0 && <span className="hint">경기 수만 합계 · 선수를 누르면 상세</span>}>
        {mine.length ? (
          <div className="table-wrap"><table className="data">
            <thead><tr><th className="l name">선수</th><th title="출전한 경기 수 (합계)">경기</th><th title="경기당 출전 시간">분</th><th title="경기당 득점">득점</th><th title="경기당 리바운드">리바</th><th title="경기당 어시스트">어시</th><th title="경기당 스틸">스틸</th><th title="경기당 블록">블록</th><th title="야투 성공률">야투%</th><th title="3점슛 성공률">3점%</th></tr></thead>
            <tbody>
              {mine.map((s) => (
                <tr key={s.id} className={roster.has(s.id) ? 'click' : ''} onClick={roster.has(s.id) ? () => act('player', s.id) : undefined}>
                  <td className="l name">{roster.has(s.id) ? <button type="button" className="name-link" aria-label={`${s.name} 상세 보기`}>{s.name}</button> : s.name}</td><td>{s.gp}</td><td>{(s.sec / 60 / s.gp).toFixed(1)}</td>
                  <td><b>{(s.pts / s.gp).toFixed(1)}</b></td><td>{(s.reb / s.gp).toFixed(1)}</td><td>{(s.ast / s.gp).toFixed(1)}</td>
                  <td>{(s.stl / s.gp).toFixed(1)}</td><td>{(s.blk / s.gp).toFixed(1)}</td><td>{pct(s.fgm, s.fga)}</td><td>{pct(s.tpm, s.tpa)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="empty">올해 공식전 기록이 아직 없습니다.</p>}
      </Panel>
      <Panel title="졸업생 명부" flush action={<span className="hint">내 임기 중에 졸업한 선수 · 기록은 내 임기 중 공식전</span>}>
        {c.alumni?.length ? <AlumniTable list={c.alumni} /> : <p className="empty">아직 졸업한 선수가 없습니다. 졸업식 날 3학년의 기록이 여기에 남습니다.</p>}
      </Panel>
      <Panel title="역대 대회 성적" flush>
        {c.results.length ? (
          <div className="table-wrap"><table className="data">
            <thead><tr><th className="l">연도</th><th className="l">대회</th><th className="l">우리 학교</th><th className="l">현 예선 1위</th><th className="l">전국 우승</th></tr></thead>
            <tbody>
              {c.results.map((r, i) => (
                <tr key={i}><td className="l">{r.year}년차</td><td className="l">{r.name}</td><td className="l"><b>{r.userFinish}</b></td><td className="l">{r.prefChampion}</td><td className="l">{r.champion}</td></tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="empty">아직 끝난 대회가 없습니다.</p>}
      </Panel>
    </div>
  );
}
