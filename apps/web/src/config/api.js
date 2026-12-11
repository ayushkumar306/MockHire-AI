/**
 * Normalizes VITE_API_URL (stripping trailing slashes) with empty-string fallback for local dev.
 */
export function getApiBaseUrl(rawUrl = import.meta.env.VITE_API_URL) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return '';
  }
  return rawUrl.trim().replace(/\/+$/, '');
}

export function buildApiUrl(path, rawUrl) {
  const base = getApiBaseUrl(rawUrl);
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}
