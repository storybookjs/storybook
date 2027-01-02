// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';

import { beforeAll } from './entry-preview.tsx';

const reactDomClientLoaded = vi.hoisted(() => vi.fn());

vi.mock('./react-dom-client.tsx', () => {
  reactDomClientLoaded();
  return {};
});

it('starts loading the React DOM client before the first render asks for it', async () => {
  expect(reactDomClientLoaded).not.toHaveBeenCalled();

  await beforeAll();

  await vi.waitFor(() => expect(reactDomClientLoaded).toHaveBeenCalledOnce());
});
