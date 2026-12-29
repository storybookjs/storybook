import { readFileSync } from 'node:fs';

import { expect } from 'vitest';

import { loadEntries } from './catalog.ts';
import { type CheckContext, checkPlanText } from './plan-check.ts';
import { renderPlan } from './plan-layout.ts';
import { parsePlan } from './plan-parse.ts';
import { Window, type WindowPr } from './window.ts';

export const FIXTURE = readFileSync(new URL('./plan.fixture.md', import.meta.url), 'utf8');

export const pr = (number: number) =>
  `[#${number}](https://github.com/storybookjs/storybook/pull/${number})`;

export const WINDOWS_CHECK =
  'On Windows 11, make a React project with the webpack builder with `npx create-storybook@11.0.0-beta.3 --type react --builder webpack5`, run `npx storybook dev`, and open `http://localhost:6006`: every story renders and none shows `Cannot find module`. Then run `npx storybook build` and open the static build: the stories render there too.';

export const WINDOWS_WHY = 'a fix that only Windows shows, and the sweep runs on Linux';

export const GROUP_CHECK =
  "On Windows 11, in a Vite project whose main file sets `staticDirs: ['../public']`, run `npx storybook build`: every file of `public` is in `storybook-static`.";

export const RTL_CHECK =
  'In a story with a select control, set the page direction to right-to-left and open the controls panel: the chevron of the select does not overlap its text.';

export const RTL_WHY =
  'the sidebar entry shows the tree only, and no repo of the catalog has a select control in a right-to-left story';

export const PROBE =
  'a story file src/AnimationProbe.stories.tsx with one story Fade In whose box fades in with a CSS animation of two seconds';

export const UI_DECISION = `\`sidebar-tree\`; manual for the rest: ${RTL_CHECK} Why: ${RTL_WHY}`;

export const replaced = (text: string, from: string, to: string) => {
  expect(text).toContain(from);
  return text.replace(from, to);
};

export const lineOf = (text: string, needle: string) =>
  text.split('\n').findIndex((line) => line.includes(needle)) + 1;

export const CATALOG = loadEntries();

export const problemsOf = (text: string, context: Partial<CheckContext> = {}) =>
  checkPlanText(text, { catalog: CATALOG, ...context }).problems;

export const windowPr = (pr: Partial<WindowPr> & Pick<WindowPr, 'number' | 'title'>): WindowPr => ({
  area: null,
  status: 'needed',
  labels: [],
  manualTesting: null,
  issues: [],
  ...pr,
});

export const skipPr = (number: number, title: string, area: string) =>
  windowPr({ number, title, area, status: 'skip', labels: ['bug', 'qa:skip'] });

export const WINDOW = Window.parse(
  JSON.parse(readFileSync(new URL('./plan.fixture.window.json', import.meta.url), 'utf8'))
);

// An edit of an entry changes its row in the overview table too, which render derives from it.
export const rendered = (text: string) => {
  try {
    return renderPlan(parsePlan(text));
  } catch {
    return text;
  }
};

export const edited = (from: string, to: string) => rendered(replaced(FIXTURE, from, to));
