// 1984-85 시즌의 23개 구단과, 그 뒤에 리그에 들어오는 창단 구단.
import type { FranchiseSpec, NbaName } from '../types.ts';

const n = (kr: string, en: string): NbaName => ({ kr, en });
const f = (id: string, city: NbaName, name: NbaName, conference: FranchiseSpec['conference'], division: FranchiseSpec['division'], extra: Partial<FranchiseSpec> = {}): FranchiseSpec =>
  ({ id, city, name, conference, division, from: 1984, ...extra });

export const FRANCHISES: FranchiseSpec[] = [
  // 동부 · 애틀랜틱
  f('BOS', n('보스턴', 'Boston'), n('셀틱스', 'Celtics'), 'east', 'atlantic'),
  f('PHI', n('필라델피아', 'Philadelphia'), n('세븐티식서스', '76ers'), 'east', 'atlantic'),
  f('NJN', n('뉴저지', 'New Jersey'), n('네츠', 'Nets'), 'east', 'atlantic'),
  f('WSB', n('워싱턴', 'Washington'), n('불리츠', 'Bullets'), 'east', 'atlantic'),
  f('NYK', n('뉴욕', 'New York'), n('닉스', 'Knicks'), 'east', 'atlantic'),
  // 동부 · 센트럴
  f('MIL', n('밀워키', 'Milwaukee'), n('벅스', 'Bucks'), 'east', 'central'),
  f('DET', n('디트로이트', 'Detroit'), n('피스톤스', 'Pistons'), 'east', 'central'),
  f('CHI', n('시카고', 'Chicago'), n('불스', 'Bulls'), 'east', 'central'),
  f('CLE', n('클리블랜드', 'Cleveland'), n('캐벌리어스', 'Cavaliers'), 'east', 'central'),
  f('ATL', n('애틀랜타', 'Atlanta'), n('호크스', 'Hawks'), 'east', 'central'),
  f('IND', n('인디애나', 'Indiana'), n('페이서스', 'Pacers'), 'east', 'central'),
  // 서부 · 미드웨스트
  f('DEN', n('덴버', 'Denver'), n('너기츠', 'Nuggets'), 'west', 'midwest'),
  f('HOU', n('휴스턴', 'Houston'), n('로키츠', 'Rockets'), 'west', 'midwest'),
  f('DAL', n('댈러스', 'Dallas'), n('매버릭스', 'Mavericks'), 'west', 'midwest'),
  f('SAS', n('샌안토니오', 'San Antonio'), n('스퍼스', 'Spurs'), 'west', 'midwest'),
  f('UTA', n('유타', 'Utah'), n('재즈', 'Jazz'), 'west', 'midwest'),
  f('KCK', n('캔자스시티', 'Kansas City'), n('킹스', 'Kings'), 'west', 'midwest', { moves: [{ season: 1985, city: n('새크라멘토', 'Sacramento') }] }),
  // 서부 · 퍼시픽
  f('LAL', n('LA', 'Los Angeles'), n('레이커스', 'Lakers'), 'west', 'pacific'),
  f('POR', n('포틀랜드', 'Portland'), n('트레일블레이저스', 'Trail Blazers'), 'west', 'pacific'),
  f('PHX', n('피닉스', 'Phoenix'), n('선즈', 'Suns'), 'west', 'pacific'),
  f('SEA', n('시애틀', 'Seattle'), n('슈퍼소닉스', 'SuperSonics'), 'west', 'pacific'),
  f('LAC', n('LA', 'Los Angeles'), n('클리퍼스', 'Clippers'), 'west', 'pacific'),
  f('GSW', n('골든스테이트', 'Golden State'), n('워리어스', 'Warriors'), 'west', 'pacific'),

  // 창단 구단 (from 시즌 직전에 확장 드래프트). 소속 디비전은 창단 첫해 기준이고, 그 뒤의 재편은 5단계에서 다룬다
  f('CHH', n('샬럿', 'Charlotte'), n('호니츠', 'Hornets'), 'east', 'atlantic', { from: 1988 }),
  f('MIA', n('마이애미', 'Miami'), n('히트', 'Heat'), 'west', 'midwest', { from: 1988 }),
  f('ORL', n('올랜도', 'Orlando'), n('매직', 'Magic'), 'east', 'central', { from: 1989 }),
  f('MIN', n('미네소타', 'Minnesota'), n('팀버울브스', 'Timberwolves'), 'west', 'midwest', { from: 1989 }),
];

export const franchisesIn = (season: number) => FRANCHISES.filter((x) => x.from <= season);
export const franchiseName = (x: FranchiseSpec, season: number, style: keyof NbaName = 'kr') => {
  const moved = [...(x.moves ?? [])].reverse().find((m) => m.season <= season);
  return `${(moved?.city ?? x.city)[style]} ${(moved?.name ?? x.name)[style]}`;
};
