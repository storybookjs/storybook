import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { page } from 'vitest/browser';
import { INITIAL_VIEWPORTS } from 'storybook/viewport';

import {
  DEFAULT_VIEWPORT_DIMENSIONS,
  type ViewportsGlobal,
  type ViewportsParam,
  setViewport,
} from './viewports.ts';

vi.mock('vitest/browser', () => ({
  page: {
    viewport: vi.fn(),
  },
}));

describe('setViewport', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.__vitest_browser__ = true;
  });

  afterEach(() => {
    globalThis.__vitest_browser__ = false;
  });

  it('should no op outside when not in Vitest browser mode', async () => {
    globalThis.__vitest_browser__ = false;

    await setViewport();
    expect(page.viewport).not.toHaveBeenCalled();
  });

  it('should not resize a frame that already has the requested size', async () => {
    vi.stubGlobal('innerWidth', DEFAULT_VIEWPORT_DIMENSIONS.width);
    vi.stubGlobal('innerHeight', DEFAULT_VIEWPORT_DIMENSIONS.height);

    try {
      await setViewport();
      expect(page.viewport).not.toHaveBeenCalled();

      await setViewport(
        { viewport: { options: INITIAL_VIEWPORTS } },
        { viewport: { value: 'ipad' } }
      );
      expect(page.viewport).toHaveBeenCalledWith(768, 1024);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  describe('globals API', () => {
    it('should fall back to DEFAULT_VIEWPORT_DIMENSIONS if selected viewport does not exist', async () => {
      const viewportsGlobal: ViewportsGlobal = {
        value: 'nonExistentViewport',
      };

      await setViewport({}, { viewport: viewportsGlobal });
      expect(page.viewport).toHaveBeenCalledWith(
        DEFAULT_VIEWPORT_DIMENSIONS.width,
        DEFAULT_VIEWPORT_DIMENSIONS.height
      );
    });

    it('should fall back to DEFAULT_VIEWPORT_DIMENSIONS if viewport is disabled, even if a viewport is set', async () => {
      const viewportsParam: ViewportsParam = {
        options: INITIAL_VIEWPORTS,
        disable: true,
      };
      const viewportsGlobal: ViewportsGlobal = {
        value: 'ipad',
      };

      await setViewport({ viewport: viewportsParam }, { viewport: viewportsGlobal });
      expect(page.viewport).toHaveBeenCalledWith(
        DEFAULT_VIEWPORT_DIMENSIONS.width,
        DEFAULT_VIEWPORT_DIMENSIONS.height
      );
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
      expect(page.viewport).toHaveBeenCalledWith(600, 450); // 50% of 1920 and 1080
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
      expect(page.viewport).toHaveBeenCalledWith(600, 450); // 50% of 1920 and 1080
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
