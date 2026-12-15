import type { Metadata } from 'next';
import GameLoader from '@/components/GameLoader';
import { canIndex, description, siteName, siteUrl, title } from './site';

const cover = siteUrl && new URL('/cover.webp', siteUrl).href;
const google = '5WzgJM0x5WExz0OONzkTeSYiFhCr7du_JBcFtF7I94I';
const additionalGoogle = process.env.GOOGLE_SITE_VERIFICATION?.trim();
const naver = process.env.NAVER_SITE_VERIFICATION?.trim();

export const metadata: Metadata = {
  title,
  description,
  alternates: siteUrl && { canonical: siteUrl },
  robots: { index: canIndex, follow: canIndex },
  verification: canIndex ? {
    google: additionalGoogle && additionalGoogle !== google ? [google, additionalGoogle] : google,
    other: naver ? { 'naver-site-verification': naver } : undefined,
  } : undefined,
  openGraph: {
    type: 'website', locale: 'ko_KR', siteName, title, description, url: siteUrl,
    images: cover ? [{ url: cover, width: 1672, height: 941, alt: `${siteName} 게임 표지` }] : undefined,
  },
  twitter: { card: 'summary_large_image', title, description, images: cover },
};

const structuredData = siteUrl && {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: siteName,
  alternateName: 'SLAM DUNK BASKETBALL MANAGER',
  url: siteUrl.href,
  inLanguage: 'ko',
  mainEntity: {
    '@type': 'VideoGame',
    name: siteName,
    description,
    url: siteUrl.href,
    image: cover,
    genre: '농구 감독 시뮬레이션',
    gamePlatform: 'Web browser',
    inLanguage: 'ko',
  },
};

export default function Page() {
  return (
    <>
      {structuredData && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }} />
      )}
      <GameLoader />
    </>
  );
}
