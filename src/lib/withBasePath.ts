/**
 * Prefixes a root-relative path to a file in /public with the deployment base path
 * (e.g. "/lanka-offers"). next/link and next/router add the base path themselves;
 * use this only for raw asset URLs such as the manifest, icons or the service worker.
 */
export const BASE_PATH: string = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export function withBasePath(path: string, basePath: string = BASE_PATH): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith("//")) return path;
  const normalisedBase = basePath === "/" ? "" : basePath.replace(/\/+$/, "");
  const normalisedPath = path.startsWith("/") ? path : `/${path}`;
  return `${normalisedBase}${normalisedPath}`;
}
