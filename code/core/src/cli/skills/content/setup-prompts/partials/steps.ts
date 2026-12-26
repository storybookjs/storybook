import { getMswInitCommand, getVitestStorybookRunCommand } from 'storybook/internal/common';

import { dedent } from 'ts-dedent';

import type { ProjectInfo } from '../../../project-info.ts';
import { isReactProject } from '../../setup-utils/is-react-project.ts';
import type { SetupInstructionsContext as InstructionsContext } from '../types.ts';
import {
  getInteractionPlayExample,
  getMainConfigExample,
  getPortalDecoratorExample,
  getPreviewExample,
  getStoryExample,
} from './examples.ts';

export function discoveryStepStrict(
  projectInfo: ProjectInfo,
  { tsx }: InstructionsContext
): { title: string; body: string } {
  const isReact = isReactProject(projectInfo);

  return {
    title: 'Discover the runtime (≤12 reads)',
    body: dedent`
      Identify, in this order:

    - \`index.html\` — \`<link rel="stylesheet">\` tags, inline \`<style>\` blocks, fonts, and any \`<div id="...">\` mount or portal roots that aren't created by JS
    - ${isReact ? `entry file (\`main.${tsx}\` / \`index.${tsx}\`) — providers wrapping \`<App />\`, root CSS imports` : 'application entry file — framework initialization, shared services or providers, root CSS imports'}
    - ${isReact ? `\`App.${tsx}\` — top-level layout, router usage, providers it consumes` : 'root component — top-level layout, router usage, shared state and services it consumes'}
    - ${isReact ? 'providers / context files — what they expose' : 'shared state / service configuration — what it exposes'}
    - root CSS — global styles, CSS variables, theme tokens (both JS-imported CSS **and** anything linked from \`index.html\`), and how the theme is switched (class or \`data-*\` on \`<html>\`${isReact ? ', provider' : ''})
    - ${isReact ? 'data hooks — `fetch(...)`, `useQuery`, `axios`, etc.' : 'data fetching — network clients, services, and query utilities'} (capture base URL + endpoints actually called during render)
    - browser state actually read at render — \`localStorage\`/\`sessionStorage\`/cookie keys
    - portal targets — ${isReact ? '`createPortal(...)` and the DOM ids it mounts to' : 'content rendered outside the component root and the DOM ids it targets'} (e.g. \`#modal-root\`)
    - 1–2 real page or feature components (your story source-of-truth for ${isReact ? 'JSX' : 'component usage'} patterns)

    Stop reading once you can answer: *"What providers, CSS, browser state, and network calls must the preview supply for a typical page to render?"*
  `,
  };
}

export function discoveryStepRelaxed(
  projectInfo: ProjectInfo,
  { tsx }: InstructionsContext
): { title: string; body: string } {
  const isReact = isReactProject(projectInfo);

  return {
    title: 'Discover the runtime (≤40 reads)',
    body: dedent`
      Identify, in this order:

    - \`index.html\` — \`<link rel="stylesheet">\` tags, inline \`<style>\` blocks, fonts, and any \`<div id="...">\` mount or portal roots that aren't created by JS
    - ${isReact ? `entry file (\`main.${tsx}\` / \`index.${tsx}\`) — providers wrapping \`<App />\`, root CSS imports` : 'application entry file — framework initialization, shared services or providers, root CSS imports'}
    - ${isReact ? `\`App.${tsx}\` — top-level layout, router usage, providers it consumes` : 'root component — top-level layout, router usage, shared state and services it consumes'}
    - ${isReact ? 'providers / context files — what they expose' : 'shared state / service configuration — what it exposes'}
    - root CSS — global styles, CSS variables, theme tokens (both JS-imported CSS **and** anything linked from \`index.html\`)
    - ${isReact ? 'data hooks — `fetch(...)`, `useQuery`, `axios`, etc.' : 'data fetching — network clients, services, and query utilities'} (capture base URL + endpoints actually called during render)
    - browser state actually read at render — \`localStorage\`/\`sessionStorage\`/cookie keys
    - portal targets — ${isReact ? '`createPortal(...)` and the DOM ids it mounts to' : 'content rendered outside the component root and the DOM ids it targets'} (e.g. \`#modal-root\`)
    - 1–20 real page or feature components (your story source-of-truth for ${isReact ? 'JSX' : 'component usage'} patterns)

    Stop reading once you can answer: *"What providers, CSS, browser state, and network calls must the preview supply for a typical page to render? What surrounding context do components need to render?"*
  `,
  };
}

function missingVitestAddonNote(
  { addons }: ProjectInfo,
  packageManager: InstructionsContext['packageManager']
): string {
  if (addons.includes('@storybook/addon-vitest')) {
    return '';
  }
  const add = packageManager.getPackageCommand([
    'storybook',
    'add',
    '@storybook/addon-vitest',
    '--yes',
  ]);
  return `This project doesn't have \`@storybook/addon-vitest\` yet, which runs stories as tests. Add it first with \`${add}\`; the steps below need it.\n\n`;
}

export function verifyStep(
  projectInfo: ProjectInfo,
  { packageManager, tsx }: InstructionsContext
): { title: string; body: string } {
  const vitestRunAll = getVitestStorybookRunCommand(packageManager);
  const vitestRunFile = getVitestStorybookRunCommand(packageManager, `path/to/Foo.stories.${tsx}`);

  return {
    title: `Verify in one batch, then iterate only on failures`,
    body:
      missingVitestAddonNote(projectInfo, packageManager) +
      dedent`**Read this rule once before running anything:** the first vitest invocation must run **all** the new stories together. No single-file runs before the batch.

    \`\`\`bash
    ${vitestRunAll}
    \`\`\`

    Then run the project's TypeScript check (use the script from \`package.json\` — typically \`tsc --noEmit\` or \`${packageManager.getRunCommand('typecheck')}\`). Read the raw output once; don't pipe it through repeated \`grep\`/\`head\` invocations to slice it.

    For each failure:

    1. Read the error.
    2. If multiple stories share the failure, fix the shared preview setup, not the stories.
    3. Re-run vitest **only for the affected file(s)**: \`${vitestRunFile}\`.
    4. Repeat until the file passes, then move on. Cap retries at ~5 per file — if it still fails, leave \`'needs-work'\` tag to inform the user.
    5. When you keep failing on a story, play function, etc., do not substitute it for easier content that contributes less to codebase understanding.

    **After a file passes**, edit its meta and remove \`'needs-work'\` so its tags become \`['ai-generated']\`. Files you couldn't fix keep \`['ai-generated', 'needs-work']\` — move on, don't loop forever.`,
  };
}

export function verifyWithAllowedFailureStep(
  projectInfo: ProjectInfo,
  { packageManager, tsx }: InstructionsContext
): { title: string; body: string } {
  const vitestRunAll = getVitestStorybookRunCommand(packageManager);
  const vitestRunFile = getVitestStorybookRunCommand(packageManager, `path/to/Foo.stories.${tsx}`);

  return {
    title: `Verify in one batch, then iterate only on failures`,
    body:
      missingVitestAddonNote(projectInfo, packageManager) +
      dedent`**Read this rule once before running anything:** the first vitest invocation must run **all** the new stories together. No single-file runs before the batch.

    \`\`\`bash
    ${vitestRunAll}
    \`\`\`

    Then run the project's TypeScript check (use the script from \`package.json\` — typically \`tsc --noEmit\` or \`${packageManager.getRunCommand('typecheck')}\`). Read the raw output once; don't pipe it through repeated \`grep\`/\`head\` invocations to slice it.

    For each failure:

    1. Read the error.
    2. If multiple stories share the failure, fix the shared preview setup, not the stories.
    3. In subsequent runs, re-run Vitest **only for the affected file(s)**: \`${vitestRunFile}\`.
    4. Fix any TypeScript issues needed for story files to pass, then re-run TS and Vitest only for those files. Repeat until files pass, or until you have tried 5 times.
    5. If a story file still fails after those retries, leave the file tagged \`'needs-work'\` and move on — do not keep chasing project-wide TS errors caused by preserved \`'needs-work'\` files.
    6. When you keep failing on a story, play function, etc., do not substitute it for easier content that contributes less to codebase understanding.
    **After a file passes**, edit its meta and remove \`'needs-work'\` so its tags become \`['ai-generated']\`. Files you couldn't fix keep \`['ai-generated', 'needs-work']\` — move on, don't loop forever.`,
  };
}

export function cleanupStep(
  { needsUserOnboarding }: ProjectInfo,
  ctx: InstructionsContext
): { title: string; body: string } {
  const onboardingInstructions = needsUserOnboarding
    ? 'You must preserve the components, CSS, stories and MDX docs initially created by Storybook, as they are required for user onboarding in the UI.'
    : "If you managed to write successful stories, delete the examples that `storybook init` generated (a `stories/` folder with `Configure.mdx` next to `Button`, `Header`, and `Page`). Don't delete any other stories.";

  return {
    title: `Clean up`,
    body: `Before finishing, remove debug code, broad mocks added during diagnosis, unused deps, and eval artifacts. ${onboardingInstructions}`,
  };
}

export function monorepoStep(
  projectInfo: ProjectInfo,
  ctx: InstructionsContext
): { title: string; body: string } {
  return {
    title: 'Monorepo preparation',
    body: dedent`Build any local monorepo dependencies identified during discovery, and keep track of existing errors in the codebase unrelated to the package changes you'll make.`,
  };
}

export function buildSharedPreviewStep(
  projectInfo: ProjectInfo,
  { configDir, tsx }: InstructionsContext
): { title: string; body: string } {
  const isReact = isReactProject(projectInfo);

  return {
    title: 'Build the shared preview',
    body: dedent`    Set up Storybook **once** so most stories work without per-story setup. **Edit the existing \`${configDir}/preview.${tsx}\`** (created by \`storybook init\`) — add to its existing config object, don't replace it. Add MSW only if a selected story makes network requests. Add MockDate only if a selected story's rendered output depends on the current date or time. Omit their imports and hooks otherwise.

    The example below shows both optional paths. Merge only the pieces the selected stories need into what's already there:

    ${getPreviewExample(projectInfo)}

    Rules for the preview:

    - ${isReact ? "Use the **real** provider tree and the **real** root CSS import. Don't invent providers." : "Use the **real** application setup and the **real** root CSS import. Configure shared services, plugins, routing, and state using the installed framework's setup APIs. Don't invent providers."}
    - If the app's CSS is loaded via \`<link>\` in \`index.html\` (rather than imported in JS), import the same file from preview so stories render with the same styles.
    - Seed only the specific browser-state keys the app actually reads. Do **not** clear all of \`localStorage\`/\`sessionStorage\`/cookies, and do not reset Storybook's own state.
    - Use \`mockdate\` only when render output depends on the date.
    - Do not mock \`window\`, \`document\`, \`navigator\`, observers, or \`fetch\` directly.
    `,
  };
}

export function buildPortalStep(
  projectInfo: ProjectInfo,
  { configDir, tsx }: { configDir: string; tsx: string }
): { title: string; body: string } {
  const isReact = isReactProject(projectInfo);

  return {
    title: 'Portals (in a decorator, not \`preview-body.html\`)',
    body: dedent`If you found ${isReact ? "`createPortal(..., document.getElementById('foo'))`" : 'content rendered into a separate DOM target'} in discovery, **add a decorator in \`${configDir}/preview.${tsx}\` that creates the portal root** before the story renders. Do not use \`preview-body.html\`.

    ${getPortalDecoratorExample(projectInfo)}

    Add this decorator to the \`decorators\` array of your preview config. Skip this step entirely if portals only target \`document.body\`.`,
  };
}

export function mswStep(
  projectInfo: ProjectInfo,
  { configDir, mockDateInstall, mswInstall, packageManager, ts }: InstructionsContext
): { title: string; body: string } {
  const mswInit = getMswInitCommand(packageManager);
  const mswAddonAdd = packageManager.getPackageCommand([
    'storybook',
    'add',
    'msw-storybook-addon@3',
  ]);
  const csfNextNote = projectInfo.hasCsfFactoryPreview
    ? `

    If \`storybook add\` injects \`import * as mswStorybookAddon from 'msw-storybook-addon/preview'\` and a \`mswStorybookAddon\` entry into your \`definePreview\` \`addons\`, remove both — that form breaks TypeScript inference for the entire preview. Register the addon with \`addonMsw()\` as shown below instead.
`
    : '';

  return {
    title: 'Add only the test infrastructure the selected stories need',
    body: `If a selected story makes network requests during rendering or interaction, register \`msw-storybook-addon\` with \`storybook add\` (which also adds it to the \`addons\` field of \`${configDir}/${projectInfo.mainConfigFile}\`), install MSW, and generate the worker script:

    \`\`\`bash
    ${mswAddonAdd}
    ${mswInstall}
    ${mswInit}
    \`\`\`
${csfNextNote}
    Make sure \`${configDir}/${projectInfo.mainConfigFile}\` serves \`./public\`:

    ${getMainConfigExample(projectInfo)}

    Put handlers in \`${configDir}/msw-handlers.${ts}\`. Cover only the endpoints your stories will exercise — no catch-alls.

    \`\`\`${ts}
    // ${configDir}/msw-handlers.${ts}
    import { http, HttpResponse } from 'msw';

    export const mswHandlers = [
      http.get('https://api.example.com/products', () =>
        HttpResponse.json({ items: [{ id: 'p1', name: 'Example', price: 42 }] })
      ),
    ];
    \`\`\`

    If a selected story's rendered output depends on the current date or time, install MockDate and configure it in \`beforeEach\`:

    \`\`\`bash
    ${mockDateInstall}
    \`\`\`

    If neither condition applies, skip this step. Do not create an empty MSW handler file or install unused dependencies.
`,
  };
}

export function themesStep(
  projectInfo: ProjectInfo,
  { configDir, packageManager, ts, tsx }: InstructionsContext
): { title: string; body: string } {
  const isReact = isReactProject(projectInfo);
  const themesAddonAdd = packageManager.getPackageCommand([
    'storybook',
    'add',
    '@storybook/addon-themes',
    '--skip-postinstall',
    '--yes',
  ]);
  const previewPath = `${configDir}/preview.${tsx}`;
  const registerAddon = projectInfo.addons.includes('@storybook/addon-themes')
    ? `the Themes addon is already registered, so check that the decorator in \`${previewPath}\` matches the switch and add it to \`decorators\` if it is missing:`
    : `run \`${themesAddonAdd}\` (\`--skip-postinstall\` avoids a wizard), then add the one decorator that matches the switch to \`decorators\` in \`${previewPath}\`:`;
  // Apps that theme only through a framework plugin (Vuetify, Angular Material, ...) get no
  // decorator: the JSX provider decorator is React-only, and the step skips them.
  const decorators = [
    `withThemeByClassName({ themes: { light: '', dark: 'dark' }, defaultTheme: 'light' }) // <html class="dark">`,
    `withThemeByDataAttribute({ themes: { light: 'light', dark: 'dark' }, defaultTheme: 'light', attributeName: 'data-theme' }) // <html data-theme="dark">`,
    ...(isReact
      ? [
          `withThemeFromJSXProvider({ themes: { light: lightTheme, dark: darkTheme }, defaultTheme: 'light', Provider: ThemeProvider }) // the app's own theme objects and provider`,
        ]
      : []),
  ].join('\n');

  return {
    title: 'Wire themes and backgrounds',
    body: dedent`
    Skip this step when discovery found neither a theme switch nor CSS variables for background colors.

    **Themes.** If the root CSS switches themes with a class or a data attribute on \`<html>\`${isReact ? ', or the app passes a theme object to a provider' : ''}, ${registerAddon}

    \`\`\`${ts}
    import { withThemeByClassName, withThemeByDataAttribute${isReact ? ', withThemeFromJSXProvider' : ''} } from '@storybook/addon-themes';

    ${decorators}
    \`\`\`

    **Backgrounds.** Expose the theme's background variables as backgrounds, so the canvas follows the selected theme. Pick the 2–5 variables the CSS uses for page and surface backgrounds (page, card, sunken, inverse; not accent colors), name each option after its variable, and default to the page background:

    \`\`\`${ts}
    parameters: {
      backgrounds: {
        options: {
          page: { name: 'bg-page', value: 'var(--bg-page)' },
          card: { name: 'bg-card', value: 'var(--bg-card)' },
        },
      },
    },
    initialGlobals: { backgrounds: { value: 'page' } },
    \`\`\`

    If the themes set background colors literally instead of through variables, declare the background variables yourself through \`previewHead\` in \`${configDir}/${projectInfo.mainConfigFile}\`, giving each one a value under every theme selector, and reference those.
    `,
  };
}

export function writeStoriesStep(
  projectInfo: ProjectInfo,
  { tsx }: InstructionsContext
): { title: string; body: string } {
  const isReact = isReactProject(projectInfo);

  return {
    title: 'Write up to 10 story files (in one batch)',
    body: dedent`

    This step has **two required deliverables**:

    a. Up to 10 colocated \`*.stories.${tsx}\` files for meaningful targets in the codebase.
    b. **Exactly one \`CssCheck\` story** added to one of those files (spec below). This step is not complete without it.

    **Substep a — pick targets and write the files.** Pick ~10 meaningful targets from the real codebase (low-level reusable → page components). Skip subcomponents, hooks, contexts, helpers, and \`App\` itself when real page components exist.

    Each story file: ~3 exports for typical components, up to ~10 when warranted by real usage. Copy ${isReact ? 'JSX' : 'component usage'} patterns from real pages/routes/tests. If a component already has a story file, add your stories to that file instead of writing a second one.

    **Tag every new story file with \`['ai-generated', 'needs-work']\` from the start.** You will remove \`'needs-work'\` only after vitest confirms the file passes. This way, anything not yet verified — including stories you ran out of time to fix — stays correctly marked.

    ${getStoryExample(projectInfo)}

    Story rules:

    - Start every meta with \`tags: ['ai-generated', 'needs-work']\`.
    - Show all imports explicitly.
    - Don't add a custom \`title\`.
    - Don't build large story-specific harnesses — fix preview instead.
    - Don't create new app components.

    **Substep b — add the single \`CssCheck\` story.** Before you finish this step, pick **one** visually distinctive component from the files you just wrote and add a \`CssCheck\` export to that file. Exactly **one** \`CssCheck\` across the whole project — not one per file. This step is not complete until the story exists.

    Why it's mandatory: \`toBeVisible\` passes on an unstyled component. A concrete \`getComputedStyle\` value is the only proof that the shared preview actually loaded the app's CSS — without it, you have no idea whether your stories are rendering correctly.

    How: read a real styling value from the component's source (e.g. a hex color in ${isReact ? 'styled-components' : 'a stylesheet'}, a Tailwind class like \`bg-blue-600\`, a CSS variable from the theme), and assert the resolved \`getComputedStyle\` value:

    \`\`\`${tsx}
    export const CssCheck${projectInfo.language === 'ts' ? ': Story' : ''} = {
      ${isReact ? "args: { children: 'Submit' }," : '...Primary,'}
      play: async ({ canvas }) => {
        const button = canvas.getByRole('button'${isReact ? ', { name: /submit/i }' : ''});
        // PrimaryButton uses bg-blue-600 — fails if Tailwind / global CSS did not load.
        await expect(getComputedStyle(button).backgroundColor).toBe('rgb(37, 99, 235)');
      },
    };
    \`\`\`
    `,
  };
}

export function writeStoriesWithAllowedFailuresStep(
  projectInfo: ProjectInfo,
  { tsx }: InstructionsContext
): { title: string; body: string } {
  const isReact = isReactProject(projectInfo);

  return {
    title: 'Write up to 10 story files (in one batch)',
    body: dedent`

    This step has **two required deliverables**:

    a. Up to 10 colocated \`*.stories.${tsx}\` files for meaningful targets in the codebase.
    b. **Exactly one \`CssCheck\` story** added to one of those files (spec below). This step is not complete without it.

    **Substep a — pick targets and write the files.** Pick ~10 meaningful targets from the real codebase (low-level reusable → page components). Skip subcomponents, hooks, contexts, helpers, and \`App\` itself when real page components exist.

    Each story file: ~3 exports for typical components, up to ~10 when warranted by real usage. Copy ${isReact ? 'JSX' : 'component usage'} patterns from real pages/routes/tests. If a component already has a story file, add your stories to that file instead of writing a second one.

    **Tag every new story file with \`['ai-generated', 'needs-work']\` from the start.** You will remove \`'needs-work'\` only after vitest confirms the file passes, and you will leave the tag if the file is not fully functional at the end of your self-healing loop.

    ${getStoryExample(projectInfo)}

    Story rules:

    - Start every meta with \`tags: ['ai-generated', 'needs-work']\`.
    - Show all imports explicitly.
    - Don't add a custom \`title\`.
    - Don't build large story-specific harnesses — fix preview instead.
    - Don't create new app components.

    **Substep b — add the single \`CssCheck\` story.** Before you finish this step, pick **one** visually distinctive component from the files you just wrote and add a \`CssCheck\` export to that file. Exactly **one** \`CssCheck\` across the whole project — not one per file. This step is not complete until the story exists.

    Why it's mandatory: \`toBeVisible\` passes on an unstyled component. A concrete \`getComputedStyle\` value is the only proof that the shared preview actually loaded the app's CSS — without it, you have no idea whether your stories are rendering correctly.

    How: read a real styling value from the component's source (e.g. a hex color in ${isReact ? 'styled-components' : 'a stylesheet'}, a Tailwind class like \`bg-blue-600\`, a CSS variable from the theme), and assert the resolved \`getComputedStyle\` value:

    \`\`\`${tsx}
    export const CssCheck${projectInfo.language === 'ts' ? ': Story' : ''} = {
      ${isReact ? "args: { children: 'Submit' }," : '...Primary,'}
      play: async ({ canvas }) => {
        const button = canvas.getByRole('button'${isReact ? ', { name: /submit/i }' : ''});
        // PrimaryButton uses bg-blue-600 — fails if Tailwind / global CSS did not load.
        await expect(getComputedStyle(button).backgroundColor).toBe('rgb(37, 99, 235)');
      },
    };
    \`\`\`
    `,
  };
}

export function interactionPlayStep(
  projectInfo: ProjectInfo,
  { tsx }: InstructionsContext
): { title: string; body: string } {
  return {
    title: `Add \`play\` functions only where they prove something non-trivial`,
    body: dedent`
    **Do not put a \`play\` on every story.** A \`play\` is worth writing only when it asserts something the rendered output alone doesn't already prove. Prefer one good \`play\` per file over five redundant ones.

    Write a \`play\` when it can verify:

    - an **interaction** (form fill + submit, click → menu opens, tab change reveals panel)
    - **async data** actually arrived from MSW (waiting for mocked content to replace a spinner)
    - a **portal** rendered into the right root (query via \`canvasElement.ownerDocument\`)
    - a **CSS-driven state** that matters semantically (e.g. theme color, disabled styling, layout that confirms the global stylesheet loaded)
    - **accessibility** that the component is responsible for (correct role/label exposure)

    **Skip \`play\` entirely** when a story is just a static variant of the same component (different \`args\`, no new behavior). Repeating \`getByRole(...).toBeVisible()\` across \`Clear\`, \`Large\`, \`WithIcon\` etc. is redundant — the render itself already fails the test if the component throws or doesn't mount.

    **Smoke plays must prove something the render alone doesn't.** A play that does only \`await expect(canvas.getByRole('button')).toBeVisible()\` adds nothing — the render already failed if the button didn't mount. Acceptable smoke plays assert one of:

    - an **aria attribute reflecting state** (\`aria-expanded\`, \`aria-disabled\`, \`aria-checked\`, \`aria-current\`)
    - a **prop value rendered as text or attribute** (e.g. \`args.label\` appears in the DOM, \`href\` matches \`args.to\`)
    - **async content arriving** (\`findBy*\`, \`waitFor\` — proves the loader/MSW handler actually resolved)
    - a **portal mounting in the right root** (queried via \`canvasElement.ownerDocument.body\`)

    If none of those apply, skip the \`play\` and rely on the render itself.

    Concretely, in a \`Button.stories.${tsx}\` with \`Primary\`, \`Clear\`, \`Large\`, \`WithIcon\`:

    - \`Primary\` — keep one smoke \`play\` (one is enough for the file).
    - \`Clear\`, \`Large\`, \`WithIcon\` — **no \`play\`**. They're variant-only stories.

    (The single \`CssCheck\` story for the whole project was added in Step 5 — don't add another one here.)

    Imports & play context — get this right or vitest will fail in subtle ways:

    - \`expect\` and \`waitFor\` come from \`'storybook/test'\` — import those.
    - \`canvas\`, \`userEvent\`, and \`canvasElement\` come from the **play arguments**: \`async ({ canvas, userEvent, canvasElement }) => { ... }\`. **Do not** \`import { userEvent } from 'storybook/test'\` and **do not** write \`const canvas = within(canvasElement)\` — both are already provided.
    - For **portal queries only**, query via \`canvasElement.ownerDocument.body\`. You may import \`within\` from \`'storybook/test'\` for that case (e.g. \`within(canvasElement.ownerDocument.body).findByTestId(...)\`). Don't use \`within\` for anything else.

    ${getInteractionPlayExample(projectInfo)}`,
  };
}
