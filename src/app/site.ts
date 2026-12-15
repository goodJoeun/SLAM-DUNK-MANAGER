import type { Metadata } from 'next';

// VERCEL_URL은 배포마다 바뀐다. 미리보기에서도 대표 주소는 항상 운영 도메인을 쓴다.
const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const siteUrl = domain ? new URL(`https://${domain}/`) : undefined;
export const canIndex = !!siteUrl && process.env.VERCEL_ENV === 'production';

export const siteName = '슬램덩크 매니저';
export const title = `${siteName} | 농구 시뮬레이션 게임`;
export const description = '슬램덩크 매니저는 브라우저에서 즐기는 고교 농구 감독 시뮬레이션 게임입니다. 5시즌 동안 선수를 키우고, 경기 중 전술과 라인업을 바꿔 전국 우승에 도전하세요.';
export const cover = siteUrl && new URL('/cover.webp', siteUrl).href;

export function pageMetadata(path: string, title: string, description: string): Metadata {
  const url = siteUrl && new URL(path, siteUrl);
  return {
    title,
    description,
    alternates: url && { canonical: url },
    robots: { index: canIndex, follow: canIndex },
    openGraph: {
      type: 'website', locale: 'ko_KR', siteName, title, description, url,
      images: cover ? [{ url: cover, width: 1672, height: 941, alt: `${siteName} 게임 표지` }] : undefined,
    },
    twitter: { card: 'summary_large_image', title, description, images: cover },
  };
}
