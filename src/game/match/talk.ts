// 하프타임 한마디: 전반이 끝난 뒤 감독이 라커룸에서 건네는 말 한마디.
// 점수 차와 선수의 성격에 따라 후반 경기력(form)이 오르내린다. 경기가 끝날 때까지 이어진다.
// 엔진(engine.ts)이 talk()에서 부르고, 직접 지휘하는 경기에서만 감독이 고른다 (AI 코치는 하지 않는다).
import type { TraitKey } from '../types.ts';

export type TalkKey = 'praise' | 'demand' | 'calm' | 'free';

export const TALKS: Record<TalkKey, { label: string; say: string; hint: string }> = {
  praise: { label: '칭찬한다', say: '"잘하고 있다. 이대로만 가자."', hint: '앞설 때 잘 듣습니다. 크게 뒤질 때 하면 느슨해집니다.' },
  demand: { label: '다그친다', say: '"이게 너희 최선이냐!"', hint: '뒤질 때 노력파·승부사·리더가 불타오릅니다. 기분파는 주눅 들고, 앞설 때 하면 위축됩니다.' },
  calm: { label: '침착하게 다독인다', say: '"하나씩, 우리 농구를 하자."', hint: '접전(6점 차 이내)에서 가장 잘 듣고, 어느 때나 조금은 듣습니다.' },
  free: { label: '선수들끼리 이야기하게 둔다', say: '감독은 말없이 라커룸을 나섰습니다.', hint: '코트 위에 리더가 있으면 크게 힘을 냅니다. 없으면 뒤질 때 어수선해집니다.' },
};

// 경기력 보정 크기 (0.02 = 능력 2%). 사기의 경기력 효과(최대 ±2%), 기세(최대 +5%)와 견줄 만한 크기로 둔다
// scale: 전체 크기. 1이면 잘 고른 한마디가 비슷한 전력끼리의 승률을 2%p쯤밖에 못 올려 1.5로 둔다 (이때 약 +3.7%p, 잘못 고르면 -1%p 안팎)
export const TALK = { close: 6, big: 8, ahead: 6, scale: 1.5 };

export interface TalkPlayer { name: string; trait?: TraitKey; onCourt: boolean }
export interface TalkResult { kind: TalkKey; deltas: number[]; lines: string[] }

// margin: 우리 점수 - 상대 점수 (전반 종료 때)
export function halftimeTalk(kind: TalkKey, margin: number, players: TalkPlayer[]): TalkResult {
  const leader = players.find((p) => p.onCourt && p.trait === 'leader');
  const close = Math.abs(margin) <= TALK.close;
  const base = {
    praise: margin >= TALK.ahead ? 0.025 : margin >= 0 ? 0.015 : margin > -TALK.big ? 0 : -0.01,
    demand: margin <= -TALK.big ? 0.02 : margin < 0 ? 0.015 : margin < TALK.ahead ? 0.005 : -0.005,
    calm: close ? 0.02 : 0.008,
    free: leader ? 0.025 : margin >= 0 ? 0.005 : -0.01,
  }[kind];
  const deltas = players.map((p) => TALK.scale * reaction(p));
  function reaction(p: TalkPlayer) {
    const t = p.trait;
    if (kind === 'demand') {
      if (t === 'moody') return base - 0.035;
      if (t === 'worker' || t === 'clutch' || t === 'leader') return base + 0.015;
      if (t === 'lazy') return base + 0.005;
    }
    if (kind === 'praise' && t === 'moody') return base * 1.5;
    if (kind === 'praise' && t === 'lazy' && base > 0) return base / 2;
    if (kind === 'calm' && t === 'moody') return base + 0.005;
    if (kind === 'free' && p === leader) return base + 0.01;
    return base;
  }

  // 결과 문장: 전체 분위기 한 줄과, 남달리 반응한 선수(코트 위 선수 먼저) 몇 명
  const avg = deltas.reduce((s, d) => s + d, 0) / Math.max(1, deltas.length);
  const pct = (d: number) => `${d > 0 ? '+' : ''}${(d * 100).toFixed(1)}%`;
  const mood = avg >= 0.02 ? '라커룸에 불이 붙었습니다' : avg >= 0.01 ? '선수들이 고개를 끄덕였습니다' : avg > -0.002 ? '별다른 반응이 없었습니다' : '분위기가 가라앉았습니다';
  const lines = [`${TALKS[kind].say} ${mood}. 후반 경기력 평균 ${pct(avg)}`];
  if (kind === 'free' && leader) lines.push(`${leader.name}(리더)이(가) 나서서 동료들을 모았습니다.`);
  const odd = players.map((p, i) => ({ p, d: deltas[i] })).filter((x) => Math.abs(x.d - avg) >= 0.01)
    .sort((a, b) => Number(b.p.onCourt) - Number(a.p.onCourt) || Math.abs(b.d - avg) - Math.abs(a.d - avg)).slice(0, 3);
  for (const { p, d } of odd) lines.push(`${p.name}: ${d > avg ? '눈빛이 달라졌습니다' : '주눅이 들었습니다'} (${pct(d)})`);
  return { kind, deltas, lines };
}
