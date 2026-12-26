export const buildNavigationUrl = (
  path: string,
  queryParams: Record<string, string | null | undefined> = {}
): string => {
  const params = Object.entries(queryParams)
    .filter(([k, v]) => k !== 'path' && v !== null && v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => {
      // Args and globals have their own serialized syntax. Ordinary values have already
      // been decoded by queryFromLocation and need their URL delimiters escaped again.
      const value =
        k === 'args' || k === 'globals' ? v : String(v).replace(/[%&#+]/g, encodeURIComponent);
      return `${k}=${value}`;
    });
  return [path, ...params].join('&');
};
