import { ComposedIndexError } from 'storybook/internal/manager-errors';
import type { API_ComposedRef, StoryIndex } from 'storybook/internal/types';

const REF_TIMEOUT_MS = 15_000;
const MODERN_INDEX_TIMEOUT_MS = 10_000;
const METADATA_TIMEOUT_MS = 2_000;

export type Source = Pick<API_ComposedRef, 'id' | 'url' | 'version' | 'type' | 'versions'>;
type Metadata = Pick<API_ComposedRef, 'versions' | 'sourceUrl'>;
type Failure = { kind: 'failed'; error: Error };
type Denial = { kind: 'denied'; status: number; error: Error };
type Login = { kind: 'login'; loginUrl: string; versions?: Metadata['versions'] };
export type AccessDenied = Denial | Login;
type Result<T> = { kind: 'loaded'; data: T; responseUrl: string } | AccessDenied | Failure;

export function failed(error: unknown): Failure {
  return {
    kind: 'failed',
    error: error instanceof Error ? error : new ComposedIndexError(String(error)),
  };
}

export type IndexResult =
  | Failure
  | (Exclude<Result<StoryIndex>, Failure> & {
      metadata: Promise<Result<Metadata>>;
      priorDenial?: AccessDenied;
    });

function readVersions(input: unknown): Metadata['versions'] {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  return Object.fromEntries(
    Object.entries(input).filter((entry): entry is [string, string] => {
      const url = entry[1];
      if (typeof url !== 'string' || !url.trim()) return false;
      try {
        const parsed = new URL(url, location.href);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    })
  );
}

interface UrlParseResult {
  url: string;
  authorization: string | undefined;
}

export const parseUrl = (url: string): UrlParseResult => {
  const credentialsRegex = /https?:\/\/(.+:.+)@/;
  const [, credentials] = url.match(credentialsRegex) || [];

  return {
    url: credentials ? url.replace(`${credentials}@`, '') : url,
    authorization: credentials,
  };
};

export async function fetchIndex(
  source: Source,
  parsed: UrlParseResult,
  cancelled: AbortSignal,
  revalidate: boolean
): Promise<IndexResult> {
  if (!parsed.url) return failed(new ComposedIndexError('Missing ref URL'));
  const signal = AbortSignal.any([cancelled, AbortSignal.timeout(REF_TIMEOUT_MS)]);
  const modernSignal = AbortSignal.any([signal, AbortSignal.timeout(MODERN_INDEX_TIMEOUT_MS)]);
  const query = source.version ? `?version=${source.version}` : '';
  const headers: HeadersInit = { Accept: 'application/json' };
  if (parsed.authorization) {
    headers.Authorization = `Basic ${btoa(parsed.authorization)}`;
  }

  const defaultCredentials: RequestCredentials =
    source.type === 'server-checked' ? 'omit' : 'include';
  async function request<T>(
    file: 'index' | 'stories' | 'metadata',
    refresh: boolean,
    credentials: RequestCredentials = defaultCredentials
  ): Promise<Result<T>> {
    try {
      const response = await fetch(`${parsed.url}/${file}.json${query}`, {
        headers,
        signal:
          file === 'metadata'
            ? AbortSignal.any([signal, AbortSignal.timeout(METADATA_TIMEOUT_MS)])
            : file === 'index'
              ? modernSignal
              : signal,
        credentials,
        ...(refresh && { cache: 'no-cache' }),
      });
      const { status } = response;
      if (!response.ok) {
        const error = new ComposedIndexError(`Unexpected response: ${status}`);
        if (status !== 401 && status !== 403) return failed(error);
        try {
          const { loginUrl, versions } = await response.json();
          if (loginUrl) return { kind: 'login', loginUrl, versions: readVersions(versions) };
        } catch {
          // Keep the HTTP denial even when there is no JSON body.
        }
        return { kind: 'denied', status, error };
      }
      const json = await response.json();
      if (json.loginUrl)
        return { kind: 'login', loginUrl: json.loginUrl, versions: readVersions(json.versions) };
      if (file === 'metadata') json.versions = readVersions(json.versions);
      if (file !== 'metadata' && !json.entries && !json.stories)
        return failed(new ComposedIndexError('Missing story index'));
      return { kind: 'loaded', data: json, responseUrl: response.url };
    } catch (error) {
      return failed(error);
    }
  }

  async function requestIndex(
    file: 'index' | 'stories',
    refresh: boolean,
    credentials: RequestCredentials = defaultCredentials
  ) {
    const result = await request<StoryIndex>(file, refresh, credentials);
    if (
      credentials === 'omit' &&
      !signal.aborted &&
      (result.kind === 'denied' || result.kind === 'login')
    ) {
      // The server checks iframe.html, which may be public even when the index needs cookies.
      const authenticated = await request<StoryIndex>(file, true, 'include');
      if (result.kind === 'login' && authenticated.kind === 'denied') {
        return { result, credentials, tryLegacyWithCookies: authenticated.status === 403 };
      }
      if (authenticated.kind !== 'failed') {
        return { result: authenticated, credentials: 'include' as const };
      }
    }
    return { result, credentials };
  }

  const modern = await requestIndex('index', revalidate);
  let { result, credentials } = modern;
  // A bare 403 can mean a missing index. Keep any sign-in link until a legacy index proves usable.
  const priorDenial =
    (result.kind === 'denied' && result.status === 403) ||
    (result.kind === 'login' && modern.tryLegacyWithCookies)
      ? result
      : undefined;
  if (!signal.aborted && (result.kind === 'failed' || priorDenial)) {
    const legacy = await requestIndex(
      'stories',
      !!priorDenial || revalidate,
      modern.tryLegacyWithCookies ? 'include' : defaultCredentials
    );
    if (
      legacy.result.kind !== 'failed' &&
      !(result.kind === 'login' && legacy.result.kind === 'denied')
    ) {
      result = legacy.result;
      credentials = legacy.credentials;
    }
  }
  if (result.kind === 'failed') return result;
  const metadata = request<Metadata>('metadata', true, credentials);
  return { ...result, metadata, priorDenial };
}
