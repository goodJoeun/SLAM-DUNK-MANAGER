import type { MetadataRoute } from 'next';
import { canIndex, siteUrl } from './site';

export default function robots(): MetadataRoute.Robots {
  return {
    // 미리보기에서도 검색로봇이 페이지의 noindex를 읽을 수 있게 한다.
    rules: { userAgent: '*', allow: '/' },
    sitemap: canIndex ? new URL('/sitemap.xml', siteUrl).href : undefined,
  };
}
