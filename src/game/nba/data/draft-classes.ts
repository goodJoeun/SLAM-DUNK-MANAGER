// 연도별 드래프트 풀. 풀(누가 그해에 리그에 들어오는가)은 실제 역사 그대로다.
// 1984년은 real 대로 지명된 채 게임이 시작되고, 1985년부터는 이 세계의 전년도 성적이 순서를 정한다 (draft.ts).
//
// 지금은 모양을 보여 주는 견본만 있다. 전체 데이터는 1단계에서 scripts/nba/build-data.ts 가 만든다 (docs/NBA_PLAN.md).
import type { DraftClass, ProspectSpec } from '../types.ts';

const p = (id: string, kr: string, en: string, pos: number, age: number, level: number, peak: number, peakAge: number, pick: number, teamId: string): ProspectSpec =>
  ({ id, name: { kr, en }, pos, age, level, peak, peakAge, declineAge: peakAge + 4, consistency: 60, tweaks: {}, real: { pick, teamId } });

export const DRAFT_CLASSES: Record<number, DraftClass> = {
  1984: {
    year: 1984,
    prospects: [
      // 수치는 임시값
      p('olajuwon-hakeem-1984', '하킴 올라주원', 'Hakeem Olajuwon', 5, 21, 74, 95, 30, 1, 'HOU'),
      { ...p('bowie-sam-1984', '샘 보위', 'Sam Bowie', 5, 23, 66, 72, 27, 2, 'POR'), ceiling: 86, shortfall: 'injury' },
      p('jordan-michael-1984', '마이클 조던', 'Michael Jordan', 2, 21, 82, 99, 27, 3, 'CHI'),
      p('perkins-sam-1984', '샘 퍼킨스', 'Sam Perkins', 4, 23, 68, 77, 28, 4, 'DAL'),
      p('barkley-charles-1984', '찰스 바클리', 'Charles Barkley', 4, 21, 72, 94, 27, 5, 'PHI'),
      p('stockton-john-1984', '존 스탁턴', 'John Stockton', 1, 22, 60, 92, 28, 16, 'UTA'),
    ],
  },
};

// 그해 드래프트의 라운드 수 (실제 역사: 1984년 10, 1985~87년 7, 1988년 3, 1989년부터 2).
// 게임에서는 로스터에 들 만한 선수만 다루므로 gameRounds 로 줄여 쓴다.
export const realRounds = (year: number) => (year <= 1984 ? 10 : year <= 1987 ? 7 : year === 1988 ? 3 : 2);
export const gameRounds = (year: number) => Math.min(realRounds(year), 3);
