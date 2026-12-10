// 표지: 게임을 켜면 가장 먼저 보이는 화면. 이어하기, 새로 시작, 불러오기를 고른다.
// "다른 기기로 옮기기"에서는 세이브 칸을 파일로 내보내고, 다른 기기에서 내보낸 파일을 빈 칸으로 불러온다 (src/state/transfer.ts).
// 배경은 public/cover.webp 한 장이다. 넓은 화면에서는 그림 속 제목을 그대로 쓰고 글자 제목은 숨긴다.
// 세로 화면에서는 그림을 감독 쪽으로 잘라 화면을 채우므로 그림 속 제목이 빠진다. 그때는 글자 제목을 보여 주고 버튼을 아래쪽에 모은다.
import { useEffect, useRef, useState } from 'react';
import { SLOTS, bundleOf } from '@/state/useGame';
import { SAVE_EXT, decodeSave, deliverFile, encodeSave, saveFileName } from '@/state/transfer';
import type { Act, GameState } from '@/state/useGame';
import { Crest, Icon, clubVars, usePhone } from '@/components/shared/ui';
import { useDialog } from '@/components/shared/dialog';
import FeedbackModal from '@/components/layout/FeedbackModal';

export default function TitleView({ S, act }: { S: GameState; act: Act }) {
  const phone = usePhone();
  const last = S.lastSlot ? S.slots[S.lastSlot - 1] : null;
  const saved = S.slots.filter(Boolean).length;
  // 메뉴 아래에 펼친 창: 저장 목록(이어 하기·지우기) 또는 다른 기기로 옮기기(내보내기·불러오기)
  const [panel, setPanel] = useState<'slots' | 'move' | null>(null);
  const toggle = (p: 'slots' | 'move') => setPanel(panel === p ? null : p);
  const [feedback, setFeedback] = useState(false); // 의견·버그 보내기 창
  // 켜자마자 엔터로 바로 고를 수 있게 첫 메뉴에 초점을 둔다 (키보드가 없는 휴대폰에서는 두지 않는다)
  const firstRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!phone) firstRef.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 세이브 칸 창은 Esc로도 닫는다. 휴대폰에서는 화면을 덮는 창이라 Tab을 안에 가둔다 (넓은 화면에서는 메뉴 아래에 펼쳐질 뿐이다)
  const slotsBox = useRef<HTMLDivElement>(null);
  useDialog(slotsBox, () => setPanel(null), { open: panel !== null, trap: phone });

  // 다른 기기로 옮기기: 진행 중인 일과 결과 안내
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const exportSlot = async (n: number) => {
    const bundle = bundleOf(n);
    if (!bundle || busy) return;
    setBusy(true);
    try {
      const how = await deliverFile(await encodeSave(bundle), saveFileName(bundle));
      if (how !== 'cancel') setNotice({ text: `${n}번 칸의 게임을 파일로 ${how === 'shared' ? '보냈습니다' : '내려받았습니다'}. 다른 기기의 표지에서 "다른 기기로 옮기기 → 파일에서 불러오기"로 여세요.` });
    } catch {
      setNotice({ text: '저장 파일을 만들지 못했습니다. 다시 시도해 주세요.', bad: true });
    } finally {
      setBusy(false);
    }
  };
  const importFile = async (file: File | undefined) => {
    if (!file || busy) return;
    if (!S.slots.some((s) => !s)) { setNotice({ text: '빈 세이브 칸이 없습니다. 칸 하나를 지운 뒤 다시 불러오세요.', bad: true }); return; }
    setBusy(true);
    try {
      const bundle = await decodeSave(file);
      act('importSave', bundle, (slot) => setNotice(
        slot > 0 ? { text: `${slot}번 칸에 불러왔습니다: ${bundle.career.teams[bundle.career.userTeamId].name}. 맨 위의 "이어하기"로 계속하세요.` }
          : { text: slot === 0 ? '빈 세이브 칸이 없습니다. 칸 하나를 지운 뒤 다시 불러오세요.' : '이 브라우저의 저장 공간이 가득 차 불러오지 못했습니다.', bad: true },
      ));
    } catch (e) {
      setNotice({ text: (e as Error).message || '저장 파일을 열지 못했습니다.', bad: true });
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

  return (
    <div className="cover">
      <div className="cover-art" aria-hidden="true" />

      <div className="cover-inner">
        <h1 className="cover-title"><span className="ct-logo">SLAM DUNK</span> <span className="ct-sub">BASKETBALL MANAGER</span></h1>

        <nav className="cover-menu" aria-label="시작 메뉴">
          {last && (
            <button ref={firstRef} className="cover-item main" style={clubVars(last.team)} onClick={() => act('load', last.slot)}>
              <span className="ci-crest"><Crest name={last.team} size={38} /></span>
              <b>{last.done ? '기록 보기' : '이어하기'}</b>
              <span className="ci-sub">{lastSub}</span>
              <span className="ci-go"><Icon name="next" /></span>
            </button>
          )}
          <button ref={last ? undefined : firstRef} className={`cover-item ${last ? '' : 'main'}`} onClick={() => act('newGame')}>
            <b>새로 시작</b>
            {newSub && <span className="ci-sub">{newSub}</span>}
            {!last && <span className="ci-go"><Icon name="next" /></span>}
          </button>
          {saved > 0 && (
            <button className="cover-item" aria-expanded={panel === 'slots'} onClick={() => toggle('slots')}>
              {/* 불러오기만이 아니라 칸을 지우는 곳이기도 해서 '저장 목록'이라 부른다 */}
              <b>저장 목록</b>
              <span className="ci-sub">{phone ? `${saved}/${SLOTS.length}칸 사용` : `저장된 게임 ${saved}개 · 세이브 칸 ${SLOTS.length}개 · 불러오기와 지우기`}</span>
            </button>
          )}
          {/* 저장된 게임이 없어도 보인다: 새 기기에서 다른 기기의 게임을 불러오는 곳이다 */}
          <button className="cover-item" aria-expanded={panel === 'move'} onClick={() => toggle('move')}>
            <b>다른 기기로 옮기기</b>
            <span className="ci-sub">{saved === 0 ? '다른 기기에서 내보낸 게임 파일 불러오기' : phone ? '게임 파일 내보내기 · 불러오기' : '게임을 파일로 내보내거나, 다른 기기에서 내보낸 파일을 불러옵니다'}</span>
          </button>
          {panel && (
            // 넓은 화면에서는 메뉴 아래에 펼치고, 휴대폰에서는 아래에서 올라오는 창으로 띄운다
            <div className="cover-sheet" onClick={() => setPanel(null)}>
              <div ref={slotsBox} className="cover-slots" role={phone ? 'dialog' : 'group'} aria-modal={phone ? true : undefined} aria-label={panel === 'slots' ? '저장 목록' : '다른 기기로 옮기기'} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
                <div className="cover-sheet-h m-only">
                  <b>{panel === 'slots' ? '저장 목록' : '다른 기기로 옮기기'}</b>
                  <button className="btn ghost small" onClick={() => setPanel(null)}>닫기</button>
                </div>
                {panel === 'slots' ? SLOTS.map((n, i) => {
                  const s = S.slots[i];
                  return s ? (
                    <div key={n} className="slot" style={clubVars(s.team)}>
                      <Crest name={s.team} size={34} />
                      <div className="slot-body"><small>{n}번 칸</small><b>{s.team}</b><span>{s.when}</span></div>
                      <div className="slot-acts">
                        <button className="btn primary small" onClick={() => act('load', n)}>{s.done ? '기록 보기' : '이어 하기'}</button>
                        <button className="btn ghost small" onClick={() => act('deleteSlot', n)}>지우기</button>
                      </div>
                    </div>
                  ) : (
                    <div key={n} className="slot empty"><div className="slot-body"><small>{n}번 칸</small><b>빈 칸</b><span>새로 시작하거나 파일을 불러오면 여기에 저장됩니다</span></div></div>
                  );
                }) : (
                  <>
                    <p className="move-step"><b>1. 내보내기</b> 옮길 게임을 파일로 만들어 카카오톡·메일·드라이브 등으로 다른 기기에 보냅니다.</p>
                    {saved === 0 && <p className="move-empty">이 기기에는 저장된 게임이 없습니다.</p>}
                    {SLOTS.map((n, i) => {
                      const s = S.slots[i];
                      return s && (
                        <div key={n} className="slot" style={clubVars(s.team)}>
                          <Crest name={s.team} size={34} />
                          <div className="slot-body"><small>{n}번 칸</small><b>{s.team}</b><span>{s.when}</span></div>
                          <div className="slot-acts">
                            <button className="btn primary small" disabled={busy} onClick={() => exportSlot(n)}>내보내기</button>
                          </div>
                        </div>
                      );
                    })}
                    <p className="move-step"><b>2. 불러오기</b> 다른 기기에서 받은 파일을 고르면 이 기기의 빈 세이브 칸에 들어갑니다{S.slots.some((x) => !x) ? "." : ". 지금은 빈 칸이 없으니 저장 목록에서 칸 하나를 먼저 지우세요."}</p>
                    <div className="slot-transfer">
                      <button className="btn small" disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? '처리하는 중…' : '파일에서 불러오기'}</button>
                      <input ref={fileRef} type="file" accept={`${SAVE_EXT},.gz,.json,application/gzip,application/json`} hidden onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ''; }} />
                    </div>
                  </>
                )}
                {notice && <p className={`slot-notice ${notice.bad ? 'bad' : ''}`} role="status">{notice.text}</p>}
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
