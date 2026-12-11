import { useState } from 'react';
import { PREPARATION, campaignYears } from '@/game/career/season';
import { RECRUIT_MODEL } from '@/game/team/school';
import type { Career } from '@/game/types';
import type { Message, MessageKind } from '@/state/inbox';
import type { Act } from '@/state/useGame';
import { Attr, BoxTable, GrowthList, Icon, PageTitle, PosBadge, ResultList, Seg, isUser, potentialStars, Stars, usePhone } from '@/components/shared/ui';
import type { IconName, ViewProps } from '@/components/shared/ui';
import { FarewellList } from '@/components/layout/FarewellModal';
import { AwardList } from './RecordsView';

const KIND_ICON: Record<MessageKind, IconName> = {
  welcome: 'inbox', match: 'ball', training: 'training', round: 'trophy', competition: 'trophy', injury: 'cross', season: 'squad', scout: 'tactics', event: 'squad',
};

// 목록 필터: 종류가 비슷한 소식끼리 묶어 본다
const FILTERS = { all: '전체', match: '경기·분석', training: '훈련·부상', comp: '대회', school: '학교' };
type FilterKey = keyof typeof FILTERS;
const FILTER_OF: Record<MessageKind, FilterKey> = {
  match: 'match', scout: 'match', training: 'training', injury: 'training', round: 'comp', competition: 'comp', welcome: 'school', season: 'school', event: 'school',
};

function MessageBody({ m, career, act }: { m: Message; career: Career; act: Act }) {
  switch (m.kind) {
    case 'match': {
      const box = m.box ?? [];
      const mine = box.find((t) => isUser(career, t.id)) ?? box[0];
      const opp = box.find((t) => t !== mine);
      return (
        <>
          <div className={`notice ${m.won ? 'good' : 'bad'}`}>{m.summary}</div>
          {m.moments && m.moments.length > 0 && <><h3>승부처</h3><ul className="lines">{m.moments.map((l) => <li key={l}><span>{l}</span></li>)}</ul></>}
          {m.review && m.review.length > 0 && <><h3>코치 총평</h3><ul className="lines">{m.review.map((l) => <li key={l}><span>{l}</span></li>)}</ul></>}
          {mine && <><h3>{mine.name}</h3><BoxTable team={mine} /></>}
          {opp && <><h3>{opp.name}</h3><BoxTable team={opp} /></>}
          {m.growth && m.growth.length > 0 && <><h3>경기 경험으로 오른 능력치</h3><GrowthList growth={m.growth} /></>}
        </>
      );
    }
    case 'training':
      return (
        <>
          <p className="muted">{m.summary}</p>
          {m.programs && (m.days ?? 1) > 1 && <p className="hint">이번 주에 지시한 훈련을 한 통에 모았습니다. 능력치는 가장 최근 값입니다.</p>}
          <GrowthList growth={m.growth ?? []} />
        </>
      );
    case 'round':
      return m.round ? <ResultList lines={m.round.matches} /> : null;
    case 'competition': {
      const c = m.competition;
      if (!c && m.awards) {
        return (
          <>
            <p>{m.summary}</p>
            <p className="hint">한 해 공식전 기록으로 {career.prefecture} 선수 가운데 뽑았습니다. 상을 받은 우리 선수는 사기가 오르고, 수상 기록은 선수 카드와 졸업생 명부에 남습니다.</p>
            <AwardList awards={m.awards} mine={career.userTeamId} />
            <p className="msg-go"><button className="btn small" onClick={() => act('screen', 'records')}>역대 시상 기록 보기</button></p>
          </>
        );
      }
      return c ? (
        <>
          <div className="kv">
            <div><small>우리 학교</small><b style={{ fontSize: 15 }}>{c.userFinish}</b></div>
            <div><small>현 예선 1위</small><b style={{ fontSize: 15 }}>{c.prefChampion}</b></div>
            <div><small>전국 우승</small><b style={{ fontSize: 15 }}>{c.champion}</b></div>
          </div>
          {c.awards?.length ? <><h3>대회 시상 · 우리 현 선수</h3><AwardList awards={c.awards} mine={career.userTeamId} /></> : null}
          <p className="msg-go"><button className="btn small" onClick={() => act('screen', 'records')}>역대 대회 성적 보기</button></p>
        </>
      ) : null;
    }
    case 'injury':
      return (
        <>
          <ul className="lines">
            {(m.injuries ?? []).map((i) => <li key={i.id}><b>{i.name}</b><span className="pill bad">{i.days}일 결장</span></li>)}
          </ul>
          <p className="msg-go"><button className="btn small" onClick={() => act('screen', 'tactics')}><Icon name="tactics" />선발 명단 확인하기</button></p>
        </>
      );
    case 'season':
      return (
        <>
          <p>{m.summary}</p>
          {m.farewell && !m.yearReview && <><h3>은퇴하는 3학년</h3><FarewellList f={m.farewell} /></>}
          {m.body?.map((line) => <p key={line}>{line}</p>)}
          {m.yearReview && (
            <>
              <h3>올해의 평가</h3>
              <div className={`notice ${m.yearReview.grade > 0 && !m.yearReview.warning ? 'good' : 'bad'}`}>{m.yearReview.fired && <b>경질 · </b>}{m.yearReview.warning && <b>최후통첩 · </b>}{m.yearReview.verdict}</div>
              <div className="kv">
                <div><small>올해 목표</small><b style={{ fontSize: 15 }}>{m.yearReview.goal}</b></div>
                <div><small>가장 좋았던 성적</small><b style={{ fontSize: 15 }}>{m.yearReview.best}</b></div>
                <div><small>교장의 신임</small><b>{m.yearReview.trust}</b><span className="muted">100 만점</span></div>
                {m.prestige && <div><small>학교 수준</small><b>{m.prestige[0]} → {m.prestige[1]}</b><span className="muted">평가 반영 {m.yearReview.prestigeBonus > 0 ? '+' : ''}{m.yearReview.prestigeBonus}</span></div>}
              </div>
            </>
          )}
          {m.results && m.results.length > 0 && (
            <div className="table-wrap"><table className="data">
              <thead><tr><th className="l">연도</th><th className="l">대회</th><th className="l">우리 학교</th><th className="l">전국 우승</th></tr></thead>
              <tbody>{m.results.map((r, i) => <tr key={i}><td className="l">{r.year}년차</td><td className="l">{r.name}</td><td className="l">{r.userFinish}</td><td className="l">{r.champion}</td></tr>)}</tbody>
            </table></div>
          )}
          {m.farewell && m.yearReview && <><h3>졸업생</h3><FarewellList f={m.farewell} /></>}
          {m.graduates && <><h3>졸업생</h3>
            <ul className="lines">{m.graduates.map((p) => <li key={p.name}><span><PosBadge pos={p.pos} /> <b>{p.name}</b></span><Attr v={p.ovr} /></li>)}</ul></>}
          {m.recruits && <><h3>신입생</h3>
            {m.buzz && m.buzz[2] > m.buzz[1] && <p className="hint"><b>올해 성적이 중학 선수들 사이에 알려졌습니다.</b> 보통 신입생의 수준이 종합 {m.buzz[1]}에서 {m.buzz[2]}로 올랐고(강팀 신입생은 {RECRUIT_MODEL.strong}), 에이스급 신입생이 올 확률도 높았습니다. 올해의 유망주도 더 잘 옵니다. 대회 성적이 좋을수록 강팀 신입생에 가까워집니다.</p>}
            {m.starChance != null && <p className="hint">올해 대회 성적에 따라, 신입생 한 명이 처음부터 능력치가 높은 특급 신입생일 확률은 {Math.round(m.starChance * 100)}%였습니다. 성적이 좋을수록 높아집니다.</p>}
            <ul className="lines">{m.recruits.map((p) => (
              <li key={p.name}><span><PosBadge pos={p.pos} /> <b>{p.name}</b>{p.original && <span className="pill" style={{ marginLeft: 8 }}>원작 선수</span>}{p.star && <span className="pill warn" style={{ marginLeft: 8 }}>특급 신입생</span>}{p.scouted && <span className="pill good" style={{ marginLeft: 8 }}>영입 성공</span>}</span><span className="row"><Stars value={potentialStars(p.potential ?? 50)} /><Attr v={p.ovr} /></span></li>
            ))}</ul></>}
          {m.missed && m.missed.length > 0 && <><h3>놓친 영입 목표</h3>
            <ul className="lines">{m.missed.map((p) => (
              <li key={p.name}><span><PosBadge pos={p.pos} /> <b>{p.name}</b> <span className="muted">다른 학교로 진학했습니다</span></span><span className="row"><Stars value={potentialStars(p.potential ?? 50)} /><Attr v={p.ovr} /></span></li>
            ))}</ul></>}
          {/* 읽고 나서 할 일로 바로 간다 */}
          {(m.recruits || m.yearReview) && (
            <p className="msg-go">
              {m.recruits && <button className="btn small" onClick={() => act('screen', 'squad')}><Icon name="squad" />새 선수단 보기</button>}
              {m.yearReview && <button className="btn small" onClick={() => act('screen', 'records')}>역대 대회 성적 보기</button>}
            </p>
          )}
        </>
      );
    case 'scout': {
      const sc = m.scout;
      if (!sc) return null;
      return (
        <>
          <div className="notice good">{sc.label} · 분석 {sc.days}일 · 그 경기 능력치 +{sc.bonus.toFixed(1)}</div>
          {sc.players.length > 0 && <><h3>주요 선수</h3>
            <ul className="lines">{sc.players.map((p) => <li key={p.name}><span><PosBadge pos={p.pos} /> <b>{p.name}</b></span><Attr v={p.ovr} /></li>)}</ul></>}
          {sc.tactics && <><h3>즐겨 쓰는 전술</h3><p>{sc.tactics}</p></>}
          {(sc.sections ?? []).map((sec) => (
            <div key={sec.title}><h3>{sec.title}</h3><ul className="lines">{sec.lines.map((l) => <li key={l}><span>{l}</span></li>)}</ul></div>
          ))}
          {sc.hints.length > 0 && <><h3>코치 메모</h3><ul className="lines">{sc.hints.map((h) => <li key={h}><span>{h}</span></li>)}</ul></>}
          {/* more: 경기 전에 분석할 날이 더 남았는지 (예전 저장의 보고서에는 없어 최대 일수로 판단한다) */}
          {(sc.more ?? sc.days < PREPARATION.maxDays)
            ? <p className="hint">하루 더 분석하면 {sc.days === 1 ? '선발 다섯 명의 강점·약점과 대응 실마리' : '선수별 성향과 벤치 전력'}까지 알아내고, 그 경기 보너스도 커집니다.</p>
            : <p className="hint">{sc.days < PREPARATION.maxDays ? '경기 전까지 더 분석할 날이 없습니다.' : '분석을 모두 마쳤습니다.'} 이 정보를 바탕으로 어떤 전술과 선발로 맞설지는 감독이 정합니다.</p>}
          <p><button className="btn small" onClick={() => act('screen', 'tactics')}><Icon name="tactics" />전술 화면에서 코치의 모의 경기 조언 보기</button></p>
        </>
      );
    }
    default:
      return (
        <>
          {(m.body ?? [m.summary]).map((t) => <p key={t}>{t}</p>)}
          {/* 유망주 명단: 글로 길을 설명하는 대신 버튼으로 바로 보낸다 (그해의 명단일 때만) */}
          {m.title.includes('유망주 명단') && m.year === career.year && career.year < campaignYears(career) && (
            <p className="msg-go"><button className="btn small primary" onClick={() => act('recruit')}>영입 목표 정하기</button></p>
          )}
        </>
      );
  }
}

function MessageView({ m, career, act }: { m: Message; career: Career; act: Act }) {
  return (
    <article className="msg-view">
      <button className="btn small ghost msg-back" onClick={() => act('openMessage', null)}><Icon name="back" />목록</button>
      <header className="msg-head">
        <span className="meta">{m.from} · {m.year}년차 {m.day}일 · {m.phase}</span>
        <h2>{m.title}</h2>
      </header>
      <MessageBody m={m} career={career} act={act} />
    </article>
  );
}

export default function InboxView({ S, act }: ViewProps) {
  const phone = usePhone(); // 휴대폰: 분류 필터 없이 최신순으로만 본다
  const selected = S.inbox.find((m) => m.id === S.messageId) ?? null;
  const unread = S.inbox.filter((m) => m.unread).length;
  const [filter, setFilter] = useState<FilterKey>('all');
  const list = phone || filter === 'all' ? S.inbox : S.inbox.filter((m) => FILTER_OF[m.kind] === filter);
  return (
    <div className="page">
      <PageTitle title="받은 소식" sub={unread ? `읽지 않은 소식 ${unread}건` : '모두 읽었습니다'}>
        {!phone && <Seg options={FILTERS} value={filter} onChange={(v) => setFilter(v as FilterKey)} />}
        {unread > 0 && <button className="btn small" onClick={() => act('readAll')}>모두 읽음</button>}
      </PageTitle>
      <div className={`inbox ${selected ? 'has-sel' : ''}`}>
        <ul className="msg-list">
          {list.map((m) => (
            <li key={m.id} className={`${m.unread ? 'unread' : ''} ${selected?.id === m.id ? 'on' : ''}`}>
              <button type="button" className="msg-row" aria-current={selected?.id === m.id ? 'true' : undefined} onClick={() => act('openMessage', m.id)}>
                <span className={`msg-ico k-${m.kind}`}><Icon name={KIND_ICON[m.kind]} /></span>
                <span className="msg-text">
                  <span className="msg-top"><span className="from">{m.from}{m.unread && <span className="sr-only"> (읽지 않음)</span>}</span><span>{m.year}년차 {m.day}일</span></span>
                  <b>{m.title}</b>
                  <span className="msg-sum">{m.summary}</span>
                </span>
              </button>
            </li>
          ))}
          {!list.length && <li className="empty">{S.inbox.length ? '이 분류에는 소식이 없습니다.' : '아직 받은 소식이 없습니다.'}</li>}
        </ul>
        {selected
          ? <MessageView m={selected} career={S.career} act={act} />
          : <article className="msg-view"><div className="empty">왼쪽에서 소식을 고르면 내용이 여기에 표시됩니다.</div></article>}
      </div>
    </div>
  );
}
