// 학교 정보: 다른 학교의 이름을 누르면 열린다.
// 누구나 알 수 있는 것(학교 수준, 전력, 명단, 올해 성적과 기록)만 보여 준다.
// 전술과 강·약점은 공식전 전 상대 분석으로만 알 수 있다 (scouting.ts).
import { overall } from '@/game/match/engine';
import { teamOverall } from '@/game/team/school';
import { awardText, playerAwards, today } from '@/game/career/season';
import { scoutReport } from '@/game/coach/scouting';
import { upcomingOriginals } from '@/game/team/dataset';
import { standings } from '@/game/career/competition';
import type { Team } from '@/game/types';
import { Attr, Crest, Icon, Panel, PosBadge, ResultList, clubVars, linesOf, userTeam } from '@/components/shared/ui';
import type { ViewProps } from '@/components/shared/ui';
import Portrait, { licensedPortrait } from '@/components/shared/Portrait';
import { useEffect, useRef, useState } from 'react';
import { useDialog } from '@/components/shared/dialog';
import { TRAITS, traitOf } from '@/game/team/people';
import { POS_NAME } from '@/components/shared/ui';
import { meetingText } from './RecordsView';
import type { Player } from '@/game/types';

// 다른 학교 선수 한 명을 크게 보는 창: 사진을 크게 보여 주고, 좌우로 넘겨 명단을 훑어볼 수 있다.
// 능력치는 명단과 같은 규칙으로, 알려진 선수(주요 선수)만 종합을 보여 준다.
function PlayerPhoto({ player: p, team, src, known, index, total, onMove, onClose }: {
  player: Player; team: Team; src?: string; known: boolean; index: number; total: number; onMove: (d: number) => void; onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') onMove(-1);
      else if (e.key === 'ArrowRight') onMove(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onMove]);
  const box = useRef<HTMLDivElement>(null);
  useDialog(box, onClose);
  const trait = TRAITS[traitOf(p)];
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={box} className="modal photo-card" role="dialog" aria-modal="true" aria-labelledby="photo-name" tabIndex={-1} style={clubVars(team.name)} onClick={(e) => e.stopPropagation()}>
        <div className="photo-frame"><Portrait key={p.id} name={p.name} src={src} size={320} /></div>
        <div className="photo-info">
          <span className="eyebrow">{team.name} · {index + 1} / {total}</span>
          <h2 id="photo-name">{p.name}</h2>
          <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
            <PosBadge pos={p.pos} /><span>{POS_NAME[p.pos]} · {p.year}학년</span>
            {p.fixed && <span className="pill">원작 선수</span>}
            <span className="pill club" title={trait.info}>{trait.label}</span>
          </div>
          <div className="photo-ovr">
            <small>종합</small>
            {known ? <Attr v={overall(p)} big /> : <b className="faint" title="상대 분석을 하면 주요 선수의 능력치를 알 수 있습니다">?</b>}
          </div>
        </div>
        <div className="row photo-nav">
          <button className="btn" onClick={() => onMove(-1)} aria-label="이전 선수"><Icon name="back" />이전</button>
          <button className="btn" onClick={() => onMove(1)} aria-label="다음 선수">다음<Icon name="next" /></button>
          <span className="spacer" />
          <button className="btn primary" onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}

export default function SchoolView({ S, act, team }: ViewProps & { team: Team }) {
  const c = S.career;
  const mine = userTeam(c);
  const ovr = teamOverall(team);
  const gap = ovr - teamOverall(mine);
  const local = c.regionIds.includes(team.id);
  const prep = today(c)?.prep;
  const days = prep && prep.opponentId === team.id ? prep.days : 0;
  const report = scoutReport(team, days);
  const top = new Set(report.players.map((p) => p.name));
  const roster = [...team.players].sort((a, b) => a.pos - b.pos || b.year - a.year);
  // 앞으로 입학할 원작 선수 (입학하는 해별)
  const later = upcomingOriginals(c, team);
  const laterYears = [...new Set(later.map((x) => x.year))];
  // 크게 보고 있는 선수 (명단에서의 순번)
  const [viewing, setViewing] = useState<number | null>(null);
  const shown = viewing != null ? roster[viewing] : undefined;
  const move = (d: number) => setViewing((i) => (i == null ? i : (i + d + roster.length) % roster.length));

  // 진행 중인 대회에서의 위치와 치른 경기
  const comp = c.comp;
  const finish = comp?.finish[team.id];
  const group = comp?.groups?.find((g) => g.ids.includes(team.id));
  const table = group ? standings(group.ids, group.matches) : comp?.league?.ids.includes(team.id) ? standings(comp.league.ids, comp.league.matches) : null;
  const rank = table ? table.findIndex((r) => r.id === team.id) : -1;
  const row = rank >= 0 ? table![rank] : null;
  const played = (comp?.rounds ?? [])
    .flatMap((r) => r.matches.filter((m) => m.home === team.id || m.away === team.id).map((m) => ({ round: r.name, m })))
    .reverse();
  const wins = played.filter((x) => x.m.winner === team.id).length;

  // 올해 공식전 기록 (경기당 득점 순)
  const stats = Object.values(c.stats).filter((s) => s.teamId === team.id && s.gp > 0).sort((a, b) => b.pts / b.gp - a.pts / a.gp).slice(0, 6);
  // 지난 대회 성적: 현 예선 1위와 전국 우승만 기록에 남는다
  const titles = c.results.filter((r) => r.prefChampion === team.name || r.champion === team.name);

  return (
    <div className="page" style={clubVars(team.name)}>
      <div className="row between">
        <button className="btn small ghost" onClick={() => act('school', null)}><Icon name="back" />돌아가기</button>
      </div>

      <div className="profile-head">
        <Crest name={team.name} size={64} />
        <div className="who">
          <span className="muted">{local ? c.prefecture : '다른 현 대표'}</span>
          <h1>{team.name}</h1>
          <div className="row">
            {finish && <span className="pill club">{comp!.name} · {finish}</span>}
            {days > 0 && <span className="pill good">상대 분석 {days}일</span>}
          </div>
        </div>
        <div className="ratings-sum">
          <div>팀 전력<Attr v={ovr} big /></div>
          <div>우리와의 차이<b className={gap > 0 ? 'bad' : gap < 0 ? 'good' : ''} style={{ fontSize: 18 }}>{gap > 0 ? `+${gap}` : gap}</b></div>
          <div>학교 수준<b style={{ fontSize: 18, color: 'var(--text)' }}>{team.prestige}</b></div>
        </div>
      </div>

      {shown && (
        <PlayerPhoto player={shown} team={team} src={S.portraits[shown.name] ?? licensedPortrait(shown)} known={top.has(shown.name)}
          index={viewing!} total={roster.length} onMove={move} onClose={() => setViewing(null)} />
      )}
      <div className="split">
        <div className="stack">
          <Panel title="선수 명단" flush action={<span className="hint">선수를 누르면 크게 봅니다 · 능력치는 주요 선수 3명만 알려져 있습니다</span>}>
            <div className="table-wrap"><table className="data">
              <thead><tr><th className="l">포지션</th><th className="l name">이름</th><th>학년</th><th>종합</th></tr></thead>
              <tbody>
                {roster.map((p, i) => (
                  <tr key={p.id} className="click" onClick={() => setViewing(i)} title="누르면 사진을 크게 봅니다">
                    <td className="l"><PosBadge pos={p.pos} /></td>
                    <td className="l name"><span className="name-cell"><Portrait name={p.name} src={S.portraits[p.name] ?? licensedPortrait(p)} size={26} round /><span><button type="button" className="name-link" aria-label={`${p.name} 사진 크게 보기`}>{p.name}</button>{p.fixed && <span className="pill" style={{ marginLeft: 6 }}>원작</span>}{top.has(p.name) && <span className="pill club" style={{ marginLeft: 6 }}>주요 선수</span>}{playerAwards(S.career, p.id).length > 0 && <span className="pill good" style={{ marginLeft: 6 }} title={playerAwards(S.career, p.id).map((a) => `${awardText(a)} · ${a.value}`).join('\n')}>수상 {playerAwards(S.career, p.id).length}</span>}</span></span></td>
                    <td>{p.year}학년</td>
                    <td>{top.has(p.name) ? <Attr v={overall(p)} /> : <span className="faint">?</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </Panel>
          <Panel title="전술과 강·약점">
            {days > 0 ? (
              <ul className="lines">
                <li><span>즐겨 쓰는 전술</span><b>{report.tactics}</b></li>
                {report.sections.flatMap((sec) => sec.lines).map((l) => <li key={l}><span>{l}</span></li>)}
              </ul>
            ) : (
              <p className="muted">
                아직 분석하지 않은 학교입니다. 다음 공식전 상대로 정해지면, 경기 전 훈련일에 훈련 대신 상대 분석을 해서 전술과 강·약점을 알아낼 수 있습니다.
              </p>
            )}
          </Panel>
        </div>

        <div className="stack">
          {laterYears.length > 0 && (
            <Panel title="입학 예정인 원작 선수">
              <ul className="lines">
                {laterYears.map((y) => (
                  <li key={y}>
                    <span className="muted">{y}년차 입학{y - c.year === 1 ? ' (내년)' : ''}</span>
                    <span className="row" style={{ gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {later.filter((x) => x.year === y).map((x) => <span key={x.name} className="row" style={{ gap: 4 }}><PosBadge pos={x.pos} /><b>{x.name}</b></span>)}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {c.rivals?.[team.id] && (() => {
            const r = c.rivals[team.id];
            return (
              <Panel title="우리와의 전적">
                <div className="kv">
                  <div><small>공식전</small><b className={r.w > r.l ? 'good' : r.w < r.l ? 'bad' : ''}>{r.w}승 {r.l}패</b></div>
                  <div><small>연습 경기</small><b>{r.pw}승 {r.pl}패</b></div>
                </div>
                <ul className="lines">
                  {r.lastOfficial && <li><span className="muted">지난 공식전</span><b>{meetingText(r.lastOfficial)}</b></li>}
                  {r.lastPractice && <li><span className="muted">지난 연습 경기</span><b>{meetingText(r.lastPractice)}</b></li>}
                </ul>
              </Panel>
            );
          })()}
          <Panel title={comp ? `${comp.name} 성적` : '대회 성적'}>
            {comp && (row || played.length > 0) ? (
              <>
                <div className="kv">
                  {row && <div><small>{group ? group.name : '결승 리그'}</small><b>{rank + 1}위</b><span className="muted">{row.w}승 {row.l}패 · 득실 {row.pf - row.pa > 0 ? '+' : ''}{row.pf - row.pa}</span></div>}
                  <div><small>이번 대회</small><b>{wins}승 {played.length - wins}패</b></div>
                </div>
                {played.slice(0, 6).map(({ round, m }) => (
                  <div key={round} className="stack" style={{ gap: 6 }}>
                    <h3 className="hint">{round}</h3>
                    <ResultList lines={linesOf(c, [m])} onPick={(id) => act('school', id)} />
                  </div>
                ))}
              </>
            ) : <p className="muted">{comp ? '이번 대회에서 아직 치른 경기가 없습니다.' : '지금은 진행 중인 대회가 없습니다.'}</p>}
            {titles.length > 0 && (
              <ul className="lines">
                {titles.map((r) => <li key={`${r.year}-${r.key}`}><span className="muted">{r.year}년차 {r.name}</span><b>{r.champion === team.name ? '전국 우승' : '현 예선 1위'}</b></li>)}
              </ul>
            )}
          </Panel>
          <Panel title={`${c.year}년차 공식전 기록`} flush>
            {stats.length ? (
              <div className="table-wrap"><table className="data">
                <thead><tr><th className="l name">선수</th><th>경기</th><th>득점</th><th>리바</th><th>어시</th></tr></thead>
                <tbody>
                  {stats.map((s) => (
                    <tr key={s.id}>
                      <td className="l name">{s.name}</td><td>{s.gp}</td>
                      <td><b>{(s.pts / s.gp).toFixed(1)}</b></td><td>{(s.reb / s.gp).toFixed(1)}</td><td>{(s.ast / s.gp).toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            ) : <p className="empty">올해 공식전 기록이 아직 없습니다.</p>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
