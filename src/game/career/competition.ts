// 대회 형식의 기본 부품: 토너먼트 대진, 풀리그 일정, 순위표
import type { Match, Pairing, StandingRow } from '../types.ts';

// 시드 배치 순서. 16강이면 [1,16,8,9,4,13,5,12,2,15,7,10,3,14,6,11] -> 상위 시드끼리는 늦게 만난다
export function bracketOrder(n: number) {
  let order = [1];
  while (order.length < n) {
    const m = order.length * 2 + 1;
    order = order.flatMap((s) => [s, m - s]);
  }
  return order;
}

// 풀리그 일정 (원형 방식). rounds[라운드] = [[a, b], ...]
export function roundRobin(ids: string[]) {
  const list: (string | null)[] = ids.length % 2 ? [...ids, null] : [...ids];
  const rounds: Pairing[][] = [];
  for (let r = 0; r < list.length - 1; r++) {
    const round: Pairing[] = [];
    for (let i = 0; i < list.length / 2; i++) {
      const a = list[i];
      const b = list[list.length - 1 - i];
      if (a !== null && b !== null) round.push([a, b]);
    }
    rounds.push(round);
    list.splice(1, 0, list.pop() as string | null);
  }
  return rounds;
}

// 순위: 승수 -> 득실차 -> 다득점
export function standings(ids: string[], matches: Match[]) {
  const row: Record<string, StandingRow> = Object.fromEntries(ids.map((id) => [id, { id, w: 0, l: 0, pf: 0, pa: 0 }]));
  for (const m of matches) {
    const h = row[m.home];
    const a = row[m.away];
    h.pf += m.homeScore; h.pa += m.awayScore;
    a.pf += m.awayScore; a.pa += m.homeScore;
    (m.winner === m.home ? h : a).w++;
    (m.winner === m.home ? a : h).l++;
  }
  return Object.values(row).sort((x, y) => y.w - x.w || (y.pf - y.pa) - (x.pf - x.pa) || y.pf - x.pf);
}

// 리그(조별 리그·결승 리그)에서 한 학교의 진출 경우의 수: 남은 경기의 승패를 모두 따져 본다 (한 조 4팀이면 남은 경기 6개, 64가지).
// slots: 다음 단계로 가는 자리 수. 승수만 보고, 승수가 같아 득실차로 갈리는 경우는 '득실차에 달림'으로 둔다.
export interface Outlook {
  status: 'in' | 'out' | 'open'; // 진출 확정 / 탈락 확정 / 아직 모름
  left: number; // 이 학교의 남은 경기 수
  winNext: 'in' | 'open'; // 다음 경기를 이기면
  winAll: 'in' | 'open'; // 남은 경기를 다 이기면 (open: 다른 경기 결과나 득실차에 달림)
  loseNext: 'out' | 'open'; // 다음 경기를 지면
}
export function leagueOutlook(ids: string[], matches: Match[], remaining: Pairing[][], me: string, slots: number): Outlook | null {
  const games = remaining.flat();
  const mine = games.map((g, i) => (g.includes(me) ? i : -1)).filter((i) => i >= 0);
  if (!ids.includes(me) || !mine.length) return null;
  const base: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
  for (const m of matches) base[m.winner]++;
  const won = (bits: number, i: number) => (games[i][0] === me) === ((bits >> i & 1) === 1); // bits의 i번째 경기에서 내가 이겼는지
  const cases: { bits: number; r: 'in' | 'tie' | 'out' }[] = [];
  for (let bits = 0; bits < 1 << games.length; bits++) {
    const w = { ...base };
    games.forEach(([a, b], i) => { w[bits >> i & 1 ? a : b]++; });
    const others = ids.filter((id) => id !== me);
    const above = others.filter((id) => w[id] > w[me]).length;
    const level = others.filter((id) => w[id] === w[me]).length;
    cases.push({ bits, r: above >= slots ? 'out' : above + level < slots ? 'in' : 'tie' });
  }
  const every = (when: (bits: number) => boolean, r: 'in' | 'out') => cases.filter((x) => when(x.bits)).every((x) => x.r === r);
  const next = mine[0];
  return {
    status: every(() => true, 'in') ? 'in' : every(() => true, 'out') ? 'out' : 'open',
    left: mine.length,
    winNext: every((b) => won(b, next), 'in') ? 'in' : 'open',
    winAll: every((b) => mine.every((i) => won(b, i)), 'in') ? 'in' : 'open',
    loseNext: every((b) => !won(b, next), 'out') ? 'out' : 'open',
  };
}

// 16강보다 큰 대진(전국 대회 본선)은 1회전, 2회전으로 부른다
export const roundName = (slots: number) => (slots === 2 ? '결승' : slots === 4 ? '준결승' : slots === 64 ? '1회전' : slots === 32 ? '2회전' : `${slots}강`);

// 대진표의 빈자리. 짝이 BYE인 학교는 경기 없이 다음 라운드로 올라간다 (부전승)
export const BYE = '';
