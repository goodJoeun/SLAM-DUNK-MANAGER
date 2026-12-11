// 표지: 게임을 켜면 가장 먼저 보이는 화면. 이어하기, 새로 시작, 저장 목록을 고른다.
// 이어하기는 두 갈래다: 이 기기에 저장된 게임을 이어 하거나, 다른 기기에서 내보낸 파일로 이어 한다.
// 파일은 저장 목록의 "내보내기"로 만든다 (src/state/transfer.ts).
// 배경은 public/cover.webp 한 장이다. 넓은 화면에서는 그림 속 제목을 그대로 쓰고 글자 제목은 숨긴다.
// 세로 화면에서는 그림을 감독 쪽으로 잘라 화면을 채우므로 그림 속 제목이 빠진다. 그때는 글자 제목을 보여 주고 버튼을 아래쪽에 모은다.
import { useEffect, useRef, useState } from 'react';
import { SLOTS, bundleOf } from '@/state/useGame';
import { SAVE_EXT, decodeSave, deliverFile, encodeSave, saveFileName } from '@/state/transfer';
import type { Act, GameState } from '@/state/useGame';
import { Crest, Icon, clubVars, usePhone } from '@/components/shared/ui';
import { useDialog } from '@/components/shared/dialog';
import FeedbackModal from '@/components/layout/FeedbackModal';
import { HistoryCard, historyTotals, rankHistory } from '@/components/shared/History';

export default function TitleView({ S, act }: { S: GameState; act: Act }) {
  const phone = usePhone();
  const last = S.lastSlot ? S.slots[S.lastSlot - 1] : null;
  const saved = S.slots.filter(Boolean).length;
  const [open, setOpen] = useState(false); // 저장 목록
  const [past, setPast] = useState(false); // 감독 이력
  const pastBox = useRef<HTMLDivElement>(null);
  useDialog(pastBox, () => setPast(false), { open: past, trap: phone });
  const totals = historyTotals(S.history);
  const [cont, setCont] = useState(false); // 이어하기의 두 갈래
  const [feedback, setFeedback] = useState(false); // 의견·버그 보내기 창
  // 켜자마자 엔터로 바로 고를 수 있게 첫 메뉴에 초점을 둔다 (키보드가 없는 휴대폰에서는 두지 않는다)
  const firstRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!phone) firstRef.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 이어하기를 펼치면 첫 갈래로 초점을 옮겨 Enter 두 번으로 이어 할 수 있게 한다. Esc로 접으면 이어하기로 돌아간다
  const contRef = useRef<HTMLButtonElement>(null);
  const contFirst = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (cont && !phone) contFirst.current?.focus({ preventScroll: true }); }, [cont]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeCont = () => { setCont(false); contRef.current?.focus({ preventScroll: true }); };
  // 세이브 칸 창은 Esc로도 닫는다. 휴대폰에서는 화면을 덮는 창이라 Tab을 안에 가둔다 (넓은 화면에서는 메뉴 아래에 펼쳐질 뿐이다)
  const slotsBox = useRef<HTMLDivElement>(null);
  useDialog(slotsBox, () => setOpen(false), { open, trap: phone });

  // 다른 기기로 옮기기: 진행 중인 일과 결과 안내 (where: 안내를 보여 줄 곳)
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean; where: 'cont' | 'slots' } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const exportSlot = async (n: number) => {
    const bundle = bundleOf(n);
    if (!bundle || busy) return;
    setBusy(true);
    try {
      const how = await deliverFile(await encodeSave(bundle), saveFileName(bundle));
      if (how !== 'cancel') setNotice({ where: 'slots', text: `${n}번 칸의 게임을 파일로 ${how === 'shared' ? '보냈습니다' : '내려받았습니다'}. 다른 기기의 표지에서 "이어하기 → 파일로 이어하기"로 여세요.` });
    } catch {
      setNotice({ where: 'slots', text: '저장 파일을 만들지 못했습니다. 다시 시도해 주세요.', bad: true });
    } finally {
      setBusy(false);
    }
  };
  const importFile = async (file: File | undefined) => {
    if (!file || busy) return;
    const full = '이 기기의 세이브 칸 3개가 모두 찼습니다. 저장 목록에서 칸 하나를 지운 뒤 다시 여세요.';
    if (!S.slots.some((s) => !s)) { setNotice({ where: 'cont', text: full, bad: true }); return; }
    setBusy(true);
    try {
      // 열리면 빈 칸에 저장하고 바로 그 게임으로 들어간다
      const bundle = await decodeSave(file);
      act('importSave', bundle, (slot) => {
        if (slot <= 0) setNotice({ where: 'cont', text: slot === 0 ? full : '이 브라우저의 저장 공간이 가득 차 열지 못했습니다.', bad: true });
      });
    } catch (e) {
      setNotice({ where: 'cont', text: (e as Error).message || '저장 파일을 열지 못했습니다.', bad: true });
    } finally {
      setBusy(false);
    }
  };

  // 휴대폰에서는 버튼 설명을 한 줄로 짧게 쓴다
  const lastSub = !last ? ''
    : !phone ? `${last.slot}번 칸 · ${last.team} · ${last.when}`
      : last.done ? `${last.team} · 캠페인 종료`
        : `${last.team} · ${last.when.split(' · ')[0]}${last.when.includes('경기 진행 중') ? ' · 경기 중' : ''}`;
  const newSub = !S.slot ? (phone ? '세이브 칸이 모두 찼습니다' : '세이브 칸이 모두 찼습니다 · 저장 목록에서 칸을 지워야 합니다')
    : !phone ? `학교를 골라 감독으로 부임합니다 · ${S.slot}번 칸에 저장`
      : last ? '' : '학교를 골라 감독으로 부임합니다';

  // 이어하기: 누르면 두 갈래(이 기기에서 / 파일로)를 펼친다
  const contMenu = (
    <>
      <button ref={(el) => { contRef.current = el; if (last) firstRef.current = el; }} className={`cover-item cont ${last ? 'main' : ''}`} style={last ? clubVars(last.team) : undefined}
        aria-expanded={cont} onClick={() => { setCont(!cont); setOpen(false); setNotice(null); }}>
        {last && <span className="ci-crest"><Crest name={last.team} size={38} /></span>}
        <b>이어하기</b>
        <span className="ci-sub">{last ? lastSub : '다른 기기에서 내보낸 게임 파일로 이어 합니다'}</span>
        {last && <span className="ci-go"><Icon name="next" /></span>}
      </button>
      {cont && (
        <div className="cover-subs" role="group" aria-label="이어하기" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); closeCont(); } }}>
          {last && (
            <button ref={contFirst} className="cover-item sub" onClick={() => act('load', last.slot)}>
              <b>{last.done ? '이 기기의 기록 보기' : '이 기기에서 이어하기'}</b>
              <span className="ci-sub">{phone ? lastSub : `${last.slot}번 칸 · ${last.team} · ${last.when}`}</span>
            </button>
          )}
          <button ref={last ? undefined : contFirst} className="cover-item sub" disabled={busy} onClick={() => fileRef.current?.click()}>
            <b>{busy ? '파일을 여는 중…' : '파일로 이어하기'}</b>
            <span className="ci-sub">{phone ? '다른 기기에서 내보낸 파일 열기' : '다른 기기에서 내보낸 게임 파일(.sdm)을 열어 이어 합니다'}</span>
          </button>
          <input ref={fileRef} type="file" accept={`${SAVE_EXT},.gz,.json,application/gzip,application/json`} hidden onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ''; }} />
          {notice?.where === 'cont' && <p className={`slot-notice ${notice.bad ? 'bad' : ''}`} role="status">{notice.text}</p>}
        </div>
      )}
    </>
  );

  return (
    <div className="cover">
      <div className="cover-art" aria-hidden="true" />

      <div className="cover-inner">
        <h1 className="cover-title"><span className="ct-logo">SLAM DUNK</span> <span className="ct-sub">BASKETBALL MANAGER</span></h1>

        <nav className="cover-menu" aria-label="시작 메뉴">
          {/* 이 기기에 게임이 없으면 이어하기는 새로 시작 아래로 내린다 (새 기기에서 파일로 이어 할 때만 쓴다) */}
          {last && contMenu}
          <button ref={last ? undefined : firstRef} className={`cover-item ${last ? '' : 'main'}`} onClick={() => act('newGame')}>
            <b>새로 시작</b>
            {newSub && <span className="ci-sub">{newSub}</span>}
            {!last && <span className="ci-go"><Icon name="next" /></span>}
          </button>
          {!last && contMenu}
          {saved > 0 && (
            <button className="cover-item" aria-expanded={open} onClick={() => { setOpen(!open); setCont(false); setPast(false); }}>
              {/* 불러오기만이 아니라 칸을 지우고 내보내는 곳이기도 해서 '저장 목록'이라 부른다 */}
              <b>저장 목록</b>
              <span className="ci-sub">{phone ? `${saved}/${SLOTS.length}칸 사용 · 내보내기` : `저장된 게임 ${saved}개 · 세이브 칸 ${SLOTS.length}개 · 불러오기·지우기·내보내기`}</span>
            </button>
          )}
          {S.history.length > 0 && (
            <button className="cover-item" aria-expanded={past} onClick={() => { setPast(!past); setOpen(false); setCont(false); }}>
              <b>감독 이력</b>
              <span className="ci-sub">커리어 {totals.careers}번 · 전국 우승 {totals.titles}번{totals.fired ? ` · 경질 ${totals.fired}번` : ''}</span>
            </button>
          )}
          {past && S.history.length > 0 && (
            <div className="cover-sheet" onClick={() => setPast(false)}>
              <div ref={pastBox} className="cover-slots" role={phone ? 'dialog' : 'group'} aria-modal={phone ? true : undefined} aria-label="감독 이력" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
                <div className="cover-sheet-h m-only">
                  <b>감독 이력</b>
                  <button className="btn ghost small" onClick={() => setPast(false)}>닫기</button>
                </div>
                {rankHistory(S.history).map((r, i) => <HistoryCard key={r.id} r={r} rank={i + 1} />)}
                <p className="slot-hint"><b>끝난 커리어</b>임기를 마치거나 경질되면 여기에 남습니다. 세이브 칸을 지우거나 새로 시작해도 지워지지 않습니다. 순위는 전국 우승 → 전국 진출 → 현 예선 1위 순입니다.</p>
              </div>
            </div>
          )}
          {open && saved > 0 && (
            // 넓은 화면에서는 메뉴 아래에 펼치고, 휴대폰에서는 아래에서 올라오는 창으로 띄운다
            <div className="cover-sheet" onClick={() => setOpen(false)}>
              <div ref={slotsBox} className="cover-slots" role={phone ? 'dialog' : 'group'} aria-modal={phone ? true : undefined} aria-label="저장 목록" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
                <div className="cover-sheet-h m-only">
                  <b>저장 목록</b>
                  <button className="btn ghost small" onClick={() => setOpen(false)}>닫기</button>
                </div>
                {SLOTS.map((n, i) => {
                  const s = S.slots[i];
                  return s ? (
                    <div key={n} className="slot" style={clubVars(s.team)}>
                      <Crest name={s.team} size={34} />
                      <div className="slot-body"><small>{n}번 칸</small><b>{s.team}</b><span>{s.when}</span></div>
                      <div className="slot-acts">
                        <button className="btn primary small" onClick={() => act('load', n)}>{s.done ? '기록 보기' : '이어 하기'}</button>
                        <button className="btn small" disabled={busy} onClick={() => exportSlot(n)} title="이 게임을 파일로 저장해 다른 기기로 옮깁니다">내보내기</button>
                        <button className="btn ghost small" onClick={() => act('deleteSlot', n)}>지우기</button>
                      </div>
                    </div>
                  ) : (
                    <div key={n} className="slot empty"><div className="slot-body"><small>{n}번 칸</small><b>빈 칸</b><span>새로 시작하거나 파일로 이어 하면 여기에 저장됩니다</span></div></div>
                  );
                })}
                <p className="slot-hint"><b>다른 기기에서 이어 하려면</b> 내보내기로 만든 파일을 카카오톡·메일·드라이브 등으로 보낸 뒤, 그 기기의 표지에서 이어하기 → 파일로 이어하기를 누르세요.</p>
                {notice?.where === 'slots' && <p className={`slot-notice ${notice.bad ? 'bad' : ''}`} role="status">{notice.text}</p>}
              </div>
            </div>
          )}
        </nav>

        <footer className="cover-foot">
          <span className="hide-phone">Tab으로 고르고 Enter로 결정 · </span>게임은 이 브라우저에 자동으로 저장됩니다 · <button type="button" className="cover-link" aria-haspopup="dialog" onClick={() => setFeedback(true)}>의견·버그 보내기</button>
        </footer>
      </div>
      {feedback && <FeedbackModal context={[['화면', '표지'], ['저장된 게임', `${saved}개`]]} onClose={() => setFeedback(false)} />}
    </div>
  );
}
