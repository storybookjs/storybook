import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

import { z } from 'zod';

const PLAYWRIGHT_LABEL = 'org.js.storybook.ecosystem-qa.playwright';

const Labels = z.record(z.string(), z.string()).nullable();

const READ_ME = 'Build it as ecosystem-qa/README.md says.';

// A Playwright of another version than the image's finds no browser in it.
export const playwrightProblem = (
  image: string,
  label: string | undefined,
  installed: string
): string | undefined => {
  if (label === installed) {
    return undefined;
  }
  const built =
    label === undefined ? `has no ${PLAYWRIGHT_LABEL} label` : `has Playwright ${label}`;
  return `The image ${image} ${built}, and ecosystem-qa has Playwright ${installed}. Build the image again as ecosystem-qa/README.md says.`;
};

const jsonOf = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

export const inspectedImageProblem = (
  image: string,
  inspect: { status: number | null; stdout: string; stderr: string; error?: Error },
  installed: string
): string | undefined => {
  if (inspect.error || inspect.status !== 0) {
    const reason =
      inspect.error?.message ?? (inspect.stderr.trim() || `exit status ${inspect.status}`);
    return `Docker cannot read the image ${image} (${reason}). ${READ_ME}`;
  }
  const labels = Labels.safeParse(jsonOf(inspect.stdout));
  if (!labels.success) {
    return `Docker printed ${JSON.stringify(inspect.stdout.trim())} instead of the labels of the image ${image}. ${READ_ME}`;
  }
  return playwrightProblem(image, labels.data?.[PLAYWRIGHT_LABEL], installed);
};

export const sandboxImageProblem = (image: string): string | undefined =>
  inspectedImageProblem(
    image,
    spawnSync('docker', ['image', 'inspect', '--format', '{{json .Config.Labels}}', image], {
      encoding: 'utf8',
    }),
    createRequire(import.meta.url)('playwright/package.json').version
  );
