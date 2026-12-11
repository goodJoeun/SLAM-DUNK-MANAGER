import { Fragment, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { PROGRAMS, RECRUIT_MODEL, SCHOOL, buzzOf, buzzedOvr, teamOverall, underdogOf } from '@/game/team/school';
import { AWARD_LABEL, RECRUITING, awardText, majorAward, campaignYears, playerAwards, prospectsOf, recruitChance } from '@/game/career/season';
import { originalsEntering, upcomingOriginals } from '@/game/team/dataset';
import { overall } from '@/game/match/engine';
import { CAPTAIN, FAST_GROWTH, MEET, MEETINGS, TRAITS, captainBlock, captainOf, growthBoost, meetBlock, meetingsLeft, moraleLabel, moraleOf, traitOf } from '@/game/team/people';
import type { Career, MeetKey, Player, RatingKey, TrendPoint } from '@/game/types';
import type { Act } from '@/state/useGame';
import Portrait, { PortraitEditor, licensedPortrait } from '@/components/shared/Portrait';
import {
  ATTR_GROUPS, Attr, CondBar, Crest, Icon, PageTitle, Panel, POS_NAME, PosBadge, RATING_SHORT, Rating, Seg, Select, Sheet, SortTh, Stars,
  abilityStars, attrClass, pct, potentialStars, usePhone, userTeam,
} from '@/components/shared/ui';
import type { ViewProps } from '@/components/shared/ui';

type SortKey = 'lineup' | 'pos' | 'name' | 'year' | 'ovr' | 'pot' | 'cond' | 'morale' | 'gp' | 'min' | 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'fg' | 'tp' | RatingKey | `g:${number}`;

const FOCUS_PROGRAMS = Object.fromEntries(Object.entries(PROGRAMS).filter(([k]) => k !== 'rest' && k !== 'scout').map(([k, v]) => [k, v.label]));
const VIEWS = { attrs: '능력치', status: '상태', stats: '기록', recruit: '스카우트' };
type View = keyof typeof VIEWS;

// 신입생 스카우트: 중학 유망주 가운데 영입 목표를 고른다. 결과는 학년이 바뀔 때 정해진다.
function RecruitPanel({ c, act }: { c: Career; act: Act }) {
  const phone = usePhone();
  const team = userTeam(c);
  if (c.year >= campaignYears(c)) {
    // 마지막 해에는 뽑을 신입생이 없으므로, 임기 중에 들어온 선수들이 얼마나 컸는지 돌아본다
    const mine = team.players.filter((p) => p.joined).sort((a, b) => b.year - a.year || overall(b) - overall(a));
    return (
      <>
        <Panel title="내가 뽑은 선수들" flush={mine.length > 0} action={mine.length > 0 && <span className="hint">선수를 누르면 상세</span>}>
          {mine.length ? (
            <div className="table-wrap"><table className="data">
              <thead><tr>
                <th className="l">포지션</th><th className="l name">이름</th><th className="c">학년</th><th className="l">들어온 경위</th><th>입학 때</th><th>지금</th><th>성장</th>
              </tr></thead>
              <tbody>
                {mine.map((p) => {
                  const now = overall(p);
                  const diff = now - p.joined!.ovr;
                  return (
                    <tr key={p.id} className="click" onClick={() => act('player', p.id)}>
                      <td className="l"><PosBadge pos={p.pos} /></td>
                      <td className="l name"><button type="button" className="name-link" data-player={p.id}>{p.name}</button></td>
                      <td className="c">{p.year}</td>
                      <td className="l">
                        {p.fixed ? <span className="pill">원작 선수</span> : p.joined!.scouted ? <span className="pill good">영입 성공</span> : p.joined!.star ? <span className="pill warn">특급 신입생</span> : <span className="muted">일반 입학</span>}
                      </td>
                      <td><Attr v={p.joined!.ovr} /></td>
                      <td><Attr v={now} /></td>
                      <td><b className={diff > 0 ? 'good' : ''}>{diff > 0 ? `+${diff}` : diff}</b></td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          ) : <p className="muted">임기 중에 입학한 선수의 기록이 없습니다.</p>}
        </Panel>
        <p className="hint">임기 마지막 해라 내년 신입생은 뽑지 않습니다.</p>
      </>
    );
  }
  const targets = c.recruitTargets ?? [];
  const full = targets.length >= RECRUITING.maxTargets;
  const prospects = [...prospectsOf(c)].sort((a, b) => overall(b.player) - overall(a.player));
  // 보통 신입생의 종합: 소문이 없을 때(base)와, 올해 지금까지의 대회 성적이 반영됐을 때(next)
  const buzz = { base: buzzedOvr(team.prestige), next: buzzedOvr(team.prestige, buzzOf(c.yearTiers ?? [], team.tradition ?? 50)) };
  const leaving = team.players.filter((p) => p.year >= 3);
  const staying = team.players.filter((p) => p.year < 3);
  const originals = originalsEntering(c, team, c.year + 1); // 내년에 입학이 정해진 원작 선수
  const laterOriginals = upcomingOriginals(c, team).filter((x) => x.year > c.year + 1); // 그 뒤에 입학할 원작 선수
  const laterYears = [...new Set(laterOriginals.map((x) => x.year))];
  return (
    <>
      {/* 누구를 뽑을지 정하기 전에 봐야 하는 것: 내년에 어느 포지션이 비는지 */}
      <Panel title="내년 선수단 전망">
        <p className="muted">
          3학년 {leaving.length}명이 졸업하고 신입생 {Math.max(SCHOOL.classSize, originals.length)}명 안팎이 들어옵니다{targets.length > 0 && <> (영입에 성공한 유망주는 이와 별도)</>}.
          {originals.length > 0 && <> 원작 선수 <b>{originals.map((p) => p.name).join(', ')}</b>의 입학이 정해져 있습니다.</>}
          {laterYears.map((y) => <span key={y}> {y}년차에는 <b>{laterOriginals.filter((x) => x.year === y).map((x) => x.name).join(', ')}</b>도 입학합니다.</span>)} 남는 선수의 포지션별 인원:
        </p>
        <div className="row" style={{ gap: 16, flexWrap: 'wrap' }}>
          {[1, 2, 3, 4, 5].map((pos) => <span key={pos} className="row" style={{ gap: 6 }}><PosBadge pos={pos} /><b>{staying.filter((p) => p.pos === pos).length}명</b></span>)}
        </div>
      </Panel>
      <Panel title="신입생 스카우트" flush action={<span className={`pill ${full ? 'club' : ''}`}>영입 목표 {targets.length}/{RECRUITING.maxTargets}명</span>}>
        {/* 목표가 다 차면 나머지 버튼이 꺼진다: 왜 꺼졌는지와 바꾸는 법을 적는다 */}
        {full && <p className="hint pad" role="status">영입 목표 {RECRUITING.maxTargets}명을 모두 정했습니다. 다른 선수로 바꾸려면 먼저 목표 하나를 해제하세요.</p>}
        {phone ? (
          <ul className="roster">
            {prospects.map((x) => {
              const p = x.player;
              const on = targets.includes(p.id);
              const chance = Math.round(recruitChance(c, x) * 100);
              return (
                <li key={p.id} className="roster-row">
                  <PosBadge pos={p.pos} />
                  <span className="rr-who"><b>{p.name}</b><small><Stars value={potentialStars(p.potential)} /> 영입 {chance}%</small></span>
                  <Attr v={overall(p)} />
                  <button className={`btn small ${on ? 'primary' : ''}`} aria-pressed={on} disabled={!on && targets.length >= RECRUITING.maxTargets} onClick={() => act('recruitTarget', p.id)}>{on ? '해제' : '목표'}</button>
                </li>
              );
            })}
          </ul>
        ) : (
        <div className="table-wrap"><table className="data">
          <thead><tr>
            <th className="l">포지션</th><th className="l name">이름</th><th className="c">잠재력</th><th>종합</th><th>영입 가능성</th><th className="c">영입 목표</th>
          </tr></thead>
          <tbody>
            {prospects.map((x) => {
              const p = x.player;
              const on = targets.includes(p.id);
              const chance = Math.round(recruitChance(c, x) * 100);
              return (
                <tr key={p.id}>
                  <td className="l"><PosBadge pos={p.pos} /></td>
                  <td className="l name">{p.name}</td>
                  <td className="c"><Stars value={potentialStars(p.potential)} /></td>
                  <td><Attr v={overall(p)} /></td>
                  <td><span className={`pill ${chance >= 65 ? 'good' : chance >= 40 ? '' : 'bad'}`}>{chance}%</span></td>
                  <td className="c">
                    <button className={`btn small ${on ? 'primary' : ''}`} disabled={!on && targets.length >= RECRUITING.maxTargets} onClick={() => act('recruitTarget', p.id)}>
                      {on ? '목표 해제' : '목표로 정하기'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
        )}
      </Panel>
      {/* 성적의 소문: 약팀·중간팀도 성적을 내면 신입생이 강팀 수준에 가까워진다는 것을 숫자로 보여 준다 */}
      {buzz.base < RECRUIT_MODEL.strong && (
        <p className="hint buzz-note">
          <b>성적이 좋으면 신입생이 달라집니다.</b> 지금 학교 수준({team.prestige})의 보통 신입생은 종합 {Math.round(buzz.base)}이고, 강팀 신입생은 {RECRUIT_MODEL.strong}입니다.
          올해 대회 성적이 좋을수록 내년 신입생이 강팀 수준에 가까워집니다(8강 → 현 예선 최종 단계 → 전국 진출 순으로 크게), 에이스급 신입생이 올 확률과 학교 수준도 함께 오릅니다.
          {underdogOf(team.tradition ?? 50) > 0 && <> 이름 없는 학교의 돌풍은 더 큰 화제가 됩니다: 같은 성적에도 신입생이 더 크게 오르고, 전국 무대까지 오르면 강팀 신입생보다 높은 신입생도 들어옵니다.</>}
          {' '}{buzz.next > buzz.base + 0.5
            ? <>지금까지의 성적으로 내년 신입생은 <b>종합 {Math.round(buzz.next)}</b>쯤입니다.</>
            : <>올해는 아직 소문이 날 만한 성적이 없습니다.</>}
          {(c.buzz ?? 0) > 0 && <> 지난해 성적의 소문으로 올해 유망주 명단의 수준과 올 가능성도 올라 있습니다.</>}
        </p>
      )}
      <p className="hint m-only">
        영입 목표는 {RECRUITING.maxTargets}명까지이고 학년이 바뀔 때 결과가 나옵니다. 학교 수준과 교장의 신임이 높을수록 잘 옵니다. 영입한 유망주는 정원 밖으로 받습니다.
      </p>
      <p className="hint d-only">
        영입 목표는 {RECRUITING.maxTargets}명까지 정할 수 있고, 학년이 바뀔 때 결과가 나옵니다. 학교 수준({team.prestige})이 높을수록, 교장의 신임({c.trust ?? 50})이 클수록 잘 옵니다.
        영입한 유망주는 정원 밖으로 더 받으므로 다른 신입생 자리를 빼앗지 않습니다. 유망주는 모두 보통 신입생보다 낫고 잠재력도 높은 편이며, 수준이 높을수록 잘 오지 않습니다.
      </p>
    </>
  );
}

// 종합 능력치 변화를 계단 모양 선으로 그린다. 가로축은 기록을 시작한 뒤로 지난 날 수
function TrendChart({ points, yearLength, now }: { points: TrendPoint[]; yearLength: number; now: number }) {
  const at = (p: { year: number; day: number }) => (p.year - 1) * yearLength + p.day;
  const x0 = at(points[0]);
  const span = Math.max(1, now - x0);
  const values = points.map((p) => p.ovr);
  const lo = Math.min(...values) - 1;
  const hi = Math.max(...values) + 1;
  const W = 320, H = 96, L = 26, R = 30, T = 8, B = 18;
  const x = (d: number) => L + ((d - x0) / span) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  let path = `M${x(x0).toFixed(1)} ${y(points[0].ovr).toFixed(1)}`;
  for (const p of points.slice(1)) path += `H${x(at(p)).toFixed(1)}V${y(p.ovr).toFixed(1)}`;
  path += `H${x(now).toFixed(1)}`;
  const first = points[0];
  const last = points[points.length - 1];
  // 해가 바뀐 지점에 세로 눈금을 둔다
  const yearMarks: number[] = [];
  for (let yr = first.year + 1; (yr - 1) * yearLength < now; yr++) yearMarks.push(yr);
  return (
    <svg className="trend" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`종합 능력치 ${first.ovr}에서 ${last.ovr}까지의 변화`}>
      <line className="axis" x1={L} y1={H - B} x2={W - R} y2={H - B} />
      {yearMarks.map((yr) => (
        <g key={yr}>
          <line className="mark" x1={x((yr - 1) * yearLength)} y1={T} x2={x((yr - 1) * yearLength)} y2={H - B} />
          <text className="lbl" x={x((yr - 1) * yearLength)} y={H - 5} textAnchor="middle">{yr}년차</text>
        </g>
      ))}
      <path className="line" d={path} />
      <circle className="pt" cx={x(now)} cy={y(last.ovr)} r="3" />
      <text className="val" x={L - 5} y={y(first.ovr) + 4} textAnchor="end">{first.ovr}</text>
      <text className="val now" x={x(now) + 6} y={y(last.ovr) + 4}>{last.ovr}</text>
    </svg>
  );
}

function PlayerProfile({ c, player: p, index, act, portraits }: {
  c: Career;
  player: Player;
  index: number;
  act: Act;
  portraits: Record<string, string>;
}) {
  const phone = usePhone(); // 휴대폰: 사진 바꾸기·선수 비교·경기별 기록 표는 넓은 화면에서만
  const team = userTeam(c);
  const list = team.players;
  const prev = list[(index - 1 + list.length) % list.length];
  const next = list[(index + 1) % list.length];
  const s = c.stats[p.id];
  const ovr = overall(p);
  const [compareId, setCompareId] = useState('');
  const other = list.find((x) => x.id === compareId && x.id !== p.id);
  const trend = c.trend?.[p.id] ?? [];
  const games = [...(c.gameLog?.[p.id] ?? [])].reverse();
  const recent = games.slice(0, 8);
  const now = (c.year - 1) * c.calendar.length + c.dayIndex;
  // 상세로 들어오면 초점을 '선수단'(뒤로) 버튼에 두고, Esc로도 돌아간다. 앞뒤 선수로 넘길 때는 누른 버튼에 초점을 그대로 둔다
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!document.activeElement?.closest('.profile-nav')) back.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      act('player', null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [act]);
  return (
    <div className="page">
      <div className="row between profile-nav">
        <button ref={back} className="btn small ghost" onClick={() => act('player', null)}><Icon name="back" />선수단</button>
        <div className="row">
          <button className="btn small ghost" onClick={() => act('player', prev.id)}><Icon name="back" />{prev.name}</button>
          <button className="btn small ghost" onClick={() => act('player', next.id)}>{next.name}<Icon name="next" /></button>
        </div>
      </div>

      <div className="profile-head">
        <div className="profile-photo">
          <Portrait name={p.name} src={portraits[p.name] ?? licensedPortrait(p)} size={176} />
          {!phone && (
            <PortraitEditor
              hasCustom={Boolean(portraits[p.name])}
              onSet={(url) => act('setPortrait', p.name, url)}
              onClear={() => act('clearPortrait', p.name)}
            />
          )}
        </div>
        <div className="who">
          <span className="row"><Crest name={team.name} size={20} /><span className="muted">{team.name}</span></span>
          <h1>{p.name}</h1>
          <div className="row">
            <PosBadge pos={p.pos} /><span>{POS_NAME[p.pos]}</span><span className="muted">·</span><span>{p.year}학년</span>
            {status(p, index)}
            {p.fixed && <span className="pill">원작 선수</span>}
            {c.captain === p.id && <span className="pill club">주장</span>}
          </div>
          <div className="row" title={TRAITS[traitOf(p)].info}>
            <span className="pill club">{TRAITS[traitOf(p)].label}</span><span className="muted">{TRAITS[traitOf(p)].info}</span>
          </div>
          {playerAwards(c, p.id).length > 0 && (
            <div className="row" title={playerAwards(c, p.id).map((a) => `${awardText(a)} · ${a.value}`).join('\n')}>
              {playerAwards(c, p.id).map((a, i) => <span key={i} className={`pill ${majorAward(a.kind) ? 'club' : ''}`} title={a.value}>{a.year}년차 {a.comp} {AWARD_LABEL[a.kind]}</span>)}
            </div>
          )}
          {p.fixed && FAST_GROWTH[p.name] && (
            <div className="row" title="원작에서 농구를 막 시작해 유난히 빨리 큰 선수입니다. 실력이 낮을수록 훈련과 경기로 빨리 자라고, 실력이 오를수록 보통 속도에 가까워집니다.">
              <span className="pill warn">폭풍 성장</span>
              <span className="muted">
                {growthBoost(p.name, () => ovr) > 1.05
                  ? `지금은 보통보다 ${growthBoost(p.name, () => ovr).toFixed(1)}배 빨리 자랍니다. 실력이 오를수록 줄어듭니다.`
                  : '기본기를 다 익혀 이제는 보통 속도로 자랍니다.'}
              </span>
            </div>
          )}
        </div>
        <div className="ratings-sum">
          <div>종합<Attr v={ovr} big /></div>
          <div>현재 능력<Stars value={abilityStars(ovr)} /></div>
          <div>성장 잠재력<Stars value={potentialStars(p.potential)} /></div>
          <div>컨디션 {Math.round(p.condition)}<CondBar value={p.condition} /></div>
          <div title="60이 보통입니다. 사기가 높으면 경기력과 훈련 효율이 오릅니다.">사기 {Math.round(moraleOf(p))}<b className={moraleOf(p) >= 68 ? 'good' : moraleOf(p) < 52 ? 'bad' : ''}>{moraleLabel(moraleOf(p))}</b></div>
        </div>
      </div>

      <div className="split">
        <div className="stack">
          <Panel
            title="능력치"
            action={!phone && (
              <label className="compare-pick">비교
                <select value={other ? compareId : ''} onChange={(e) => setCompareId(e.target.value)}>
                  <option value="">선택 안 함</option>
                  {list.filter((x) => x.id !== p.id).map((x) => <option key={x.id} value={x.id}>{x.name} ({POS_NAME[x.pos]})</option>)}
                </select>
              </label>
            )}
          >
            <div className="attr-cols">
              {ATTR_GROUPS.map((g) => (
                <div key={g.title} className="attr-col">
                  <h3>{g.title}</h3>
                  {g.keys.map((k) => {
                    const diff = other ? p.ratings[k] - other.ratings[k] : 0;
                    return (
                      <div key={k} className="attr-row">
                        <span>{RATING_SHORT[k]}</span>
                        <span className="attr-vs">
                          <Attr v={p.ratings[k]} />
                          {other && <small className={diff > 0 ? 'good' : diff < 0 ? 'bad' : 'faint'} title={`${other.name} ${other.ratings[k]}`}>{diff > 0 ? `+${diff}` : diff === 0 ? '=' : diff}</small>}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <p className="hint">
              {other
                ? `옆의 숫자는 ${other.name}(종합 ${overall(other)})보다 얼마나 높고 낮은지입니다.`
                : '색이 푸를수록 뛰어납니다. 능력치는 훈련과 경기 경험으로 오르고, 높을수록 올리기 어렵습니다.'}
            </p>
          </Panel>
          {!phone && <Panel title="최근 경기" flush action={games.length > 0 && <span className="hint">{games.length}경기 중 최근 {recent.length}경기</span>}>
            {recent.length ? (
              <div className="table-wrap"><table className="data">
                <thead><tr>
                  <th className="l">날짜</th><th className="l">상대</th><th className="c">결과</th><th>평점</th><th>출전</th><th>득점</th><th>리바운드</th><th>어시스트</th><th>야투</th><th>3점</th>
                </tr></thead>
                <tbody>
                  {recent.map((g) => (
                    <tr key={`${g.year}-${g.day}`}>
                      <td className="l muted">{g.year}년차 {g.day}일</td>
                      <td className="l">{g.opponent}{!g.official && <span className="faint"> · 연습</span>}</td>
                      <td className="c"><span className={g.won ? 'good' : 'bad'}>{g.won ? '승' : '패'}</span> <span className="muted">{g.score}</span></td>
                      <td>{g.rating == null ? <span className="faint">-</span> : <Rating v={g.rating} />}</td>
                      <td>{Math.round(g.sec / 60)}분</td>
                      <td><b>{g.pts}</b></td>
                      <td>{g.reb}</td>
                      <td>{g.ast}</td>
                      <td>{g.fgm}/{g.fga}</td>
                      <td>{g.tpm}/{g.tpa}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            ) : <p className="muted pad">아직 출전한 경기가 없습니다. 경기를 치르면 여기에 경기별 기록이 쌓입니다.</p>}
          </Panel>}
        </div>
        <div className="stack">
          <MeetPanel c={c} p={p} act={act} />
          <CaptainPanel c={c} p={p} act={act} />
          <Panel title="개인 훈련">
            <Select options={FOCUS_PROGRAMS} value={p.focus} onChange={(v) => act('playerFocus', p.id, v)}>
              <option value="">지정 안 함</option>
            </Select>
            <p className="hint">팀 훈련 때마다 이 메뉴의 능력치가 추가로 오릅니다.{p.focus ? ` 대상: ${PROGRAMS[p.focus].keys.map((k) => RATING_SHORT[k]).join(', ')}` : ''}</p>
          </Panel>
          <Panel title="성장 추이" action={trend.length > 0 && <span className="hint">종합 {trend[0].ovr} → {ovr} ({ovr - trend[0].ovr >= 0 ? '+' : ''}{ovr - trend[0].ovr})</span>}>
            {trend.length > 1 ? (
              <TrendChart points={trend} yearLength={c.calendar.length} now={Math.max(now, 1)} />
            ) : <p className="muted">{trend.length ? `기록을 시작한 뒤로 종합 ${trend[0].ovr}에서 변화가 없습니다.` : '날이 지나면 종합 능력치의 변화가 여기에 그려집니다.'}</p>}
          </Panel>
          <Panel title={`${c.year}년차 공식전 기록`}>
            {s?.gp ? (
              <div className="kv">
                <div><small>경기</small><b>{s.gp}</b></div>
                <div><small>득점</small><b>{(s.pts / s.gp).toFixed(1)}</b></div>
                <div><small>리바운드</small><b>{(s.reb / s.gp).toFixed(1)}</b></div>
                <div><small>어시스트</small><b>{(s.ast / s.gp).toFixed(1)}</b></div>
                <div><small>야투</small><b>{pct(s.fgm, s.fga)}</b></div>
                <div><small>3점</small><b>{pct(s.tpm, s.tpa)}</b></div>
              </div>
            ) : <p className="muted">올해 공식전 출전 기록이 없습니다.</p>}
          </Panel>
        </div>
      </div>
    </div>
  );
}

// 주장: 이 선수가 주장이면 하는 일을, 아니면 주장으로 세우는 버튼을 보여 준다 (people.ts CAPTAIN)
function CaptainPanel({ c, p, act }: { c: Career; p: Player; act: Act }) {
  const cap = captainOf(c);
  const mine = cap?.id === p.id;
  const block = mine ? null : captainBlock(c, p);
  return (
    <Panel title="주장" action={mine ? <span className="pill club">이 선수가 주장</span> : undefined}>
      {!mine && (
        <div className="row" style={{ gap: 8 }}>
          <button className="btn small" disabled={Boolean(block)} onClick={() => act('captain', p.id)}
            title={cap ? `${cap.name}의 사기가 ${CAPTAIN.change} 떨어지고 ${p.name}의 사기가 ${CAPTAIN.change} 오릅니다` : undefined}>주장으로 세우기</button>
          <span className="muted">지금 주장: {cap ? cap.name : '없음'}</span>
        </div>
      )}
      <p className="hint" style={{ margin: mine ? 0 : '8px 0 0' }}>
        {block ? `${block} ` : ''}주장이 선발로 뛰면 진 경기 뒤 팀 사기가 덜 떨어지고, 주장의 기분은 날마다 부원들에게 번집니다 (사기가 높은 주장은 팀을 끌어올리고, 낮은 주장은 끌어내립니다).
        주장을 바꾸면 물러나는 주장의 사기가 {CAPTAIN.change} 떨어지고, 한 번 바꾸면 {CAPTAIN.gap}일 동안 다시 바꿀 수 없습니다.
      </p>
    </Panel>
  );
}

// 면담: 선수 한 명을 불러 칭찬·기대·꾸중 중 하나를 건넨다 (people.ts MEET)
function MeetPanel({ c, p, act }: { c: Career; p: Player; act: Act }) {
  const block = meetBlock(c, p);
  const last = (c.meetings ?? []).find((m) => m.id === p.id);
  const fresh = last && last.year === c.year && last.day === c.dayIndex;
  return (
    <Panel title="면담" action={<span className="hint">이번 주 남은 면담 {Math.max(0, meetingsLeft(c))}/{MEET.perWeek}</span>}>
      {fresh ? null : (
        <div className="talk-opts">
          {(Object.keys(MEETINGS) as MeetKey[]).map((k) => (
            <button key={k} className="btn small" disabled={Boolean(block)} title={MEETINGS[k].hint} onClick={() => act('meet', p.id, k)}>{MEETINGS[k].label}</button>
          ))}
        </div>
      )}
      {last && <p className={fresh ? '' : 'muted'} style={{ margin: '8px 0 0' }}>{fresh ? '' : `지난 면담(${last.year}년차 ${last.day + 1}일째, ${MEETINGS[last.kind].label}): `}{last.text}</p>}
      {!fresh && (p.spark ?? 0) > 0 && <p className="good" style={{ margin: '6px 0 0' }}>의욕이 붙었습니다 · 남은 훈련 {p.spark}번 동안 성장 +{Math.round(MEET.spark * 100)}%</p>}
      <p className="hint">
        {block && !fresh ? `${block} ` : ''}한 주에 {MEET.perWeek}번, 같은 선수는 {MEET.gap}일에 한 번 할 수 있습니다. 성격과 사기에 따라 반응이 다릅니다:
        사기가 낮은 선수는 칭찬, 노력파·승부사·리더·천재형은 기대, 게으른 선수는 따끔한 말이 잘 듣습니다. 기분파를 꾸짖으면 크게 상합니다.
      </p>
    </Panel>
  );
}

// 능력치 표의 묶음: 묶음마다 평균을 먼저 보여 주고 세부 능력치를 잇는다
const GROUPS: { title: string; keys: RatingKey[] }[] = [
  { title: '골밑', keys: ['ins', 'dnk', 'reb'] },
  { title: '외곽', keys: ['mid', 'tp', 'ft'] },
  { title: '플레이메이킹', keys: ['drb', 'pss', 'oiq'] },
  { title: '수비', keys: ['mdf', 'tdf', 'diq'] },
  { title: '신체', keys: ['hgt', 'str', 'spd', 'jmp', 'end'] },
];
// 좁은 칸에 들어가는 짧은 머리글 (없으면 RATING_SHORT)
const COL_LABEL: Partial<Record<RatingKey, string>> = { oiq: 'IQ', diq: 'IQ', mdf: '대인', tdf: '팀' };
const rating = (p: Player, k: RatingKey) => p.ratings[k] ?? p.ratings.diq; // 대인·팀 수비가 없는 예전 데이터는 수비IQ로 읽는다
const groupAvg = (p: Player, g: number) => GROUPS[g].keys.reduce((s, k) => s + rating(p, k), 0) / GROUPS[g].keys.length;
const avgOf = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

// 색으로 수준을 보여 주는 숫자 칸 (종합처럼 상자를 두르지 않는다)
const Num = ({ v, bold = false }: { v: number; bold?: boolean }) => <span className={`gv ${attrClass(v)} ${bold ? 'b' : ''}`}>{Math.round(v)}</span>;

function sortValue(c: Career, p: Player, key: SortKey, index: number): number | string {
  if (key.startsWith('g:')) return groupAvg(p, Number(key.slice(2)));
  const s = c.stats[p.id];
  const per = (x: number | undefined) => (s?.gp ? (x ?? 0) / s.gp : -1);
  switch (key) {
    case 'lineup': return -index;
    case 'pos': return p.pos;
    case 'name': return p.name;
    case 'year': return p.year;
    case 'ovr': return overall(p);
    case 'pot': return p.potential;
    case 'cond': return p.condition;
    case 'morale': return moraleOf(p);
    case 'gp': return s?.gp ?? -1;
    case 'min': return per(s?.sec);
    case 'pts': return per(s?.pts);
    case 'reb': return per(s?.reb);
    case 'ast': return per(s?.ast);
    case 'stl': return per(s?.stl);
    case 'blk': return per(s?.blk);
    case 'fg': return s?.fga ? s.fgm / s.fga : -1;
    case 'tp': return s?.tpa ? s.tpm / s.tpa : -1;
    default: return rating(p, key as RatingKey);
  }
}

function status(p: Player, index: number) {
  if (p.injuredDays) return <span className="pill bad">부상 {p.injuredDays}일</span>;
  if (index < 5) return <span className="pill club">주전</span>;
  return <span className="pill">벤치</span>;
}

// 휴대폰의 선수 목록: 26칸짜리 표 대신 한 줄에 이름·컨디션·종합만. 자세한 능력치는 선수를 누르면 나온다
function RosterList({ players, portraits, act }: { players: Player[]; portraits: Record<string, string>; act: Act }) {
  const row = (p: Player) => (
    <li key={p.id}>
      <button className={`roster-row ${p.injuredDays ? 'dim' : ''}`} data-player={p.id} onClick={() => act('player', p.id)}>
        <Portrait name={p.name} src={portraits[p.name] ?? licensedPortrait(p)} size={36} round />
        <span className="rr-who">
          <b>{p.name}</b>
          <small><PosBadge pos={p.pos} /> {p.year}학년{p.injuredDays ? <span className="bad"> · 부상 {p.injuredDays}일</span> : null}</small>
        </span>
        <span className="rr-cond"><small>컨디션 {Math.round(p.condition)}</small><CondBar value={p.condition} /></span>
        <Attr v={overall(p)} />
      </button>
    </li>
  );
  return (
    <>
      <Panel title="주전 5명" flush action={<span className="hint">선발은 전술 탭에서</span>}><ul className="roster">{players.slice(0, 5).map(row)}</ul></Panel>
      <Panel title={`벤치 ${players.length - 5}명`} flush><ul className="roster">{players.slice(5).map(row)}</ul></Panel>
    </>
  );
}

const PHONE_VIEWS = { attrs: '선수', recruit: '신입생 스카우트' };

export default function SquadView({ S, act }: ViewProps) {
  const phone = usePhone();
  const [view, setView] = useState<View>(S.squadTab === 'recruit' ? 'recruit' : 'attrs');
  // 정렬: 머리글을 처음 누르면 그 칸의 기본 방향(숫자는 높은 순, 이름·포지션은 앞 순서), 다시 누르면 반대, 한 번 더 누르면 선발 순서로
  const [order, setOrder] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'lineup', dir: 'desc' });
  const sort = order.key;
  const c = S.career;
  const team = userTeam(c);
  const selectedIndex = team.players.findIndex((x) => x.id === S.playerId);
  // 선수 상세에서 돌아오면 초점을 그 선수의 줄로 돌려준다 (키보드로 여러 선수를 차례로 볼 때 맨 위에서 다시 시작하지 않게)
  const lastPlayer = useRef<string | null>(null);
  useEffect(() => {
    if (S.playerId) { lastPlayer.current = S.playerId; return; }
    const id = lastPlayer.current;
    lastPlayer.current = null;
    if (id) document.querySelector<HTMLElement>(`[data-player="${id}"]`)?.focus({ preventScroll: true });
  }, [S.playerId]);
  if (selectedIndex >= 0) return <PlayerProfile c={c} player={team.players[selectedIndex]} index={selectedIndex} act={act} portraits={S.portraits} />;
  if (phone) {
    return (
      <div className="page">
        <PageTitle title="선수단" sub={`${team.players.length}명 · 팀 전력 ${teamOverall(team)} · 선수를 누르면 상세`}>
          <Seg options={PHONE_VIEWS} value={view === 'recruit' ? 'recruit' : 'attrs'} onChange={(v) => setView(v as View)} />
        </PageTitle>
        {view === 'recruit' ? <RecruitPanel c={c} act={act} /> : <RosterList players={team.players} portraits={S.portraits} act={act} />}
      </div>
    );
  }

  const rows = team.players.map((p, i) => ({ p, i }));
  if (sort !== 'lineup') {
    const sign = order.dir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      const x = sortValue(c, a.p, sort, a.i);
      const y = sortValue(c, b.p, sort, b.i);
      if (typeof x === 'string') return sign * x.localeCompare(String(y), 'ko') || a.i - b.i;
      // 기록이 없는 선수(-1)는 어느 방향이든 맨 아래에 둔다
      if ((x < 0) !== ((y as number) < 0)) return x < 0 ? 1 : -1;
      return sign * (x - (y as number)) || a.i - b.i;
    });
  }
  const firstDir = (key: SortKey) => (key === 'name' || key === 'pos' ? 'asc' : 'desc');
  const sortBy = (key: SortKey) => setOrder(
    order.key !== key ? { key, dir: firstDir(key) }
      : order.dir === firstDir(key) ? { key, dir: order.dir === 'asc' ? 'desc' : 'asc' }
        : { key: 'lineup', dir: 'desc' },
  );
  const th = (key: SortKey, label: string, cls = '', title?: string) => (
    <SortTh key={key} label={label} title={title} className={cls} dir={sort === key ? order.dir : null} onSort={() => sortBy(key)} />
  );
  const everyone = team.players;
  const fit = everyone.filter((p) => !p.injuredDays);
  // 올해 공식전 기록 (경기당)
  const stat = (p: Player) => c.stats[p.id];
  const per = (p: Player, f: (s: NonNullable<ReturnType<typeof stat>>) => number) => { const s = stat(p); return s?.gp ? (f(s) / s.gp).toFixed(1) : null; };
  const dash = <span className="faint">-</span>;
  const teamGames = Math.max(0, ...everyone.map((p) => stat(p)?.gp ?? 0));
  const teamPer = (f: (s: NonNullable<ReturnType<typeof stat>>) => number) => (teamGames ? (everyone.reduce((sum, p) => sum + (stat(p) ? f(stat(p)!) : 0), 0) / teamGames).toFixed(1) : '-');
  const teamPct = (m: 'fgm' | 'tpm', a: 'fga' | 'tpa') => pct(everyone.reduce((x, p) => x + (stat(p)?.[m] ?? 0), 0), everyone.reduce((x, p) => x + (stat(p)?.[a] ?? 0), 0));

  // 선수 이름 칸 (왼쪽에 붙어 있는 칸)
  const nameCell = (p: Player) => (
    <td className="stick">
      <span className="name-cell">
        <Portrait name={p.name} src={S.portraits[p.name] ?? licensedPortrait(p)} size={26} round />
        <span className="gt-name">
          {/* 줄을 눌러도 열리지만, Tab으로 닿는 곳은 이 이름 버튼이다 (눌림은 줄이 받는다) */}
          <button type="button" className="name-link" data-player={p.id} aria-label={`${p.name} 상세 보기`}><b>{p.name}{p.fixed && <i className="faint" title="원작에 나오는 선수"> ★</i>}</b></button>
          {S.career.captain === p.id && <span className="pill club" title="주장">주장</span>}
          {p.injuredDays ? <small className="bad">부상 {p.injuredDays}일</small> : null}
        </span>
      </span>
    </td>
  );
  const basicHead = (
    <>
      {th('name', '선수', 'stick')}
      {th('pos', '포지션')}
      {th('year', '학년')}
      {th('ovr', '종합')}
    </>
  );
  const basicCells = (p: Player) => (
    <>
      {nameCell(p)}
      <td><PosBadge pos={p.pos} /></td>
      <td className="muted">{p.year}</td>
      <td><Attr v={overall(p)} /></td>
    </>
  );
  const rowClass = (p: Player, i: number) => `click ${sort === 'lineup' && i === 5 ? 'sep' : ''} ${p.injuredDays ? 'dim' : ''}`;
  const tableStyle = { '--rows': rows.length } as CSSProperties;

  return (
    <Sheet
      icon="squad"
      title="선수단"
      sub={`${everyone.length}명 · 팀 전력 ${teamOverall(team)} · 머리글을 누르면 정렬(다시 누르면 반대로), 선수를 누르면 상세`}
      actions={<Seg options={VIEWS} value={view} onChange={(v) => setView(v as View)} />}
    >
      {view === 'recruit' ? <div className="sheet-pad"><RecruitPanel c={c} act={act} /></div> : view === 'attrs' ? (
        <table className="gt" style={tableStyle}>
          <thead>
            <tr className="ghead">
              <th className="stick" colSpan={1}>기본 정보</th><th colSpan={3} />
              {GROUPS.map((g) => <th key={g.title} className="gb" colSpan={g.keys.length + 1}>{g.title}</th>)}
            </tr>
            <tr className="gcols">
              {basicHead}
              {GROUPS.map((g, gi) => (
                <Fragment key={g.title}>
                  {th(`g:${gi}`, '평균', 'gb avg', `${g.title} 평균`)}
                  {g.keys.map((k) => th(k, COL_LABEL[k] ?? RATING_SHORT[k], '', RATING_SHORT[k]))}
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, i }) => (
              <tr key={p.id} className={rowClass(p, i)} onClick={() => act('player', p.id)}>
                {basicCells(p)}
                {GROUPS.map((g, gi) => (
                  <Fragment key={g.title}>
                    <td className="gb avg"><Num v={groupAvg(p, gi)} bold /></td>
                    {g.keys.map((k) => <td key={k}><Num v={rating(p, k)} /></td>)}
                  </Fragment>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="stick">팀 평균</td><td /><td className="muted">{avgOf(everyone.map((p) => p.year)).toFixed(1)}</td><td><Attr v={avgOf(everyone.map((p) => overall(p)))} /></td>
              {GROUPS.map((g, gi) => (
                <Fragment key={g.title}>
                  <td className="gb avg"><Num v={avgOf(everyone.map((p) => groupAvg(p, gi)))} bold /></td>
                  {g.keys.map((k) => <td key={k}><Num v={avgOf(everyone.map((p) => rating(p, k)))} /></td>)}
                </Fragment>
              ))}
            </tr>
          </tfoot>
        </table>
      ) : view === 'status' ? (
        <table className="gt" style={tableStyle}>
          <thead>
            <tr className="gcols solo">
              {basicHead}
              <th className="gb">현재 능력</th>
              {th('pot', '잠재력')}
              {th('cond', '컨디션', 'gb')}
              {th('morale', '사기')}
              <th className="gb l">성격</th>
              <th>상태</th>
              <th className="gb l">개인 훈련</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, i }) => {
              const morale = moraleOf(p);
              return (
                <tr key={p.id} className={rowClass(p, i)} onClick={() => act('player', p.id)}>
                  {basicCells(p)}
                  <td className="gb"><Stars value={abilityStars(overall(p))} /></td>
                  <td><Stars value={potentialStars(p.potential)} /></td>
                  <td className="gb"><span className="gt-cond"><b>{Math.round(p.condition)}</b><CondBar value={p.condition} /></span></td>
                  <td><span className={morale >= 68 ? 'good' : morale < 52 ? 'bad' : 'muted'}>{moraleLabel(morale)}</span></td>
                  <td className="gb l" title={TRAITS[traitOf(p)].info}>{TRAITS[traitOf(p)].label}</td>
                  <td>{status(p, i)}</td>
                  <td className="gb l">{p.focus ? PROGRAMS[p.focus].label : <span className="faint">지정 안 함</span>}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="stick">팀 평균</td><td /><td className="muted">{avgOf(everyone.map((p) => p.year)).toFixed(1)}</td><td><Attr v={avgOf(everyone.map((p) => overall(p)))} /></td>
              <td className="gb" /><td />
              <td className="gb"><span className="gt-cond"><b>{Math.round(avgOf(fit.map((p) => p.condition)))}</b><CondBar value={avgOf(fit.map((p) => p.condition))} /></span></td>
              <td className="muted">{moraleLabel(avgOf(everyone.map((p) => moraleOf(p))))}</td>
              <td className="gb" /><td className="muted">부상 {everyone.length - fit.length}명</td><td className="gb" />
            </tr>
          </tfoot>
        </table>
      ) : (
        <table className="gt" style={tableStyle}>
          <thead>
            <tr className="gcols solo">
              {basicHead}
              {th('gp', '경기', 'gb')}
              {th('min', '분')}
              {th('pts', '득점', 'gb')}
              {th('reb', '리바운드')}
              {th('ast', '어시스트')}
              {th('stl', '스틸')}
              {th('blk', '블록')}
              {th('fg', '야투', 'gb')}
              {th('tp', '3점')}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, i }) => {
              const s = stat(p);
              return (
                <tr key={p.id} className={rowClass(p, i)} onClick={() => act('player', p.id)}>
                  {basicCells(p)}
                  <td className="gb">{s?.gp ?? dash}</td>
                  <td>{per(p, (x) => x.sec / 60) ?? dash}</td>
                  <td className="gb"><b>{per(p, (x) => x.pts) ?? dash}</b></td>
                  <td>{per(p, (x) => x.reb) ?? dash}</td>
                  <td>{per(p, (x) => x.ast) ?? dash}</td>
                  <td>{per(p, (x) => x.stl) ?? dash}</td>
                  <td>{per(p, (x) => x.blk) ?? dash}</td>
                  <td className="gb">{s?.gp ? pct(s.fgm, s.fga) : dash}</td>
                  <td>{s?.gp ? pct(s.tpm, s.tpa) : dash}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="stick">팀 합계 · 경기당</td><td /><td /><td />
              <td className="gb">{teamGames || '-'}</td><td />
              <td className="gb">{teamPer((x) => x.pts)}</td><td>{teamPer((x) => x.reb)}</td><td>{teamPer((x) => x.ast)}</td><td>{teamPer((x) => x.stl)}</td><td>{teamPer((x) => x.blk)}</td>
              <td className="gb">{teamPct('fgm', 'fga')}</td><td>{teamPct('tpm', 'tpa')}</td>
            </tr>
          </tfoot>
        </table>
      )}
    </Sheet>
  );
}
