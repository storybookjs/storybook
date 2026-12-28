// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';

import React, { useEffect, useRef } from 'react';

import type { DocsContextProps, Parameters, Renderer } from 'storybook/internal/types';

import { DocsRenderer } from './DocsRenderer.tsx';

const TestContainer = ({ children }: React.PropsWithChildren) => <>{children}</>;

const docsParameters = (page: React.ComponentType): Parameters => ({
  page,
  container: TestContainer,
});

const docsContext = () => ({}) as DocsContextProps<Renderer>;

const roots: { renderer: DocsRenderer<Renderer>; host: HTMLElement }[] = [];

const mountRenderer = () => {
  const renderer = new DocsRenderer<Renderer>();
  const host = document.createElement('div');
  document.body.append(host);
  roots.push({ renderer, host });
  return { renderer, host };
};

afterEach(() => {
  roots.splice(0).forEach(({ renderer, host }) => {
    renderer.unmount(host);
    host.remove();
  });
});

describe('DocsRenderer', () => {
  it('keeps the docs page mounted when the same context renders again', async () => {
    let mounts = 0;
    const Page = () => {
      const renders = useRef(0);
      renders.current += 1;
      useEffect(() => {
        mounts += 1;
      }, []);
      return <p data-renders={renders.current}>docs page</p>;
    };
    const context = docsContext();
    const { renderer, host } = mountRenderer();

    await renderer.render(context, docsParameters(Page), host);
    const paragraph = host.querySelector('p');
    expect(mounts).toBe(1);
    expect(paragraph).not.toBeNull();

    // A globals change re-renders docs. Remounting would tear down every inline story (#37105).
    await renderer.render(context, docsParameters(Page), host);

    expect(mounts).toBe(1);
    expect(host.querySelector('p')).toBe(paragraph);
    expect(host.querySelector('p')?.getAttribute('data-renders')).toBe('2');
  });

  it('starts a new docs page when the context instance changes', async () => {
    let mounts = 0;
    const Page = () => {
      useEffect(() => {
        mounts += 1;
      }, []);
      return <p>docs page</p>;
    };
    const { renderer, host } = mountRenderer();

    await renderer.render(docsContext(), docsParameters(Page), host);
    expect(mounts).toBe(1);

    await renderer.render(docsContext(), docsParameters(Page), host);

    expect(mounts).toBe(2);
    expect(host.textContent).toBe('docs page');
  });

  it('renders the docs page again after a failed render', async () => {
    let fail = true;
    const Page = () => {
      if (fail) {
        throw new Error('docs exploded');
      }
      return <p>docs recovered</p>;
    };
    const context = docsContext();
    const { renderer, host } = mountRenderer();

    await expect(renderer.render(context, docsParameters(Page), host)).rejects.toThrow(
      'docs exploded'
    );

    fail = false;
    await renderer.render(context, docsParameters(Page), host);

    expect(host.textContent).toContain('docs recovered');
  });
});
