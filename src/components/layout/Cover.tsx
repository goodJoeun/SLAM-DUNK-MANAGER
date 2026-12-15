import type { ReactNode } from 'react';

// 저장 기록을 읽기 전에도 제목과 게임 소개는 첫 HTML에 담는다.
export default function Cover({ children, onFeedback }: { children?: ReactNode; onFeedback?: () => void }) {
  return (
    <main className="cover">
      <div className="cover-art" aria-hidden="true" />
      <div className="cover-inner">
        <h1 className="cover-title" lang="en"><span className="ct-logo">SLAM DUNK</span> <span className="ct-sub">BASKETBALL MANAGER</span></h1>
        {children ?? (
          <div className="cover-menu cover-loading" data-nosnippet="">
            <span role="status">게임을 불러오는 중…</span>
            <noscript>게임을 시작하려면 브라우저에서 자바스크립트를 켜 주세요.</noscript>
          </div>
        )}
        <footer className="cover-foot">
          <p className="cover-intro"><strong>슬램덩크 매니저</strong>에서 고교 농구팀의 감독이 되어 선수를 키우고 전국 우승에 도전하세요.</p>
          <span className="cover-help" data-nosnippet="">
            <span className="hide-phone">Tab으로 고르고 Enter로 결정 · </span>이 브라우저에 자동 저장 ·{' '}
          </span>
          <a className="cover-link cover-about" href="/about">게임 소개</a>
          {onFeedback && <span className="cover-help" data-nosnippet=""> · <button type="button" className="cover-link" aria-haspopup="dialog" onClick={onFeedback}>의견·버그 보내기</button></span>}
        </footer>
      </div>
    </main>
  );
}
