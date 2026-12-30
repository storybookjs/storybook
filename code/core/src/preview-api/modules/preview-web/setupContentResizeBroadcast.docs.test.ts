// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  IFRAME_RESIZE_CONTEXT,
  IFRAME_RESIZE_REQUEST_CONTEXT,
} from '../../../shared/constants/iframe-resize.ts';

import { createResizeTestHarness } from './setupContentResizeBroadcast.test-utils.ts';

describe('Docs iframe content sizing', () => {
  const harness = createResizeTestHarness();
  const { installBroadcast, measureDocs, mockRect } = harness;
  beforeEach(harness.beforeEach);
  afterEach(harness.afterEach);

  it('observes the Docs story root so inline line-box changes trigger remeasurement', () => {
    window.history.replaceState(
      {},
      '',
      '/iframe.html?id=example--story&viewMode=story&docsResize=true'
    );
    const root = document.getElementById('storybook-root') as HTMLDivElement;
    const observe = vi.spyOn(ResizeObserver.prototype, 'observe');

    try {
      installBroadcast();
      expect(observe).toHaveBeenCalledWith(root);
    } finally {
      observe.mockRestore();
    }
  });

  it('remeasures Docs content when a descendant moves without resizing', async () => {
    const initial = await measureDocs(() => {
      const root = document.getElementById('storybook-root') as HTMLDivElement;
      const content = document.getElementById('content') as HTMLDivElement;
      mockRect(root, {
        top: 0,
        left: 0,
        bottom: 40,
        right: 320,
        width: 320,
        height: 40,
      });
      content.style.position = 'fixed';
      content.style.top = '0px';
      mockRect(content, {
        top: 0,
        left: 0,
        bottom: 48,
        right: 120,
        width: 120,
        height: 48,
      });
    });
    expect(initial.height).toBe(48);

    harness.postMessageSpy.mockClear();
    const content = document.getElementById('content') as HTMLDivElement;
    content.style.top = '180px';
    mockRect(content, {
      top: 180,
      left: 0,
      bottom: 228,
      right: 120,
      width: 120,
      height: 48,
    });

    await vi.waitFor(() => {
      expect(harness.postMessageSpy).toHaveBeenCalled();
    });
    const [message] = harness.postMessageSpy.mock.calls.at(-1) ?? [];
    expect(JSON.parse(message as string).height).toBe(228);
  });

  it('measures docs resize previews without enabling embed mode', async () => {
    window.history.replaceState(
      {},
      '',
      '/iframe.html?id=example--story&viewMode=story&docsResize=true'
    );
    const content = document.getElementById('content') as HTMLDivElement;
    mockRect(content, {
      top: 0,
      left: 0,
      bottom: 48,
      right: 120,
      width: 120,
      height: 48,
    });

    installBroadcast();

    await vi.waitFor(() => {
      expect(harness.postMessageSpy).toHaveBeenCalled();
    });
    const [message] = harness.postMessageSpy.mock.calls.at(-1) ?? [];
    expect(JSON.parse(message as string).context).toBe(IFRAME_RESIZE_CONTEXT);
  });

  it('does not apply embed-only sizing styles to docs resize previews', async () => {
    window.history.replaceState(
      {},
      '',
      '/iframe.html?id=example--story&viewMode=story&docsResize=true'
    );
    const content = document.getElementById('content') as HTMLDivElement;
    mockRect(content, {
      top: 0,
      left: 0,
      bottom: 48,
      right: 120,
      width: 120,
      height: 48,
    });
    const appendChild = vi.spyOn(document.head, 'appendChild');

    try {
      installBroadcast();

      await vi.waitFor(() => {
        expect(harness.postMessageSpy).toHaveBeenCalled();
      });

      const embedSizingStyles = appendChild.mock.calls.filter(
        ([element]) => (element as HTMLElement).id === 'storybook-embed-sizing'
      );
      expect(embedSizingStyles).toHaveLength(0);
    } finally {
      appendChild.mockRestore();
    }
  });

  it('includes story root padding when measuring centered Docs previews', async () => {
    const payload = await measureDocs(() => {
      document.body.style.padding = '0';
      const root = document.getElementById('storybook-root') as HTMLDivElement;
      root.style.padding = '16px';
      mockRect(root, {
        top: 0,
        left: 0,
        bottom: 332,
        right: 332,
        width: 332,
        height: 332,
      });
      const content = document.getElementById('content') as HTMLDivElement;
      mockRect(content, {
        top: 16,
        left: 16,
        bottom: 316,
        right: 316,
        width: 300,
        height: 300,
      });
    });
    expect(payload.width).toBe(332);
    expect(payload.height).toBe(332);
  });

  it('excludes viewport-sized decorative backdrops from Docs measurements', async () => {
    const payload = await measureDocs(() => {
      vi.stubGlobal('innerWidth', 600);
      vi.stubGlobal('innerHeight', 600);
      document.body.style.padding = '0';
      const root = document.getElementById('storybook-root') as HTMLDivElement;
      root.style.padding = '16px';
      mockRect(root, {
        top: 0,
        left: 0,
        bottom: 332,
        right: 332,
        width: 332,
        height: 332,
      });
      const content = document.getElementById('content') as HTMLDivElement;
      mockRect(content, {
        top: 16,
        left: 16,
        bottom: 316,
        right: 316,
        width: 300,
        height: 300,
      });
      const backdrop = document.createElement('div');
      backdrop.style.position = 'fixed';
      backdrop.style.inset = '0';
      backdrop.style.backgroundColor = 'rgba(0, 0, 0, 0.5)';
      root.appendChild(backdrop);
      mockRect(backdrop, {
        top: 0,
        left: 0,
        bottom: 600,
        right: 600,
        width: 600,
        height: 600,
      });
    });

    expect(payload.width).toBe(332);
    expect(payload.height).toBe(332);
  });

  it('scales body and story root padding with Docs iframe zoom', async () => {
    const payload = await measureDocs(() => {
      document.body.style.padding = '4px';
      const root = document.getElementById('storybook-root') as HTMLDivElement;
      root.style.padding = '16px';
      const content = document.getElementById('content') as HTMLDivElement;

      Object.defineProperty(document.body, 'offsetWidth', { configurable: true, value: 320 });
      Object.defineProperty(document.body, 'offsetHeight', { configurable: true, value: 320 });
      mockRect(document.body, {
        top: 0,
        left: 0,
        bottom: 640,
        right: 640,
        width: 640,
        height: 640,
      });

      Object.defineProperty(root, 'offsetWidth', { configurable: true, value: 132 });
      Object.defineProperty(root, 'offsetHeight', { configurable: true, value: 132 });
      mockRect(root, {
        top: 0,
        left: 0,
        bottom: 264,
        right: 264,
        width: 264,
        height: 264,
      });
      Object.defineProperty(content, 'offsetWidth', { configurable: true, value: 100 });
      Object.defineProperty(content, 'offsetHeight', { configurable: true, value: 100 });
      mockRect(content, {
        top: 32,
        left: 32,
        bottom: 232,
        right: 232,
        width: 200,
        height: 200,
      });
    });

    expect(payload.width).toBe(280);
    expect(payload.height).toBe(280);
  });

  it('scales asymmetric content margins with Docs iframe zoom', async () => {
    const payload = await measureDocs(() => {
      const root = document.getElementById('storybook-root') as HTMLDivElement;
      const content = document.getElementById('content') as HTMLDivElement;
      content.style.marginTop = '40px';
      Object.defineProperty(root, 'offsetWidth', { configurable: true, value: 160 });
      Object.defineProperty(root, 'offsetHeight', { configurable: true, value: 100 });
      mockRect(root, {
        top: 0,
        left: 0,
        bottom: 200,
        right: 320,
        width: 320,
        height: 200,
      });
      Object.defineProperty(content, 'offsetWidth', { configurable: true, value: 120 });
      Object.defineProperty(content, 'offsetHeight', { configurable: true, value: 100 });
      mockRect(content, {
        top: 0,
        left: 0,
        bottom: 200,
        right: 240,
        width: 240,
        height: 200,
      });
    });

    expect(payload.height).toBe(280);
  });

  it('keeps intrinsic Docs content width when the story root fills the viewport', async () => {
    const payload = await measureDocs(() => {
      document.body.style.padding = '0';
      const root = document.getElementById('storybook-root') as HTMLDivElement;
      const content = document.getElementById('content') as HTMLDivElement;
      mockRect(root, {
        top: 0,
        left: 0,
        bottom: 600,
        right: 800,
        width: 800,
        height: 600,
      });
      mockRect(content, {
        top: 0,
        left: 0,
        bottom: 40,
        right: 80,
        width: 80,
        height: 40,
      });
    });

    expect(payload.width).toBe(80);
    expect(payload.height).toBe(600);
  });

  it('keeps viewport-relative Docs convergence in the zoomed coordinate system', async () => {
    const payload = await measureDocs(() => {
      vi.stubGlobal('innerHeight', 100);
      document.body.style.padding = '4px';
      const root = document.getElementById('storybook-root') as HTMLDivElement;
      const content = document.getElementById('content') as HTMLDivElement;
      root.style.padding = '16px';
      content.style.minHeight = '100vh';

      Object.defineProperty(document.body, 'offsetHeight', { configurable: true, value: 200 });
      mockRect(document.body, {
        top: 0,
        left: 0,
        bottom: 100,
        right: 320,
        width: 320,
        height: 100,
      });
      Object.defineProperty(root, 'offsetHeight', { configurable: true, value: 100 });
      Object.defineProperty(root, 'clientHeight', { configurable: true, value: 100 });
      Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 132 });
      mockRect(root, {
        top: 0,
        left: 0,
        bottom: 50,
        right: 160,
        width: 160,
        height: 50,
      });
      mockRect(content, {
        top: 8,
        left: 8,
        bottom: 58,
        right: 108,
        width: 100,
        height: 50,
      });
    });

    expect(payload.height).toBe(50);
  });

  it('includes inline line-box overflow beyond a centered root max-height', async () => {
    const payload = await measureDocs(() => {
      vi.stubGlobal('innerHeight', 100);
      document.body.style.padding = '0';
      const root = document.getElementById('storybook-root') as HTMLDivElement;
      const inline = document.getElementById('content') as HTMLDivElement;
      root.style.boxSizing = 'border-box';
      root.style.padding = '16px';
      root.style.maxHeight = '100%';
      Object.defineProperty(root, 'offsetHeight', { configurable: true, value: 100 });
      Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 112 });
      mockRect(root, {
        top: 0,
        left: 0,
        bottom: 100,
        right: 332,
        width: 332,
        height: 100,
      });
      inline.innerHTML = '<span style="line-height: 80px">Label</span>';
      mockRect(inline, {
        top: 16,
        left: 16,
        bottom: 80,
        right: 64,
        width: 48,
        height: 64,
      });
    });

    expect(payload.height).toBe(112);
  });

  it('preserves the full root line box for inline Docs content', async () => {
    const payload = await measureDocs(() => {
      document.body.style.padding = '0';
      const root = document.getElementById('storybook-root') as HTMLDivElement;
      const inline = document.getElementById('content') as HTMLDivElement;
      inline.innerHTML = '<span style="line-height: 80px">Label</span>';
      mockRect(root, {
        top: 0,
        left: 0,
        bottom: 80,
        right: 320,
        width: 320,
        height: 80,
      });
      mockRect(inline, {
        top: 30,
        left: 0,
        bottom: 50,
        right: 40,
        width: 40,
        height: 20,
      });
    });

    expect(payload.height).toBe(80);
  });

  it('preserves body padding for fixed-size content that matches the initial viewport', async () => {
    const payload = await measureDocs(() => {
      vi.stubGlobal('innerHeight', 100);
      document.body.style.padding = '16px';
      const root = document.getElementById('storybook-root') as HTMLDivElement;
      const content = document.getElementById('content') as HTMLDivElement;
      content.style.height = '100px';
      Object.defineProperty(root, 'clientHeight', { configurable: true, value: 100 });
      Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 100 });
      Object.defineProperty(root, 'offsetHeight', { configurable: true, value: 100 });
      mockRect(root, {
        top: 16,
        left: 16,
        bottom: 116,
        right: 316,
        width: 300,
        height: 100,
      });
      mockRect(content, {
        top: 16,
        left: 16,
        bottom: 116,
        right: 316,
        width: 300,
        height: 100,
      });
    });

    expect(payload.height).toBe(132);
  });

  it('recognizes viewport-relative sizing declared in a stylesheet', async () => {
    const styleSheet = document.createElement('style');
    styleSheet.textContent = '#content { min-height: 100vh; }';
    document.head.appendChild(styleSheet);

    let payload: { width: number; height: number };
    try {
      payload = await measureDocs(() => {
        vi.stubGlobal('innerHeight', 100);
        document.body.style.padding = '16px';
        const root = document.getElementById('storybook-root') as HTMLDivElement;
        const content = document.getElementById('content') as HTMLDivElement;
        Object.defineProperty(root, 'clientHeight', { configurable: true, value: 100 });
        Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 100 });
        mockRect(root, {
          top: 0,
          left: 0,
          bottom: 100,
          right: 320,
          width: 320,
          height: 100,
        });
        mockRect(content, {
          top: 0,
          left: 0,
          bottom: 100,
          right: 320,
          width: 320,
          height: 100,
        });
      });
    } finally {
      styleSheet.remove();
    }

    expect(payload.height).toBe(100);
  });

  it('keeps viewport-relative Docs content from growing beyond its viewport', async () => {
    const payload = await measureDocs(() => {
      vi.stubGlobal('innerHeight', 100);
      document.body.style.padding = '16px';
      const root = document.getElementById('storybook-root') as HTMLDivElement;
      const content = document.getElementById('content') as HTMLDivElement;
      content.style.minHeight = '100vh';
      Object.defineProperty(root, 'clientHeight', { configurable: true, value: 100 });
      Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 100 });
      mockRect(root, {
        top: 0,
        left: 0,
        bottom: 100,
        right: 320,
        width: 320,
        height: 100,
      });
      mockRect(content, {
        top: 0,
        left: 0,
        bottom: 100,
        right: 320,
        width: 320,
        height: 100,
      });
    });

    expect(payload.height).toBe(100);

    // The parent applies the first height and asks for a fresh measurement.
    // A viewport-relative story must converge to the same height, not add the
    // body's padding again on every ResizeObserver cycle.
    harness.postMessageSpy.mockClear();
    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ context: IFRAME_RESIZE_REQUEST_CONTEXT }),
        source: window.parent,
      })
    );
    await vi.waitFor(() => expect(harness.postMessageSpy).toHaveBeenCalled());
    const [remeasureMessage] = harness.postMessageSpy.mock.calls.at(-1) ?? [];
    expect(JSON.parse(remeasureMessage as string).height).toBe(100);
  });

  it('converges for centered Docs stories with root padding and viewport-relative height', async () => {
    const payload = await measureDocs(() => {
      vi.stubGlobal('innerHeight', 100);
      document.body.style.padding = '0';
      const root = document.getElementById('storybook-root') as HTMLDivElement;
      root.style.padding = '16px';
      const content = document.getElementById('content') as HTMLDivElement;
      content.style.minHeight = '100vh';
      Object.defineProperty(root, 'clientHeight', { configurable: true, value: 100 });
      Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 132 });
      mockRect(root, {
        top: 0,
        left: 0,
        bottom: 100,
        right: 332,
        width: 332,
        height: 100,
      });
      mockRect(content, {
        top: 16,
        left: 16,
        bottom: 84,
        right: 316,
        width: 300,
        height: 68,
      });
    });

    expect(payload.height).toBe(100);
  });

  it('allows overflowing Docs content to grow once and then converge', async () => {
    let viewportHeight = 100;
    vi.stubGlobal('innerHeight', viewportHeight);
    document.body.style.padding = '0';
    const root = document.getElementById('storybook-root') as HTMLDivElement;
    const content = document.getElementById('content') as HTMLDivElement;
    root.style.minHeight = '100vh';
    Object.defineProperty(root, 'clientHeight', { configurable: true, value: 100 });
    Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 100 });
    content.style.position = 'fixed';
    Object.defineProperty(root, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        top: 0,
        left: 0,
        bottom: viewportHeight,
        right: 320,
        width: 320,
        height: viewportHeight,
      }),
    });
    mockRect(content, {
      top: 0,
      left: 0,
      bottom: 180,
      right: 180,
      width: 180,
      height: 180,
    });

    window.history.replaceState(
      {},
      '',
      '/iframe.html?id=example--story&viewMode=story&docsResize=true'
    );
    installBroadcast();
    await vi.waitFor(() => expect(harness.postMessageSpy).toHaveBeenCalled());
    const [initialMessage] = harness.postMessageSpy.mock.calls.at(-1) ?? [];
    expect(JSON.parse(initialMessage as string).height).toBe(180);

    // Simulate the parent applying the first resize. The fixed descendant still
    // contributes its intrinsic 180px height, but must not trigger another step.
    viewportHeight = 180;
    vi.stubGlobal('innerHeight', viewportHeight);
    harness.postMessageSpy.mockClear();
    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ context: IFRAME_RESIZE_REQUEST_CONTEXT }),
        source: window.parent,
      })
    );
    await vi.waitFor(() => expect(harness.postMessageSpy).toHaveBeenCalled());
    const [remeasureMessage] = harness.postMessageSpy.mock.calls.at(-1) ?? [];
    expect(JSON.parse(remeasureMessage as string).height).toBe(180);
  });

  it('excludes a visible viewport backdrop portaled outside the Docs story root', async () => {
    const payload = await measureDocs(() => {
      vi.stubGlobal('innerWidth', 600);
      vi.stubGlobal('innerHeight', 600);
      const root = document.getElementById('storybook-root') as HTMLDivElement;
      const content = document.getElementById('content') as HTMLDivElement;
      const backdrop = document.createElement('div');
      backdrop.style.position = 'fixed';
      backdrop.style.inset = '0';
      backdrop.style.backgroundColor = 'rgba(0, 0, 0, 0.5)';
      document.body.appendChild(backdrop);
      mockRect(root, {
        top: 0,
        left: 0,
        bottom: 40,
        right: 120,
        width: 120,
        height: 40,
      });
      mockRect(content, {
        top: 0,
        left: 0,
        bottom: 40,
        right: 120,
        width: 120,
        height: 40,
      });
      mockRect(backdrop, {
        top: 0,
        left: 0,
        bottom: 600,
        right: 600,
        width: 600,
        height: 600,
      });
    });

    expect(payload.height).toBe(40);
    expect(payload.width).toBe(120);
  });
});
