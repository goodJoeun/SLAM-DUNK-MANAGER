import { pageMetadata, siteName } from '../site';
import styles from './about.module.css';

export const metadata = pageMetadata(
  '/about',
  `게임 소개와 첫 경기 가이드 | ${siteName}`,
  '북산고와 능남고 중 어느 학교를 맡을까요? 슬램덩크 매니저에서 감독으로 부임할 학교를 고르고, 훈련과 선발을 정하고, 첫 경기를 지휘하는 방법을 알아보세요.',
);

export default function AboutPage() {
  return (
    <main className={styles.guide}>
      <header className={styles.hero}>
        <div className={styles.inner}>
          <h1>{siteName}</h1>
          <p>북산고의 감독이라면 마지막 공격을 누구에게 맡길까요?</p>
          <p>한 학교를 5년간 이끌며 전국 우승에 도전하는 농구 시뮬레이션 게임입니다.</p>
          <a className={styles.play} href="/">게임 하러 가기</a>
        </div>
      </header>

      <article className={styles.inner} aria-label="게임 소개와 첫 경기 가이드">
        <section>
          <h2>어떤 슬램덩크 게임인가요?</h2>
          <div>
            <p>원작에서 3학년이던 선수들이 막 입학한 해에 고교 농구부 감독으로 부임합니다. 3년 차에 원작의 시즌을 맞고, 5년 차에는 당시 1학년이었던 선수들이 마지막 윈터컵에 도전합니다.</p>
            <p>매년 졸업생이 떠나고 신입생이 들어옵니다. 올여름 예선을 주전에게 맡길지, 내년에 골밑을 책임질 1학년에게 일찍부터 출전 기회를 줄지 결정해 보세요.</p>
          </div>
        </section>
        <section>
          <h2>‘FM 농구버전’을 찾고 있다면?</h2>
          <div>
            <p>풋볼 매니저(FM)에서 상대에 따라 선발과 전술을 바꾸는 재미를 느꼈다면, 이번에는 코트에 나설 다섯 명을 골라 보세요. 슛과 패스는 선수들이 하고, 감독은 벤치에서 경기 속도와 수비 방식, 교체 시점을 정합니다.</p>
            <p>예를 들어 상대가 골밑을 단단히 지키면 슈터를 투입하고 외곽 공격 비중을 높여 보세요. 상대 에이스 한 명에게 계속 실점한다면 그 선수에게 집중 마크를 붙일 수 있습니다.</p>
          </div>
        </section>
        <section>
          <h2>첫 경기까지 무엇을 준비할까요?</h2>
          <div>
            <ol className={styles.steps}>
              <li>
                <h3>학교 선택</h3>
                <p>시작 화면에서 <strong>새로 시작</strong>을 누르세요. 가나가와현에서 북산고, 능남고, 해남대부속고의 로고를 눌러 올해 목표와 주축 선수 중 3학년 수를 비교해 보세요. 졸업 후 전력이 얼마나 달라질지 가늠할 수 있습니다.</p>
              </li>
              <li>
                <h3>선수 육성</h3>
                <p>리바운드가 약한 팀은 골밑 훈련을, 실책이 잦은 팀은 볼 핸들링·패스 훈련을 해 보세요. 훈련 강도를 높이면 성장이 빨라지지만 부상 위험도 커집니다. 경기 전에는 선수들의 컨디션을 확인하세요.</p>
              </li>
              <li>
                <h3>경기 지휘</h3>
                <p>선발과 벤치 모두 체력이 좋다면 속공을 시도해 보세요. 후반에 주전이 지치고 실책이 늘면 작전 타임을 불러 공격 속도를 낮추고, 지친 선수는 교체하세요.</p>
              </li>
            </ol>
          </div>
        </section>
        <section>
          <h2>다른 기기에서도 이어 할 수 있나요?</h2>
          <div>
            <p>진행 상황은 플레이한 브라우저에 자동 저장됩니다. 다른 기기로 옮기려면 시작 화면의 <strong>저장 목록</strong>에서 게임을 파일로 내보내세요. 새 기기에서 <strong>이어하기 → 파일로 이어하기</strong>를 누르고 그 파일을 열면 됩니다.</p>
            <a className={styles.play} href="/">게임 시작 화면으로</a>
          </div>
        </section>
      </article>
    </main>
  );
}
