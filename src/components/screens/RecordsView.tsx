import { POS, PageTitle, Panel, SchoolName, pct } from '@/components/shared/ui';
import type { ViewProps } from '@/components/shared/ui';
import { TRAITS } from '@/game/team/people';
import type { Alumnus, Award, Meeting, Rivalry } from '@/game/types';
import { AWARD_LABEL, YEAR_AWARDS, majorAward } from '@/game/career/season';
import { useState } from 'react';

// 한 대회의 시상 목록. 우리 학교 선수는 눈에 띄게 한다 (소식·기록 화면)
export function AwardList({ awards, mine }: { awards: Award[]; mine: string }) {
  return (
    <ul className="lines awards">
      {awards.map((a, i) => (
        <li key={i} className={a.teamId === mine ? 'ours' : ''}>
          <span className={`pill ${majorAward(a.kind) ? 'club' : ''}`}>{AWARD_LABEL[a.kind]}</span>
          <b>{a.name}</b><span className="muted">{a.team}</span>
          <span className="faint">{a.value}</span>
        </li>
      ))}
    </ul>
  );
}

// 맞대결 한 경기: "1년차 인터하이 현 예선 C조 3차전 77 : 104 패"
export const meetingText = (m: Meeting) => `${m.year}년차 ${m.label} ${m.us} : ${m.them} ${m.us > m.them ? '승' : '패'}`;

// 한 학교와의 맞대결 전적 한 줄 (경기 날 카드·학교 화면)
export const rivalGames = (r: Rivalry) => r.w + r.l + r.pw + r.pl;

export function HeadToHead({ r }: { r: Rivalry }) {
  const parts = [
    r.w + r.l > 0 && `공식전 ${r.w}승 ${r.l}패`,
    r.pw + r.pl > 0 && `연습 경기 ${r.pw}승 ${r.pl}패`,
    r.lastOfficial ? `지난 공식전: ${meetingText(r.lastOfficial)}` : r.lastPractice && `지난 경기: ${meetingText(r.lastPractice)}`,
  ].filter(Boolean);
  return <>{parts.join(' · ')}</>;
}

// 맞대결 전적표: 많이 붙은 학교부터 (공식전 먼저)
function RivalsTable({ rivals, onPick }: { rivals: Record<string, Rivalry>; onPick: (id: string) => void }) {
  const rows = Object.entries(rivals).filter(([, r]) => rivalGames(r) > 0).sort(([, a], [, b]) => (b.w + b.l) - (a.w + a.l) || (b.pw + b.pl) - (a.pw + a.pl));
  return (
    <div className="table-wrap"><table className="data">
      <thead><tr><th className="l">학교</th><th>공식전</th><th>연습 경기</th><th className="l">지난 공식전</th></tr></thead>
      <tbody>
        {rows.map(([id, r]) => (
          <tr key={id}>
            <td className="l"><SchoolName id={id} name={r.name} onPick={onPick} /></td>
            <td>{r.w + r.l ? <><b className={r.w > r.l ? 'good' : r.w < r.l ? 'bad' : ''}>{r.w}승 {r.l}패</b></> : <span className="faint">-</span>}</td>
            <td>{r.pw + r.pl ? `${r.pw}승 ${r.pl}패` : <span className="faint">-</span>}</td>
            <td className="l">{r.lastOfficial ? meetingText(r.lastOfficial) : <span className="faint">-</span>}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}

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
                {a.awards?.length ? <div className="faint" title={a.awards.join('\n')}>수상 {a.awards.length} · {a.awards.slice(-2).join(', ')}{a.awards.length > 2 ? ' 외' : ''}</div> : null}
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

const mvpOf = (awards?: Award[]) => {
  // 대회 시상만 받는다 (연말 시상식은 시상 기록 패널에)
  const a = awards?.find((x) => x.kind === 'mvp');
  return a ? <>{a.name} <span className="faint">{a.team}</span></> : <span className="faint">-</span>;
};
// 우리 선수별로 묶는다: '채치수 베스트 5·리바운드왕'
const oursOf = (awards: Award[] | undefined, mine: string) => {
  const by = new Map<string, string[]>();
  for (const a of awards ?? []) if (a.teamId === mine) by.set(a.name, [...(by.get(a.name) ?? []), AWARD_LABEL[a.kind]]);
  return by.size ? [...by].map(([n, k]) => `${n} ${k.join('·')}`).join(', ') : <span className="faint">{awards ? '없음' : '-'}</span>;
};

// 역대 시상 기록: 해마다의 연말 시상식, 그리고 우리 학교 선수가 받은 모든 상
function AwardHistory({ awards, mine }: { awards: Award[]; mine: string }) {
  const years = [...new Set(awards.filter((a) => a.key === 'year').map((a) => a.year))].sort((a, b) => b - a);
  const [year, setYear] = useState<number | 'ours'>(years[0] ?? 'ours');
  const shown = year === 'ours' ? awards.filter((a) => a.teamId === mine).slice().reverse() : awards.filter((a) => a.key === 'year' && a.year === year);
  return (
    <div className="award-history">
      <div className="row" role="tablist" aria-label="시상 기록 고르기">
        {years.map((y) => <button key={y} role="tab" aria-selected={year === y} className={`btn small ${year === y ? 'primary' : ''}`} onClick={() => setYear(y)}>{y}년차 {YEAR_AWARDS}</button>)}
        <button role="tab" aria-selected={year === 'ours'} className={`btn small ${year === 'ours' ? 'primary' : ''}`} onClick={() => setYear('ours')}>우리 학교 수상 전체</button>
      </div>
      {shown.length
        ? year === 'ours'
          ? <ul className="lines awards">{shown.map((a, i) => <li key={i}><span className={`pill ${majorAward(a.kind) ? 'club' : ''}`}>{AWARD_LABEL[a.kind]}</span><b>{a.name}</b><span className="muted">{a.year}년차 {a.comp}</span><span className="faint">{a.value}</span></li>)}</ul>
          : <AwardList awards={shown} mine={mine} />
        : <p className="empty">{year === 'ours' ? '아직 우리 학교 선수가 받은 상이 없습니다.' : '기록이 없습니다.'}</p>}
    </div>
  );
}

export default function RecordsView({ S, act }: ViewProps) {
  const c = S.career;
  const roster = new Set(c.teams[c.userTeamId].players.map((p) => p.id));
  const mine = Object.values(c.stats).filter((s) => s.teamId === c.userTeamId && s.gp > 0).sort((a, b) => b.pts / b.gp - a.pts / a.gp);
  return (
    <div className="page">
      <PageTitle title="기록" sub={`${c.year}년차 공식전 기준 · 우리 학교 선수 기록, 졸업생 명부, 맞대결 전적, 역대 대회 성적`}>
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
      <Panel title="시상 기록" action={<span className="hint">연말 시상식은 졸업식 날 한 해 공식전 기록으로 뽑습니다 · 대회마다의 시상은 아래 역대 대회 성적에</span>}>
        {c.awards?.length ? <AwardHistory awards={c.awards} mine={c.userTeamId} /> : <p className="empty">아직 시상 기록이 없습니다. 대회가 끝날 때와 졸업식 날 상을 줍니다.</p>}
      </Panel>
      <Panel title="졸업생 명부" flush action={<span className="hint">내 임기 중에 졸업한 선수 · 기록은 내 임기 중 공식전</span>}>
        {c.alumni?.length ? <AlumniTable list={c.alumni} /> : <p className="empty">아직 졸업한 선수가 없습니다. 졸업식 날 3학년의 기록이 여기에 남습니다.</p>}
      </Panel>
      <Panel title="맞대결 전적" flush action={<span className="hint">우리와 붙은 학교 · 학교 이름을 누르면 학교 정보</span>}>
        {c.rivals && Object.keys(c.rivals).length ? <RivalsTable rivals={c.rivals} onPick={(id) => act('school', id)} /> : <p className="empty">아직 맞대결 기록이 없습니다. 경기를 치를 때마다 쌓입니다.</p>}
      </Panel>
      <Panel title="역대 대회 성적" flush>
        {c.results.length ? (
          <div className="table-wrap"><table className="data">
            <thead><tr><th className="l">연도</th><th className="l">대회</th><th className="l">우리 학교</th><th className="l">현 예선 1위</th><th className="l">전국 우승</th><th className="l" title="현 예선 우승 학교에서 뽑는다">MVP</th><th className="l">우리 학교 수상</th></tr></thead>
            <tbody>
              {c.results.map((r, i) => (
                <tr key={i}><td className="l">{r.year}년차</td><td className="l">{r.name}</td><td className="l"><b>{r.userFinish}</b></td><td className="l">{r.prefChampion}</td><td className="l">{r.champion}</td>
                  <td className="l">{mvpOf(r.awards)}</td>
                  <td className="l">{oursOf(r.awards, c.userTeamId)}</td></tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="empty">아직 끝난 대회가 없습니다.</p>}
      </Panel>
    </div>
  );
}
