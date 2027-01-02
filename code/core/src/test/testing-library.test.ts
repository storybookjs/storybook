// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { configure, getConfig } from '@testing-library/dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { screen, userEvent, waitFor, within } from './testing-library.ts';

const previewBody = readFileSync(
  join(import.meta.dirname, '../../assets/server/base-preview-body.html'),
  'utf8'
);

const ROWS = 40;
const storyMarkup = `
  <section class="orders">
    <button type="button" class="sb-wrapper">Share now</button>
    <table><tbody>
      ${Array.from({ length: ROWS }, (_, i) => `<tr><td>Order ${i}</td></tr>`).join('')}
    </tbody></table>
  </section>`;

const placeholderMarkers = [
  'sb-preparing-story',
  'sb-preparing-docs',
  'sb-nopreview',
  'sb-errordisplay',
  'noscript',
];

const errorMessage = async (fn: () => unknown) => {
  try {
    await fn();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('Expected the query to fail');
};

const expectStoryWithoutPlaceholders = (message: string) => {
  for (const marker of placeholderMarkers) {
    expect(message).not.toContain(marker);
  }
  expect(message).toContain('Share now');
  for (let i = 0; i < ROWS; i += 1) {
    expect(message).toContain(`Order ${i}`);
  }
};

describe('DOM dumps in failing queries', () => {
  const storybookDefaultIgnore = getConfig().defaultIgnore;
  let canvasElement: HTMLElement;

  beforeEach(() => {
    document.body.innerHTML = `${previewBody}<div id="storybook-root">${storyMarkup}</div><div id="storybook-docs" hidden></div>`;
    canvasElement = document.getElementById('storybook-root')!;
  });

  afterEach(() => {
    configure({ defaultIgnore: storybookDefaultIgnore });
  });

  it("adds Storybook's placeholders to Testing Library's defaultIgnore", () => {
    expect(storybookDefaultIgnore).toBe('script, style, body > .sb-wrapper');
  });

  it('keeps the message for visitors without JavaScript in an ignored placeholder', () => {
    const fallback = document.querySelector('body > noscript.sb-wrapper');

    expect(fallback?.textContent).toContain('JavaScript is required');
    expect(fallback?.textContent).toContain(
      'Enable JavaScript in your browser, then reload this page.'
    );
  });

  it('leaves the placeholders out of screen query errors and keeps the whole story', async () => {
    const message = await errorMessage(() => screen.getByText('Missing'));

    expect(message).toContain('Ignored nodes: comments, script, style, body > .sb-wrapper');
    expectStoryWithoutPlaceholders(message);
  });

  it('leaves the placeholders out of screen findBy errors', async () => {
    const message = await errorMessage(() => screen.findByText('Missing', {}, { timeout: 50 }));

    expectStoryWithoutPlaceholders(message);
  });

  it('leaves the placeholders out of waitFor timeouts, which print the whole document', async () => {
    const message = await errorMessage(() =>
      waitFor(
        () => {
          throw new Error('still waiting');
        },
        { timeout: 50 }
      )
    );

    expect(message).toContain('<html');
    expectStoryWithoutPlaceholders(message);
  });

  it('keeps canvas query errors scoped to the story', async () => {
    const message = await errorMessage(() => within(canvasElement).getByText('Missing'));

    expect(message).not.toContain('<body');
    expectStoryWithoutPlaceholders(message);
  });

  it('keeps the story in errors from queries passed to userEvent', async () => {
    const message = await errorMessage(() =>
      userEvent.click(within(canvasElement).getByRole('button', { name: 'Missing' }))
    );

    expectStoryWithoutPlaceholders(message);
  });

  it('still finds text in components that use an sb-wrapper class', () => {
    expect(within(canvasElement).getByText('Share now').tagName).toBe('BUTTON');
    expect(screen.getByText('Share now').tagName).toBe('BUTTON');
  });

  it('respects a defaultIgnore the user configures', async () => {
    configure({ defaultIgnore: 'script, style, svg' });

    const message = await errorMessage(() => screen.getByText('Missing'));

    expect(message).toContain('Ignored nodes: comments, script, style, svg');
    expect(message).toContain('sb-preparing-story');
  });
});
