import type { Metadata } from 'next';
import GameLoader from '@/components/GameLoader';
import { canIndex, cover, description, pageMetadata, siteName, siteUrl, title } from './site';

const google = '5WzgJM0x5WExz0OONzkTeSYiFhCr7du_JBcFtF7I94I';
const additionalGoogle = process.env.GOOGLE_SITE_VERIFICATION?.trim();
const naver = process.env.NAVER_SITE_VERIFICATION?.trim();

export const metadata: Metadata = {
  ...pageMetadata('/', title, description),
  verification: canIndex ? {
    google: additionalGoogle && additionalGoogle !== google ? [google, additionalGoogle] : google,
    other: naver ? { 'naver-site-verification': naver } : undefined,
  } : undefined,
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
