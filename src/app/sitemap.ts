import type { MetadataRoute } from 'next';
import { siteUrl } from './site';

export default function sitemap(): MetadataRoute.Sitemap {
  // 학교 선택과 경기 화면은 별도 URL이 없는 브라우저 내부 상태다.
  return siteUrl ? [{ url: siteUrl.href }, { url: new URL('/about', siteUrl).href }] : [];
}
