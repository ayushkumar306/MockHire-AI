export const DEFAULT_API_URL = 'https://mockhire-ai-d2ga.onrender.com';

/**
 * Normalizes VITE_API_URL with production Render fallback and strips trailing slashes.
 */
export function getApiBaseUrl(rawUrl = import.meta.env.VITE_API_URL) {
  return (rawUrl || DEFAULT_API_URL).trim().replace(/\/+$/, '');
}

export function buildApiUrl(path, rawUrl) {
  const base = getApiBaseUrl(rawUrl);
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}
