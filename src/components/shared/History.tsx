// 감독 이력: 끝난 커리어마다 남긴 한 줄 (표지의 '감독 이력', 임기 마지막 화면)
import type { CareerRecord } from '@/game/types';
import { Crest, clubVars } from './ui';

// 성적 순: 전국 우승 → 전국 진출 → 현 예선 1위 → 끝까지 맡았는지
const score = (r: CareerRecord) => r.titles * 1000 + r.nationals * 100 + r.prefTitles * 10 + (r.fired ? 0 : 5);
export const rankHistory = (list: CareerRecord[]) => [...list].sort((a, b) => score(b) - score(a) || b.endedAt.localeCompare(a.endedAt));

export function historyTotals(list: CareerRecord[]) {
  return {
    careers: list.length,
    titles: list.reduce((s, r) => s + r.titles, 0),
    nationals: list.reduce((s, r) => s + r.nationals, 0),
    fired: list.filter((r) => r.fired).length,
  };
}

export function HistoryCard({ r, rank, mine }: { r: CareerRecord; rank?: number; mine?: boolean }) {
  const date = r.endedAt.slice(0, 10).replace(/-/g, '.');
  const [from, to] = r.prestige;
  return (
    <div className={`slot history ${mine ? 'mine' : ''}`} style={clubVars(r.team)}>
      <Crest name={r.team} size={34} />
      <div className="slot-body">
        <small>{rank ? `${rank}위 · ` : ''}{date} · {r.prefecture}{r.original ? ' · 원작' : ''}</small>
        <b>{r.team} <span className={r.fired ? 'bad' : 'muted'} style={{ fontWeight: 500, fontSize: 13 }}>{r.fired ? `${r.served}년 만의 경질` : `${r.term}년 임기`}</span></b>
        <span>전국 우승 {r.titles} · 전국 진출 {r.nationals} · 현 1위 {r.prefTitles}{r.trophies.length ? ` (${r.trophies.join(', ')})` : ''}</span>
        <span>최고 성적 {r.best} · 학교 수준 {from != null ? `${from} → ` : ''}{to}{r.mvps ? ` · 대회 MVP ${r.mvps}번` : ''}{r.awards ? ` · 수상 ${r.awards}개` : ''}</span>
        {(r.grown || r.star) && (
          <span className="faint">
            {r.grown ? `키운 선수 ${r.grown.name} ${r.grown.from} → ${r.grown.to}` : ''}{r.grown && r.star ? ' · ' : ''}{r.star ? `최강 졸업생 ${r.star.name} ${r.star.ovr}` : ''}
          </span>
        )}
      </div>
    </div>
  );
}
