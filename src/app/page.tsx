import type { Metadata } from 'next';
import GameLoader from '@/components/GameLoader';
import { canIndex, cover, description, pageMetadata, siteName, siteUrl, title } from './site';

const google = '5WzgJM0x5WExz0OONzkTeSYiFhCr7du_JBcFtF7I94I';
const naver = '4ba5f3866d4e577be18f80a1ee516297196e22b4';

function verificationTokens(primary: string, additional?: string) {
  const value = additional?.trim();
  return value && value !== primary ? [primary, value] : primary;
}

export const metadata: Metadata = {
  ...pageMetadata('/', title, description),
  verification: canIndex ? {
    google: verificationTokens(google, process.env.GOOGLE_SITE_VERIFICATION),
    other: { 'naver-site-verification': verificationTokens(naver, process.env.NAVER_SITE_VERIFICATION) },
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
