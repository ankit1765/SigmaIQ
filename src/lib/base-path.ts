/**
 * The URL prefix the app is served under, for example "/my-app".
 * Empty by default (local development and the Netlify site root). Set NEXT_PUBLIC_BASE_PATH at build time.
 * Next.js adds it to pages, links and assets; plain fetch() calls and stored image paths need it added by hand.
 */
export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/+$/, "");

/** Prefixes a root-relative path ("/api/users") with the base path. Other URLs are returned unchanged. */
export function withBase(path: string): string {
  return BASE_PATH && path.startsWith("/") && !path.startsWith("//") && !path.startsWith(`${BASE_PATH}/`) ? `${BASE_PATH}${path}` : path;
}

export const withBasePhotos = (urls: string[]) => urls.map(withBase);
