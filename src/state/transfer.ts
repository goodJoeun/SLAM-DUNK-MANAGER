// 다른 기기로 옮기기: 세이브 칸 하나를 파일로 내보내고, 그 파일을 다른 기기의 빈 칸으로 불러온다.
// 게임은 브라우저 저장소(localStorage)에만 저장되므로, 서버 없이 옮기려면 파일을 사람이 직접 옮겨야 한다.
// 저장 데이터는 2년차부터 200KB 남짓이라 gzip으로 줄인다 (약 50KB). 압축을 못 하는 브라우저에서는 그대로 JSON으로 쓴다.
import { today } from '@/game/career/season';
import type { SaveBundle } from './useGame';

export const SAVE_APP = 'slam-dunk-manager';
export const SAVE_EXT = '.sdm';
const MAX_BYTES = 10 * 1024 * 1024; // 이보다 큰 파일은 저장 파일로 보지 않는다

export async function encodeSave(bundle: SaveBundle): Promise<Blob> {
  const json = JSON.stringify(bundle);
  if (typeof CompressionStream === 'undefined') return new Blob([json], { type: 'application/json' });
  const zipped = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Blob([await new Response(zipped).arrayBuffer()], { type: 'application/gzip' });
}

// 잘못된 파일이면 사람이 읽을 이유를 담은 Error를 던진다
export async function decodeSave(file: Blob): Promise<SaveBundle> {
  if (file.size > MAX_BYTES) throw new Error('파일이 너무 큽니다. 이 게임에서 내보낸 저장 파일이 아닙니다.');
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  let text: string;
  if (head[0] === 0x1f && head[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new Error('이 브라우저는 압축된 저장 파일을 열 수 없습니다. 브라우저를 최신으로 바꿔 보세요.');
    try {
      text = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text();
    } catch {
      throw new Error('저장 파일이 손상되어 열 수 없습니다.');
    }
  } else {
    text = await file.text();
  }
  let data: Partial<SaveBundle>;
  try { data = JSON.parse(text); } catch { throw new Error('이 게임에서 내보낸 저장 파일이 아닙니다.'); }
  if (data?.app !== SAVE_APP) throw new Error('이 게임에서 내보낸 저장 파일이 아닙니다.');
  if (data.v !== 1) throw new Error('더 새로운 버전의 게임에서 내보낸 파일입니다. 게임을 새로고침한 뒤 다시 불러오세요.');
  const c = data.career;
  if (!c || !c.teams?.[c.userTeamId] || !Array.isArray(c.calendar)) throw new Error('저장 파일이 손상되어 열 수 없습니다.');
  return { ...data, inbox: Array.isArray(data.inbox) ? data.inbox : [], match: data.match ?? null } as SaveBundle;
}

// 파일 이름: 학교와 진행 시점을 넣어, 여러 개를 내보내도 구별되게 한다
export function saveFileName(bundle: SaveBundle) {
  const c = bundle.career;
  const d = today(c);
  const when = d ? `${d.year}년차_${d.day}일째` : '캠페인종료';
  const name = c.teams[c.userTeamId].name.replace(/[\\/:*?"<>|\s]+/g, '');
  return `슬램덩크매니저_${name}_${when}${SAVE_EXT}`;
}

// 휴대폰에서는 공유 창(카카오톡·메일·드라이브 등)으로 바로 보내고, 그 밖에는 파일로 내려받는다.
// 공유 창을 닫은 경우는 'cancel'
export async function deliverFile(blob: Blob, name: string): Promise<'shared' | 'downloaded' | 'cancel'> {
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (touch && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancel';
      // 공유가 막혀 있으면 내려받기로 넘어간다
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
