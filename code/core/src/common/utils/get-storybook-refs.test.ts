import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkRef, checkRefs, getUncheckedRefs } from './get-storybook-refs.ts';

// getAutoRefs walks upward from configDir looking for a package manifest to auto-discover refs
// from. Pin it to nothing so the test cannot pick up refs from the host filesystem.
vi.mock('empathic/package', () => ({ up: () => undefined }));

describe('checkRef', () => {
  type Answer = (signal: AbortSignal) => Promise<Response>;
  // How the ref answers the plain request and the request for JSON; tests replace these.
  let answerPlain: Answer;
  let answerJson: Answer;
  // Fake timers do not drive `AbortSignal.timeout`, so its signal is stubbed and aborted by hand.
  let timeout: AbortController;

  const hang: Answer = (signal) =>
    new Promise((_resolve, reject) =>
      signal.addEventListener('abort', () => reject(signal.reason))
    );
  const timeOut = () => timeout.abort(new DOMException('timed out', 'TimeoutError'));

  beforeEach(() => {
    answerPlain = async () => new Response('<html>Storybook</html>');
    answerJson = async () => Response.json({});
    timeout = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      const asksForJson = new Headers(init?.headers).get('Accept') === 'application/json';
      return (asksForJson ? answerJson : answerPlain)(init!.signal!);
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('returns true when both requests answer 200', async () => {
    expect(await checkRef('https://chromatic.com')).toBe(true);
  });

  it('returns false when the ref answers 401', async () => {
    answerPlain = answerJson = async () => new Response('no', { status: 401 });
    expect(await checkRef('https://chromatic.com')).toBe(false);
  });

  it('returns false when the JSON answer has a loginUrl', async () => {
    answerJson = async () => Response.json({ loginUrl: 'https://chromatic.com/login' });
    expect(await checkRef('https://chromatic.com')).toBe(false);
  });

  it('gives up on a ref that does not answer in time', async () => {
    answerPlain = answerJson = hang;
    const pending = checkRef('https://chromatic.com');
    timeOut();
    expect(await pending).toBe(false);
    expect(AbortSignal.timeout).toHaveBeenCalledWith(3_000);
  });

  it('returns false when the timeout aborts the JSON body after headers arrive', async () => {
    let body!: ReadableStreamDefaultController<Uint8Array>;
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(stream) {
          body = stream;
          stream.enqueue(new TextEncoder().encode('{"loginUrl":'));
        },
      })
    );
    const readJson = vi.spyOn(response, 'json');
    answerJson = async (signal) => {
      signal.addEventListener('abort', () => body.error(signal.reason));
      return response;
    };

    const pending = checkRef('https://chromatic.com');
    await vi.waitFor(() => expect(readJson).toHaveBeenCalledOnce());
    timeOut();

    expect(await pending).toBe(false);
  });

  it('keeps a ref that ignores the request for JSON publicly reachable', async () => {
    answerJson = answerPlain;
    expect(await checkRef('https://chromatic.com')).toBe(true);
  });

  it('returns false when both requests fail', async () => {
    answerPlain = answerJson = async () => {
      throw new TypeError('fetch failed');
    };
    expect(await checkRef('https://chromatic.com')).toBe(false);
  });

  it('returns false when the JSON request fails after a 200', async () => {
    answerJson = async () => {
      throw new TypeError('fetch failed');
    };
    expect(await checkRef('https://chromatic.com')).toBe(false);
  });

  it('returns false when the ref is not found and the JSON request fails', async () => {
    answerPlain = async () => new Response('no', { status: 404 });
    answerJson = async () => {
      throw new TypeError('fetch failed');
    };
    expect(await checkRef('https://chromatic.com')).toBe(false);
  });

  it('ignores a JSON answer when the plain request is not a 200', async () => {
    answerPlain = async () => new Response('no', { status: 401 });
    expect(await checkRef('https://chromatic.com')).toBe(false);
  });

  it('sends both requests before either answers', async () => {
    answerPlain = answerJson = hang;

    const pending = checkRef('https://chromatic.com');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledWith(
      'https://chromatic.com/iframe.html',
      expect.objectContaining({ headers: { Accept: 'application/json' } })
    );

    timeOut();
    expect(await pending).toBe(false);
  });

  it('aborts the other request once the answer is known', async () => {
    let jsonSignal!: AbortSignal;
    answerPlain = async () => {
      throw new TypeError('fetch failed');
    };
    answerJson = (signal) => {
      jsonSignal = signal;
      return hang(signal);
    };

    expect(await checkRef('https://chromatic.com')).toBe(false);
    expect(jsonSignal.aborted).toBe(true);
    expect(timeout.signal.aborted).toBe(false);
  });
});

describe('checkRefs', () => {
  afterEach(() => vi.restoreAllMocks());

  it('types each ref by whether it is publicly reachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async (url) =>
        new Response('', { status: String(url).startsWith('https://public.test') ? 200 : 401 })
    );

    const refs = await checkRefs({
      open: { id: 'open', title: 'Open', url: 'https://public.test', version: '' },
      closed: { id: 'closed', title: 'Closed', url: 'https://private.test', version: '' },
    });

    expect(refs.open.type).toBe('server-checked');
    expect(refs.closed.type).toBe('unknown');
  });
});

describe('getUncheckedRefs', () => {
  it('normalizes camelCase ref keys to lowercase and drops the original entry', async () => {
    const refs = await getUncheckedRefs({
      configDir: 'storybook-get-refs-config-dir',
      presets: {
        apply: async () => ({
          qaWorking: { title: 'QA', url: 'http://localhost:6007' },
        }),
      },
    } as unknown as Parameters<typeof getUncheckedRefs>[0]);

    expect(Object.keys(refs)).toEqual(['qaworking']);
    expect(refs.qaworking).toMatchObject({
      id: 'qaworking',
      title: 'QA',
      url: 'http://localhost:6007',
    });
  });

  it('returns no refs when the `refs` function of the config returns undefined', async () => {
    const refs = await getUncheckedRefs({
      configDir: 'storybook-get-refs-config-dir',
      presets: { apply: async () => undefined },
    } as unknown as Parameters<typeof getUncheckedRefs>[0]);

    expect(refs).toEqual({});
  });
});
