// subset-font 에는 타입 정의가 없어, font.ts 가 쓰는 부분만 적어 둔다
declare module 'subset-font' {
  export default function subsetFont(
    font: Uint8Array,
    text: string,
    options?: { targetFormat?: 'woff2' | 'woff' | 'sfnt'; keepFeatures?: string[] },
  ): Promise<Buffer>;
}
