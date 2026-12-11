import { useState } from 'react';
import { isRetired, prepProgress, today } from '@/game/career/season';
import { PROGRAMS, INTENSITY, RATING_LABEL, drillBonus, trainingOutlook } from '@/game/team/school';
import { coachPoolOf, staffOf } from '@/game/career/season';
import { COACH_ROLES, STAFF, coachEffect, hireBlock, needFor, slotsFor, staffEffects } from '@/game/coach/staff';
import type { Career, Coach } from '@/game/types';
import type { Act } from '@/components/shared/ui';
import { PREPARATION } from '@/game/career/season';
import type { IntensityKey, PrepInfo, ProgramKey } from '@/game/types';
import { CondBar, Icon, PageTitle, Panel, PosBadge, Seg, Select, mean, usePhone, userTeam } from '@/components/shared/ui';
import type { ViewProps } from '@/components/shared/ui';
import { REST_ADVICE } from '@/state/useGame';

const PROGRAM_KEYS = (Object.keys(PROGRAMS) as ProgramKey[]).filter((k) => k !== 'scout'); // 상대 분석은 따로 보여 준다
const INTENSITY_KEYS = Object.keys(INTENSITY) as IntensityKey[];
const FOCUS_PROGRAMS = Object.fromEntries(Object.entries(PROGRAMS).filter(([k]) => k !== 'rest' && k !== 'scout').map(([k, v]) => [k, v.label]));

const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

// 코치진: 지금 있는 코치와 올해의 영입 후보. 자리 수와 영입 가능 여부는 학교 수준이 정한다
function StaffPanel({ career, act, compact = false }: { career: Career; act: Act; compact?: boolean }) {
  const staff = staffOf(career);
  const pool = coachPoolOf(career);
  const prestige = career.teams[career.userTeamId].prestige;
  const slots = slotsFor(prestige);
  const row = (c: Coach, action: React.ReactNode, note?: string) => (
    <li key={c.id} className="coach-row">
      <div>
        <b>{COACH_ROLES[c.role].label}</b> <span className="coach-stars" aria-label={`별 ${c.stars}개`}>{stars(c.stars)}</span>
        <div className="muted">{c.name} · {coachEffect(c)}{note ? ` · ${note}` : ''}</div>
      </div>
      {action}
    </li>
  );
  return (
    <Panel title="코치진" action={<span className="pill club">{staff.length} / {slots}자리</span>}>
      <ul className="coach-list">
        {staff.length
          ? staff.map((c) => row(c, <button className="btn ghost small" onClick={() => act('releaseCoach', c.id)} title="내보낸 코치는 돌아오지 않습니다">내보내기</button>))
          : <li className="muted">코치가 없습니다. 아래 후보 중에서 영입하세요.</li>}
      </ul>
      <div className="sub-hint" style={{ paddingInline: 0 }}>올해의 영입 후보</div>
      <ul className="coach-list">
        {pool.length ? pool.map((c) => {
          const block = hireBlock(career, staff, c);
          return row(c, <button className="btn small primary" disabled={!!block} onClick={() => act('hireCoach', c.id)} title={block ?? '영입하면 바로 효과가 적용됩니다'}>영입</button>, block ?? undefined);
        }) : <li className="muted">남은 후보가 없습니다. 새 후보는 다음 해에 나옵니다.</li>}
      </ul>
      {compact ? <p className="hint">같은 분야에 여럿이면 가장 뛰어난 코치만 효과가 있고, 후보는 해마다 바뀝니다.</p> : (
      <p className="hint">
        훈련 코치는 맡은 메뉴의 성장을 별 하나당 {Math.round(100 * STAFF.gainPerStar)}% 올립니다(개인 훈련에도 적용). 능력치가 낮은 선수일수록 코치의 효과가 커집니다(60 아래부터, 35 이하에서 2.5배). 같은 분야에 여럿이면 가장 뛰어난 코치만 효과가 있습니다.
        자리는 기본 2개, 학교 수준 {STAFF.slots[0][0]}부터 3개이고, 별이 많은 코치일수록 학교 수준이 높아야 옵니다(★3은 {needFor(3)}, ★5는 {needFor(5)}). 후보는 해마다 바뀝니다.
      </p>
      )}
    </Panel>
  );
}

// 다음 공식전 상대 분석: 경기 3일 전부터 하루씩, 최대 3일
function ScoutPanel({ prep, selected, compact, onPick }: { prep: PrepInfo; selected: boolean; compact: boolean; onPick: () => void }) {
  const max = PREPARATION.maxDays;
  const reach = prep.reachDays ?? max; // 이번 경기 전까지 실제로 채울 수 있는 일수
  const reason = prep.daysUntil === 0 ? '오늘이 경기일입니다.'
    : prep.days >= max ? '준비를 모두 마쳤습니다.'
      : prep.daysUntil > PREPARATION.window ? `경기 ${PREPARATION.window}일 전부터 분석할 수 있습니다 (지금 ${prep.daysUntil}일 전).`
        : '';
  return (
    <Panel title="다음 공식전 준비" action={<span className="pill club">{prep.daysUntil === 0 ? '오늘 경기' : `${prep.daysUntil}일 후`}</span>}>
      {!compact && (
      <div className="kv">
        <div><small>상대</small><b style={{ fontSize: 15 }}>{prep.opponent}</b><span className="muted">{prep.label}</span></div>
        <div><small>상대 분석</small><b>{prep.days}일 완료</b><span className="muted">{reach > prep.days && prep.daysUntil > 0 ? `${reach - prep.days}일 더 가능 · ` : ''}하루에 능력치 +{PREPARATION.perDay}</span></div>
        <div><small>그 경기 보너스</small><b className={prep.bonus ? 'good' : ''}>+{prep.bonus.toFixed(1)}</b><span className="muted">이번 경기 최대 +{(PREPARATION.perDay * reach).toFixed(1)}</span></div>
      </div>
      )}
      {!compact && prep.days > 0 && (
        <div className="advice">
          <Icon name="bulb" />
          <span>분석 보고서는 받은 소식에 있습니다. {prep.days < reach && prep.daysUntil > 0 ? '하루 더 분석하면 더 자세한 내용이 나옵니다.' : '보고서를 보고 전술과 선발을 정하세요.'}</span>
        </div>
      )}
      <button className={`opt ${selected ? 'on' : ''}`} disabled={!prep.canScout} onClick={onPick} style={{ opacity: prep.canScout ? 1 : 0.55 }}>
        <b>{prep.opponent} 분석·대비</b>
        {compact ? (
          <span>{prep.canScout ? `오늘 훈련 대신 분석 · ${prepProgress(prep)} · 그 경기 능력치 +${prep.bonus.toFixed(1)}` : reason}</span>
        ) : (
        <span>
          {prep.canScout ? '영상 분석과 맞춤 연습. 1일째는 주요 선수와 전술, 2일째는 강점·약점과 대응 실마리, 3일째는 선수별 성향과 벤치를 알아냅니다. 분석한 만큼 그 경기에서 능력치가 오르고, 상대의 허술한 쪽을 노리는 공격과 집중 마크도 더 잘 통합니다. 그날은 성장 훈련을 하지 않고, 컨디션은 조금만 씁니다.' : reason}
          {prep.canScout && reach < max && ` 이번 경기는 남은 훈련일이 모자라 ${reach}일까지만 분석할 수 있습니다.`}
        </span>
        )}
      </button>
    </Panel>
  );
}

export default function TrainingView({ S, act }: ViewProps) {
  // 휴대폰: 매일 고르는 팀 훈련과 1년에 한두 번 손대는 코치진을 나눈다. 선수별 개인 훈련은 선수 상세 화면에서 정한다
  const phone = usePhone();
  const [pane, setPane] = useState<'plan' | 'staff'>('plan');
  const c = S.career;
  const d = today(c);
  const team = userTeam(c);
  const cond = Math.round(mean(team.players.filter((p) => !p.injuredDays).map((p) => p.condition)));
  const I = INTENSITY[S.intensity];
  const matchDay = Boolean(d?.userMatch);

  // 개인 훈련을 한꺼번에 정할 선수들 (체크한 선수 id). 팀을 떠난 선수는 세지 않도록 지금 명단과 맞춰 본다
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const picked = team.players.filter((p) => checked.has(p.id));
  const allPicked = picked.length === team.players.length && picked.length > 0;
  const toggle = (id: string) => setChecked((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  // 고른 선수들의 개인 훈련이 모두 같으면 그 값을, 섞여 있으면 고르기 전 상태를 보여 준다
  const shared = picked.length && picked.every((p) => p.focus === picked[0].focus) ? picked[0].focus ?? '' : 'mixed';

  const coach = staffEffects(staffOf(S.career));
  // 오늘 이 메뉴로 훈련했을 때의 소모와, 밤사이 회복까지 더한 내일 아침 컨디션
  const outlook = trainingOutlook(team, S.program, S.intensity, { camp: d?.camp, coach, skip: c.retired ? isRetired : undefined });
  const change = Math.round(outlook.change);
  const until = d?.daysToNextMatch == null ? '졸업식' : '다음 경기';

  if (phone && pane === 'staff') {
    return (
      <div className="page">
        <PageTitle title="훈련" sub="코치는 맡은 훈련의 성장을 높여 줍니다.">
          <Seg options={{ plan: '팀 훈련', staff: '코치진' }} value={pane} onChange={(v) => setPane(v as 'plan' | 'staff')} />
        </PageTitle>
        <StaffPanel career={S.career} act={act} compact />
      </div>
    );
  }

  return (
    <div className="page">
      <PageTitle title="훈련" sub={phone ? '고른 메뉴는 "계속"을 누를 때마다 적용됩니다.' : '정해 둔 메뉴는 상단의 계속 버튼을 누를 때마다 적용됩니다.'}>
        {phone && <Seg options={{ plan: '팀 훈련', staff: '코치진' }} value={pane} onChange={(v) => setPane(v as 'plan' | 'staff')} />}
      </PageTitle>
      <div className="split">
        <div className="stack">
          {d?.prep && <ScoutPanel prep={d.prep} selected={S.program === 'scout'} compact={phone} onPick={() => act('program', 'scout')} />}
          <Panel title="팀 훈련 메뉴" action={d?.camp ? <span className="pill club">합숙 · 성장 ×1.4</span> : undefined}>
            <div className="opts">
              {PROGRAM_KEYS.map((k) => {
                const p = PROGRAMS[k];
                return (
                  <button key={k} className={`opt ${S.program === k ? 'on' : ''}`} onClick={() => act('program', k)}>
                    <b>{p.label}</b>
                    <span>{p.keys.length ? p.keys.map((x) => RATING_LABEL[x]).join(' · ') : `컨디션 회복`}{k === 'physical' && ' (스피드·점프는 천천히 오릅니다)'}</span>
                    {(coach.gain[k] ?? 1) > 1 && <span className="good">코치 효과 +{Math.round(100 * ((coach.gain[k] ?? 1) - 1))}%</span>}
                    {team.drill?.program === k && p.keys.length > 0 && (drillBonus(team, k) > 0
                      ? <span className="good">집중 훈련 {team.drill.days + 1}일째 · 오늘 효과 +{Math.round(100 * drillBonus(team, k))}%</span>
                      : <span className="muted">{team.drill.days + 1}일째 · 익숙해져 집중 효과가 없습니다</span>)}
                  </button>
                );
              })}
            </div>
            {/* 휴대폰에서는 짧게 */}
            <p className="hint m-only">같은 메뉴를 이어서 하면 4일째까지 효과가 오르고(최대 +40%) 7일째에는 사라집니다. 나흘쯤 묶어 하고 바꾸세요. 연습 경기는 잠깐 뛴 후보도 많이 배웁니다.</p>
            <p className="hint d-only">같은 메뉴를 이어서 하면 손에 익어 효과가 오릅니다(2일째 +15%, 3일째 +30%, 4일째 +40%). 5일째부터는 익숙해져 줄어들고 7일째에는 사라지니, 나흘쯤 묶어서 하고 메뉴를 바꾸세요. 휴식과 경기는 흐름을 끊지 않습니다. 연습 경기에서는 잠깐 뛴 후보도 많이 배우므로, 여러 선수를 고르게 내보낼수록 팀 전체가 큽니다.</p>
          </Panel>
          {S.program !== 'rest' && S.program !== 'scout' && (
            <Panel title="강도">
              <div className="opts">
                {INTENSITY_KEYS.map((k) => {
                  const i = INTENSITY[k];
                  return (
                    <button key={k} className={`opt ${S.intensity === k ? 'on' : ''}`} onClick={() => act('intensity', k)}>
                      <b>{i.label}</b><span>성장 ×{i.gain} · 컨디션 -{i.cost}</span>
                    </button>
                  );
                })}
              </div>
              <p className="hint m-only">강할수록 빨리 크지만 지치고 다치기 쉽습니다. 지치거나 사기가 낮으면 덜 크고, 컨디션이 낮은 채 경기에 나서면 경기력이 떨어집니다.</p>
              <p className="hint d-only">같은 메뉴를 이어서 하는 날(집중 훈련)에는 종합 능력치가 낮은 선수일수록 훨씬 빨리 큽니다. 강하게 훈련할수록 빨리 크지만 지치고 다치기 쉽고, 노력파가 아닌 선수는 사기가 떨어집니다. 지치거나 사기가 낮은 선수는 같은 훈련을 해도 덜 성장합니다. 휴식은 컨디션과 사기를 함께 회복합니다. 컨디션이 낮은 채로 경기에 나서면 경기 내내 능력이 떨어지고(컨디션 60이면 약 5%) 더 빨리 지칩니다.</p>
            </Panel>
          )}
          {!phone && <StaffPanel career={S.career} act={act} />}
          {/* 휴대폰에서도 보인다: 내일 아침 컨디션 예상과, 이 메뉴로 여러 날을 넘기는 버튼 */}
          <Panel title="오늘 진행">
            <div className="kv">
              <div><small>팀 컨디션</small><b>{cond}</b><CondBar value={cond} wide /></div>
              {/* 훈련으로 줄어드는 양과, 자고 일어난 뒤의 컨디션을 나눠 적는다 (밤사이 조금 회복하므로 둘은 다르다) */}
              <div><small>{S.program === 'rest' ? '오늘 회복' : '훈련 소모'}</small><b className={change > 0 ? 'good' : ''}>{change > 0 ? `+${change}` : change}</b>{d?.camp && S.program !== 'rest' && S.program !== 'scout' && <span className="muted">합숙이라 더 지칩니다</span>}</div>
              <div><small>내일 아침 예상</small><b>{Math.round(outlook.tomorrow)}</b><span className="muted">밤사이 회복 포함</span></div>
            </div>
            {d?.type === 'graduation'
              ? <p className="hint">오늘은 졸업식입니다. 훈련은 없고, 새 학년 첫날부터 다시 훈련합니다.</p>
              : matchDay
              ? <p className="hint">오늘은 경기일입니다. 경기를 마친 뒤 다시 훈련할 수 있습니다.</p>
              : (
                <>
                  <div className="row">
                    <button className="btn primary" onClick={() => act('train')}>이 메뉴로 하루 진행</button>
                    <button className={`btn ${S.prefs.skip === 'mine' ? 'on' : ''}`} onClick={() => act('auto', 'mine')}
                      title={`이 메뉴·강도로 ${until}까지 넘어갑니다. 팀 컨디션이 ${REST_ADVICE.low} 아래인 날(경기 전날은 ${REST_ADVICE.beforeMatch} 아래)은 쉽니다`}>
                      이 메뉴로 {until}까지
                    </button>
                    <button className={`btn ghost ${S.prefs.skip === 'ai' ? 'on' : ''}`} onClick={() => act('auto', 'ai')} title="AI 코치는 그날그날 메뉴를 바꾸고 강하게는 훈련하지 않습니다">{until}까지 AI 코치에게</button>
                  </div>
                  <p className="hint">
                    여러 날을 넘길 때 <b>이 메뉴로</b>는 지금 고른 메뉴·강도를 이어 하고, 팀 컨디션이 {REST_ADVICE.low} 아래인 날(경기 전날은 {REST_ADVICE.beforeMatch} 아래)은 쉽니다.
                    {' '}<b>AI 코치에게</b> 맡기면 덜 큽니다. 위쪽 "다음 경기까지" 버튼은 마지막으로 고른 방식을 따릅니다.
                    {S.program !== 'rest' && S.program !== 'scout' && (d?.daysToNextMatch ?? 0) > 6 && ` 다음 경기까지 ${d!.daysToNextMatch}일이라, 같은 메뉴를 7일째까지 하면 집중 효과가 사라집니다. 나흘쯤 뒤에 메뉴를 바꿔 다시 넘기면 더 큽니다.`}
                  </p>
                </>
              )}
          </Panel>
        </div>

        {!phone && <Panel title="선수별 상태 · 개인 훈련" flush>
          <div className="bulk-bar">
            {picked.length ? (
              <>
                <b>{picked.length}명 선택</b>
                <label className="hint">개인 훈련 한꺼번에 지정
                  <select value={shared} onChange={(e) => act('playerFocus', picked.map((p) => p.id), e.target.value)}>
                    {shared === 'mixed' && <option value="mixed" disabled>훈련 고르기</option>}
                    <option value="">없음</option>
                    {Object.entries(FOCUS_PROGRAMS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                </label>
                <span className="spacer" />
                <button className="btn ghost small" onClick={() => setChecked(new Set())}>선택 해제</button>
              </>
            ) : <span className="hint">선수를 체크하면 여러 명의 개인 훈련을 한꺼번에 정할 수 있습니다.</span>}
          </div>
          <div className="table-wrap"><table className="data">
            <thead><tr><th className="check"><input type="checkbox" aria-label="모든 선수 선택" checked={allPicked} onChange={() => setChecked(allPicked ? new Set() : new Set(team.players.map((p) => p.id)))} /></th><th className="l">포지션</th><th className="l name">이름</th><th>컨디션</th><th className="l">개인 훈련</th></tr></thead>
            <tbody>
              {team.players.map((p) => (
                <tr key={p.id} className={`${p.injuredDays || (c.retired && isRetired(p)) ? 'dim' : ''} ${checked.has(p.id) ? 'picked' : ''}`}>
                  <td className="check"><input type="checkbox" aria-label={`${p.name} 선택`} checked={checked.has(p.id)} onChange={() => toggle(p.id)} /></td>
                  <td className="l"><PosBadge pos={p.pos} /></td>
                  <td className="l name"><button className="name-link" title="선수 상세 보기" onClick={() => act('player', p.id)}>{p.name}</button>{p.injuredDays ? <span className="pill bad" style={{ marginLeft: 6 }}>부상 {p.injuredDays}일</span> : null}{c.retired && isRetired(p) && <span className="pill" style={{ marginLeft: 6 }} title="올해 경기를 모두 마친 3학년은 졸업 때까지 팀 훈련에서 빠집니다">은퇴</span>}</td>
                  <td><span className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}><span className="num">{Math.round(p.condition)}</span><CondBar value={p.condition} /></span></td>
                  <td className="l focus-cell">
                    <Select options={FOCUS_PROGRAMS} value={p.focus} onChange={(v) => act('playerFocus', p.id, v)}><option value="">없음</option></Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Panel>}
      </div>
    </div>
  );
}
