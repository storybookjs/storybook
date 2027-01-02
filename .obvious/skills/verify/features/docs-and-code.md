# Docs pages and the Code panel

A docs page shows a component's stories, props and source on one page. The Code panel shows the source of the current story. Both snippets follow the args the user sets.

## Sub-features

- `docs-page` renders the stories, the props table and the table of contents.
- `docs-source` shows and hides the snippet of a story.
- `docs-live` updates the snippet and the story when the user edits a control.
- `code-panel` shows the snippet of the current story, and updates it with the args.
- `code-hot-update` follows an edit to the story file without a restart.

## How to get to it (user POV)

- Choose the `Docs` entry of a component in the sidebar.
- Open a story and choose the `Code` tab in the addon panel.
- Open a `/docs/<id>` link.

## Driving it with verify

Preconditions: `code/addons/docs/template/stories/codePanel/index.stories.tsx` has no uncommitted changes.

- **Code panel.** `verify open /story/addons-docs-codepanel--default` and `verify click --role tab --name Code --exact`. `verify expect --within '#storybook-panel-root' --selector pre --contains 'label="e2eStoryDocsBefore"'`.
- **Code follows args.** `verify click --role tab --name Controls`, `verify fill --within 'role=row[name=/^label/]' --role textbox --value LiveOne`, `verify click --role tab --name Code --exact`. `verify expect --within '#storybook-panel-root' --selector pre --contains 'label="LiveOne"'`.
- **Docs page.** `verify open /docs/addons-docs-codepanel--docs`. `verify expect --in preview --role heading --name codePanel` and `verify expect --in preview --selector .sbdocs-preview --nth 0 --contains 'label="e2eStoryDocsBefore"'`.
- **Docs follow args.** `verify fill --in preview --within 'role=row[name=/^label/]' --role textbox --value LiveTwo`. `verify expect --in preview --selector .sbdocs-preview --nth 0 --contains 'label="LiveTwo"'` and `verify expect --in preview --role button --name LiveTwo`.
- **Hide the source.** The page shows this story twice, each with its source. `verify expect --in preview --selector '.sbdocs-preview pre' --count 2`, `verify click --in preview --role switch --name 'Hide code' --nth 0`, `verify expect --in preview --selector '.sbdocs-preview pre' --count 1`.
- **Hot update.** Edit the story file, without a restart. `perl -pi -e 's/e2eStoryDocsBefore/e2eEdited/' code/addons/docs/template/stories/codePanel/index.stories.tsx`. `verify expect --timeout 30000 --in preview --role button --name e2eEdited`. Restore: `git checkout -- code/addons/docs/template/stories/codePanel/index.stories.tsx`.

## Gotchas

- `--name Code` without `--exact` can match other names.
- Most stories start with their source hidden, behind a `Show code` switch. This page shows the first one.
- Args do not carry over from a story to its docs page when you `open` it by link.
- Internal stories show `globalThis.__TEMPLATE_COMPONENTS__.Button` as the component name. That is expected here.
