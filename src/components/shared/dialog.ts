// 창(모달·아래에서 올라오는 시트)의 키보드 동선: 열려 있는 동안 Tab이 창 밖으로 나가지 않게 하고,
// Esc로 닫고, 닫히면 창을 열기 전에 초점이 있던 곳(창을 연 버튼)으로 초점을 돌려준다.
import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

const FOCUSABLE = 'button:not(:disabled), [href], select:not(:disabled), input:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';
const focusables = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);

// 겹쳐 열린 창들 (맨 뒤가 맨 위). 키 입력은 맨 위 창만 받는다: 창 위에 창이 떠 있을 때 Esc 한 번에 둘 다 닫히지 않게
const stack: object[] = [];

// ref: 창의 상자. onClose: Esc를 눌렀을 때.
//   open      false인 동안에는 아무것도 하지 않는다 (같은 요소가 넓은 화면에서는 창이 아닐 때)
//   trap      false면 Tab을 가두지 않는다 (화면의 일부만 덮는 창: 경기 중 지시·교체 창)
//   focusBox  true면 첫 버튼 대신 창 자체에 초점을 둔다 (첫 버튼이 바로 실행되면 곤란한 창)
export function useDialog(ref: RefObject<HTMLElement | null>, onClose: () => void, { open = true, trap = true, focusBox = false }: { open?: boolean; trap?: boolean; focusBox?: boolean } = {}) {
  // 창을 연 요소는 열리는 순간의 첫 그리기 때(창 안의 autoFocus가 초점을 가져가기 전에) 잡아 둔다
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current && typeof document !== 'undefined') opener.current = document.activeElement as HTMLElement | null;
  wasOpen.current = open;
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const box = ref.current;
    const from = opener.current?.isConnected ? opener.current : document.activeElement as HTMLElement | null;
    const token = {};
    stack.push(token);
    // 창 안에 초점이 없으면 먼저 눌러야 할 것(data-autofocus), 없으면 첫 버튼에 둔다
    if (box && !box.contains(document.activeElement)) {
      (box.querySelector<HTMLElement>('[data-autofocus]') ?? (focusBox ? box : focusables(box)[0] ?? box)).focus({ preventScroll: true });
    }
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== token) return;
      if (e.key === 'Escape') { e.preventDefault(); close.current(); return; }
      if (e.key !== 'Tab' || !box || !trap) return;
      const items = focusables(box);
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = !box.contains(active);
      if (e.shiftKey ? active === first || outside : active === last || outside) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      const i = stack.indexOf(token);
      if (i >= 0) stack.splice(i, 1);
      // 창을 연 버튼이 그대로 있으면 거기로 돌아간다 (화면이 바뀌어 사라졌으면 그대로 둔다)
      if (from?.isConnected && from !== document.body) from.focus({ preventScroll: true });
    };
    // 열려 있는 동안 한 번만 건다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}
