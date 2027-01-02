# Component tests

A user runs the component tests of a story, a component or the whole project from the sidebar, and sees the results there and in the Interactions panel.

## Sub-features

- `tests-component` runs the tests of one component from its context menu.
- `tests-status` marks each tested story with its result.
- `tests-interactions` lists the steps of a story's play function.
- `tests-all` runs every test from the testing module.

## How to get to it (user POV)

- Hover a sidebar row, open its context menu, and choose `Start test run`.
- Choose `Run tests` in the testing module at the bottom of the sidebar.
- Open a story with a play function and choose the `Interactions` tab.

## Driving it with verify

Preconditions: none. The run uses the same Chromium as the driver.

- **Open the menu.** `verify open /story/example-button--primary`, `verify hover --row example-button`, then `verify click --within '[data-item-id="example-button"]' --role button --name 'Open context menu'`. `verify expect --within role=dialog --text 'Not run'`.
- **Run.** `verify click --within role=dialog --role button --name 'Start test run'`. `verify expect --timeout 60000 --within role=dialog --text 'Ran 4 tests'` and `verify expect --within role=dialog --role button --name 'Component tests passed'`.
- **Status.** `verify press Escape`. Every story of the component carries its result: `verify expect --within '[data-item-id="example-button--primary"]' --role img --name 'Test status: success'`.
- **Interactions.** `verify open /story/addons-vitest-basics--callback` and `verify click --role tab --name Interactions`. `verify expect --within '#storybook-panel-root' --selector '[aria-label^="Story status:"]' --contains Pass`.

## Gotchas

- The first run starts Vitest and takes about 10 s.
- `Run tests` runs well over a thousand tests. Use the context menu unless the change is about the full run, and `verify skip` `tests-all` when you leave it out.
- The number of tests is the number of stories of `Example/Button`. It changes when a story is added there.
- Stories tagged `!vitest`, such as `addons-vitest-basics`, are not part of a run.
