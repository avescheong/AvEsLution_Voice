/**
 * Resolves a public asset URL against Vite's configured `BASE_URL` so static
 * files in `public/` load properly both at root (`/`) and on subpath hosts
 * like GitHub Pages (`/AvEsLution_Voice/`).
 */
export function resolvePublicAssetUrl(assetPath: string, baseOverride?: string): string {
  if (/^(https?:|data:|blob:)/i.test(assetPath)) {
    return assetPath;
  }

  let base = baseOverride;
  if (base === undefined) {
    try {
      const metaEnv = (import.meta as unknown as { env?: { BASE_URL?: string } })?.env;
      base = metaEnv?.BASE_URL ?? '/';
    } catch {
      base = '/';
    }
  }

  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const normalizedAsset = assetPath.replace(/^\/+/, '');
  return `${normalizedBase}${normalizedAsset}`;
}
