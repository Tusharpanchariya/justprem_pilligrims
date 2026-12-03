const configuredBasePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
const basePath = configuredBasePath.replace(/\/$/, '');

/** Prefix public assets with the Next.js deployment subpath when one is set. */
export function withBasePath(src: string): string {
  if (!src.startsWith('/') || src.startsWith('//') || !basePath) return src;
  if (src === basePath || src.startsWith(`${basePath}/`)) return src;
  return `${basePath}${src}`;
}

/** Use an optimized local WebP variant when a matching source asset exists. */
export function webpAssetPath(src: string): string {
  if (/^https?:\/\//i.test(src)) return src;
  return withBasePath(src.replace(/\.(jpe?g|png|avif)$/i, '.webp'));
}
