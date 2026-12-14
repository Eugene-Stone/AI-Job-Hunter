const PLACEHOLDER_HOSTS = new Set([
  'djinni.co',
  'jobs.dou.ua',
  'robota.ua',
  'www.work.ua',
  'work.ua',
]);

/** Стартовый источник — домашняя страница площадки без поисковых фильтров. */
export function isPlaceholderSourceUrl(searchUrl: string): boolean {
  try {
    const url = new URL(searchUrl);
    return (
      PLACEHOLDER_HOSTS.has(url.hostname.toLowerCase()) &&
      (url.pathname === '/' || url.pathname === '') &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
}
