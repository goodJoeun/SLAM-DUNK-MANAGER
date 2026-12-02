/** @type {import('next').NextConfig} */

// public/ 의 그림은 Next.js 기본값(max-age=0)이면 다시 접속할 때마다 그림마다 서버에 '바뀌었나?'를 묻는다.
// Vercel 무료 요금제는 이 확인도 요청 횟수(월 100만 번)로 세므로, 브라우저가 7일 동안은 묻지 않고 쓰게 한다.
// 7일이 지나면 일단 가진 그림을 보여 주고 뒤에서 새로 받아 온다(stale-while-revalidate).
// 파일 이름은 그대로 두고 그림만 바꾸면, 이미 받아 간 사람에게는 최대 7일 동안 옛 그림이 보인다.
const IMAGE_CACHE = 'public, max-age=604800, stale-while-revalidate=2592000';

const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return ['/portraits/:file*', '/crests/:file*', '/cover.webp'].map((source) => ({
      source,
      headers: [{ key: 'Cache-Control', value: IMAGE_CACHE }],
    }));
  },
};

export default nextConfig;
