// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { addons } from 'storybook/preview-api';

vi.mock('storybook/preview-api', { spy: true });

beforeEach(() => {
  vi.resetModules();
  vi.mocked(addons.getChannel).mockReturnValue({
    on: vi.fn(),
  } as unknown as ReturnType<typeof addons.getChannel>);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

it('trims passing nodes with explicit result types and preserves every violation', async () => {
  const { run } = await import('./a11yRunner.ts');

  document.body.innerHTML =
    Array.from({ length: 20 }, (_, i) => `<button>Action ${i}</button>`).join('') +
    '<button></button><button></button><button></button>';

  const result = await run(
    { options: { runOnly: ['button-name'], resultTypes: ['violations', 'incomplete'] } },
    'buttons--example'
  );

  expect(result.passes[0].nodes).toHaveLength(1);
  expect(result.violations[0].nodes).toHaveLength(3);
});

it('reports a custom rule from the axe engine config, next to the story config', async () => {
  const { run } = await import('./a11yRunner.ts');
  const { createAxeEngine } = await import('./engines/axe.ts');

  const engine = createAxeEngine({
    name: 'axe-acme',
    config: {
      checks: [
        {
          id: 'acme-no-shout',
          evaluate: (node: Element) => !/^[A-Z ]+$/.test(node.textContent ?? ''),
        },
      ],
      rules: [
        {
          id: 'acme-no-shout',
          selector: 'button',
          any: ['acme-no-shout'],
          metadata: {
            help: 'Buttons must not shout',
            description: 'Use sentence case',
            helpUrl: 'https://example.com/acme-no-shout',
          },
        },
      ],
    },
  });

  document.body.innerHTML = '<button>SAVE NOW</button><button>Save</button>';

  const result = await run(
    { engine, config: { rules: [{ id: 'button-name', enabled: false }] } },
    'buttons--example'
  );

  expect(result.testEngine.name).toBe('axe-acme');
  expect(result.violations.map((v) => [v.id, v.help, v.nodes.length])).toEqual([
    ['acme-no-shout', 'Buttons must not shout', 1],
  ]);
  expect(result.passes.some((p) => p.id === 'button-name')).toBe(false);
});

it('hides the highlight overlay while axe-core evaluates checks, also for a queued check', async () => {
  const { run } = await import('./a11yRunner.ts');

  document.body.innerHTML = '<button>Save</button><div id="storybook-highlights-root"></div>';
  const highlightsRoot = document.getElementById('storybook-highlights-root')!;
  const displayDuringChecks: string[] = [];
  const config = {
    checks: [
      {
        id: 'probe-overlay',
        evaluate: () => {
          displayDuringChecks.push(highlightsRoot.style.display);
          return true;
        },
      },
    ],
    rules: [{ id: 'probe-overlay', selector: 'button', any: ['probe-overlay'] }],
  };
  const options = { runOnly: { type: 'rule' as const, values: ['probe-overlay'] } };

  await Promise.all([run({ config, options }, 'a--one'), run({ config, options }, 'b--two')]);

  expect(displayDuringChecks).toEqual(['none', 'none']);
  expect(highlightsRoot.style.display).toBe('');
});

it("reports violations with axe-core's no-passes reporter", async () => {
  const { run } = await import('./a11yRunner.ts');

  document.body.innerHTML = '<button></button>';

  const result = await run(
    { options: { reporter: 'no-passes', runOnly: ['button-name'] } },
    'buttons--example'
  );

  expect(result.violations.map((v) => v.id)).toEqual(['button-name']);
  expect(result.incomplete).toEqual([]);
  expect(result.passes).toEqual([]);
});

it("keeps axe-core's html: null under noHtml, also without selectors", async () => {
  const { run } = await import('./a11yRunner.ts');

  document.body.innerHTML = '<button></button>';

  const withSelectors = await run(
    { config: { noHtml: true }, options: { runOnly: ['button-name'] } },
    'buttons--example'
  );
  const withoutSelectors = await run(
    { config: { noHtml: true }, options: { runOnly: ['button-name'], selectors: false } },
    'buttons--example'
  );

  expect(withSelectors.violations[0].nodes[0].html).toBeNull();
  expect(withoutSelectors.violations[0].nodes[0].html).toBeNull();
});
