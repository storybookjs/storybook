import { beforeEach, describe, expect, it, vi } from 'vitest';

import { page } from 'vitest/browser';
import { INITIAL_VIEWPORTS } from 'storybook/viewport';

import { type ViewportsGlobal, type ViewportsParam, setViewport } from './viewports.ts';

vi.mock('vitest/browser', () => ({
  server: { config: { browser: { viewport: { width: 1920, height: 1080 } } } },
  page: {
    viewport: vi.fn(),
  },
}));

describe('setViewport', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('__vitest_browser__', true);
  });

  it('should no op outside when not in Vitest browser mode', async () => {
    vi.stubGlobal('__vitest_browser__', false);

    await setViewport();
    expect(page.viewport).not.toHaveBeenCalled();
  });

  it('keeps the Vitest viewport when no story viewport is selected', async () => {
    vi.stubGlobal('innerWidth', 1920);
    vi.stubGlobal('innerHeight', 1080);

    await setViewport();
    expect(page.viewport).not.toHaveBeenCalled();
  });

  it('should not resize a frame that already has the requested size', async () => {
    vi.stubGlobal('innerWidth', 768);
    vi.stubGlobal('innerHeight', 1024);

    await setViewport(
      { viewport: { options: INITIAL_VIEWPORTS } },
      { viewport: { value: 'ipad' } }
    );
    expect(page.viewport).not.toHaveBeenCalled();
  });

  it('skips the resize when the rounded relative dimensions match the frame', async () => {
    vi.stubGlobal('innerWidth', 634);
    vi.stubGlobal('innerHeight', 356);
    const options = {
      relative: { name: 'Relative', styles: { width: '33%', height: '33vh' } },
    };

    await setViewport({ viewport: { options } }, { viewport: { value: 'relative' } });

    expect(page.viewport).not.toHaveBeenCalled();
  });

  it.each([
    [320, 568],
    [768, 1080],
    [1920, 1024],
  ])('should resize a %i x %i frame to the Vitest viewport', async (width, height) => {
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('innerHeight', height);

    await setViewport();
    expect(page.viewport).toHaveBeenCalledWith(1920, 1080);
  });

  describe('globals API', () => {
    it('should fall back to the Vitest viewport if selected viewport does not exist', async () => {
      const viewportsGlobal: ViewportsGlobal = {
        value: 'nonExistentViewport',
      };

      await setViewport({}, { viewport: viewportsGlobal });
      expect(page.viewport).toHaveBeenCalledWith(1920, 1080);
    });

    it('should fall back to the Vitest viewport if viewport is disabled, even if a viewport is set', async () => {
      const viewportsParam: ViewportsParam = {
        options: INITIAL_VIEWPORTS,
        disable: true,
      };
      const viewportsGlobal: ViewportsGlobal = {
        value: 'ipad',
      };

      await setViewport({ viewport: viewportsParam }, { viewport: viewportsGlobal });
      expect(page.viewport).toHaveBeenCalledWith(1920, 1080);
    });

    it('should set the dimensions of viewport from INITIAL_VIEWPORTS', async () => {
      const viewportsParam: ViewportsParam = {
        options: INITIAL_VIEWPORTS,
      };
      const viewportsGlobal: ViewportsGlobal = {
        // supported by default in addon viewports
        value: 'ipad',
      };

      await setViewport({ viewport: viewportsParam }, { viewport: viewportsGlobal });
      expect(page.viewport).toHaveBeenCalledWith(768, 1024);
    });

    it('should set custom defined viewport dimensions', async () => {
      const viewportsParam: ViewportsParam = {
        options: {
          customViewport: {
            name: 'Custom Viewport',
            type: 'mobile',
            styles: {
              width: '800px',
              height: '600px',
            },
          },
        },
      };
      const viewportsGlobal: ViewportsGlobal = {
        value: 'customViewport',
      };

      await setViewport({ viewport: viewportsParam }, { viewport: viewportsGlobal });
      expect(page.viewport).toHaveBeenCalledWith(800, 600);
    });

    it('should correctly handle percentage-based dimensions', async () => {
      const viewportsParam: ViewportsParam = {
        options: {
          percentageViewport: {
            name: 'Percentage Viewport',
            type: 'desktop',
            styles: {
              width: '50%',
              height: '50%',
            },
          },
        },
      };
      const viewportsGlobal: ViewportsGlobal = {
        value: 'percentageViewport',
      };

      await setViewport({ viewport: viewportsParam }, { viewport: viewportsGlobal });
      expect(page.viewport).toHaveBeenCalledWith(960, 540);
    });

    it('should correctly handle vw and vh based dimensions', async () => {
      const viewportsParam: ViewportsParam = {
        options: {
          viewportUnits: {
            name: 'VW/VH Viewport',
            type: 'desktop',
            styles: {
              width: '50vw',
              height: '50vh',
            },
          },
        },
      };
      const viewportsGlobal: ViewportsGlobal = {
        value: 'viewportUnits',
      };

      await setViewport({ viewport: viewportsParam }, { viewport: viewportsGlobal });
      expect(page.viewport).toHaveBeenCalledWith(960, 540);
    });

    it('should correctly handle em based dimensions', async () => {
      const viewportsParam: ViewportsParam = {
        options: {
          viewportUnits: {
            name: 'em/rem Viewport',
            type: 'mobile',
            styles: {
              width: '20em',
              height: '40rem',
            },
          },
        },
      };
      const viewportsGlobal: ViewportsGlobal = {
        value: 'viewportUnits',
      };

      await setViewport({ viewport: viewportsParam }, { viewport: viewportsGlobal });
      expect(page.viewport).toHaveBeenCalledWith(320, 640); // dimensions * 16
    });

    it('should throw an error for unsupported dimension values', async () => {
      const viewportsParam: ViewportsParam = {
        options: {
          invalidViewport: {
            name: 'Invalid Viewport',
            type: 'desktop',
            styles: {
              width: 'calc(100vw - 20px)',
              height: '10pc',
            },
          },
        },
      };
      const viewportsGlobal: ViewportsGlobal = {
        value: 'invalidViewport',
      };

      await expect(setViewport({ viewport: viewportsParam }, { viewport: viewportsGlobal })).rejects
        .toThrowErrorMatchingInlineSnapshot(`
      [SB_ADDON_VITEST_0001 (UnsupportedViewportDimensionError): Encountered an unsupported value "calc(100vw - 20px)" when setting the viewport width dimension.

      The Storybook plugin only supports values in the following units:
      - px, vh, vw, em, rem and %.

      You can either change the viewport for this story to use one of the supported units or skip the test by adding '!test' to the story's tags per https://storybook.js.org/docs/writing-stories/tags]
    `);
      expect(page.viewport).not.toHaveBeenCalled();
    });
  });
});
