// 코치의 전술 조언: 상대와 모의 경기를 돌려 보고 가장 잘 통한 전술을 권한다.
// 모의 경기 수가 적으면 조언이 빗나갈 수 있고, 상대를 분석한 날이 늘수록 더 많이 돌려 보므로 정확해진다.
import { simulateGame } from '../match/engine.ts';
import type { Defense, Focus, Tactics, Team } from '../types.ts';

// keepMargin: 고른 전술이 지금 전술보다 keepMargin × √(모의 경기 수)승을 넘게 더 이기지 못하면 지금 전술을 그대로 권한다.
//   선택지 열두 개 가운데 가장 잘 나온 것을 고르면 운으로 앞선 것이 뽑히기 쉽다. 분석 없이(24경기) 거의 다 이기는 약한 상대에게는
//   열두 번 중 다섯 번이 지금 전술보다 2%p 넘게 나쁜 조언이었다. 운의 폭은 경기 수의 제곱근만큼 커지므로 기준도 그렇게 잡는다
//   (경기 수에 비례하게 잡으면 분석을 많이 한 날의 좋은 조언까지 막았다)
export const ADVICE = { baseGames: 24, gamesPerScoutDay: 24, keepMargin: 0.7 };
// 조언과 지금 전술의 승수 차이가 이만큼 이하면 우연일 수 있다 (전술 화면의 안내도 이 기준을 쓴다)
export const adviceNoise = (games: number) => ADVICE.keepMargin * Math.sqrt(games);

export interface TacticsAdvice {
  focus: Focus;
  defense: Defense;
  pace: number;
  games: number; // 선택지 하나당 돌려 본 모의 경기 수
  wins: number; // 그중 조언한 전술로 이긴 경기 수
  kept: boolean; // 다른 전술이 확실히 낫지 않아 지금 전술을 그대로 권했다
}

// 한 전술로 모의 경기를 games번 돌려 이긴 횟수. 조언과 같은 시드 묶음을 쓰므로 조언 전술의 전적과 바로 견줄 수 있다.
// oppPrep: 상대가 이 전술에 대비해 얻는 보너스 (같은 전술을 되풀이하면 읽힌다, season.ts READ)
export function mockWins(team: Team, opponent: Team, tactics: Partial<Tactics>, games: number, seed = 1, prep = 0, oppPrep = 0) {
  const mine = { ...team, tactics: { ...team.tactics, ...tactics } };
  let w = 0;
  for (let i = 0; i < games; i++) if (simulateGame(mine, opponent, { seed: seed + i, prep: [prep, oppPrep] }).winner === 'home') w++;
  return w;
}

const FOCUSES: Focus[] = ['balanced', 'inside', 'outside', 'spread'];
const DEFENSES: Defense[] = ['man', 'zone', 'press', 'switch', 'drop'];

// 공격 -> 수비 -> 템포 순으로 하나씩 정한다 (앞에서 고른 것은 그대로 두고 다음 것을 비교).
// 같은 시드 묶음으로 비교해 선택지 간 차이가 운에 덜 흔들리게 한다. seed가 같으면 결과도 같다.
// prep: 상대 분석으로 얻은 준비 보너스. 분석한 팀은 약점 공략이 더 잘 통하므로 모의 경기에도 반영한다.
// read: 전술마다 상대가 얼마나 대비해 오는지 (되풀이한 전술일수록 크다). 조언이 읽힌 전술을 피하게 한다
export function adviseTactics(team: Team, opponent: Team, scoutDays = 0, seed = 1, prep = 0, read?: (tactics: Partial<Tactics>) => number): TacticsAdvice {
  const games = ADVICE.baseGames + ADVICE.gamesPerScoutDay * scoutDays;
  const wins = (tactics: Partial<Tactics>) => mockWins(team, opponent, tactics, games, seed, prep, read?.({ ...team.tactics, ...tactics }) ?? 0);
  // 동률이면 앞의 선택지(기본에 가까운 쪽)를 고른다
  const best = <T,>(options: T[], patch: (o: T) => Partial<Tactics>) => {
    let top = options[0];
    let topWins = -1;
    for (const o of options) { const w = wins(patch(o)); if (w > topWins) { top = o; topWins = w; } }
    return top;
  };
  const focus = best(FOCUSES, (f) => ({ focus: f, defense: 'man', pace: 0 }));
  const defense = best(DEFENSES, (d) => ({ focus, defense: d, pace: 0 }));
  const pace = best([0, -1, 1], (p) => ({ focus, defense, pace: p }));
  const top = wins({ focus, defense, pace });
  const now = { focus: team.tactics.focus ?? 'balanced', defense: team.tactics.defense ?? 'man', pace: Math.round(team.tactics.pace ?? 0) };
  const same = now.focus === focus && now.defense === defense && now.pace === pace;
  if (!same) {
    const current = wins(now);
    if (top - current <= adviceNoise(games)) return { ...now, games, wins: current, kept: true };
  }
  return { focus, defense, pace, games, wins: top, kept: false };
}
