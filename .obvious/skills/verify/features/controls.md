# Controls

The Controls panel lists a component's props with an editor for each. A user edits a value and sees the story change, shares the result as a link, resets it, or saves it to the story file.

## Sub-features

- `controls-edit` changes the story in the canvas as the user types.
- `controls-url` keeps the changed args in the URL, so a link or a reload shows the same story.
- `controls-reset` returns every arg to the story's value and clears the URL.
- `controls-save` writes the changed args to the story file.
- `controls-docgen` lists props from the component's types, and follows an edit to them.

## How to get to it (user POV)

- Open a story and choose the `Controls` tab in the addon panel. It is the default tab.
- Open a docs page and use the controls table under the first story.
- Open a link that contains `&args=`.

## Driving it with verify

Preconditions: `code/addons/onboarding/example-stories/Button.stories.tsx` has no uncommitted changes.

- **Open.** `verify open /story/example-button--primary`, then `verify expect --in preview --role button --name Button --exact`.
- **Edit.** `verify expect --not --in preview --role button --name 'Verify me'`, then `verify fill --within 'role=row[name=/^label/]' --role textbox --value 'Verify me'`. The canvas button is renamed: `verify expect --in preview --role button --name 'Verify me'`.
- **URL.** `verify expect --url-contains 'args=label:Verify+me'`.
- **Reload.** `verify reload`, then `verify expect --in preview --role button --name 'Verify me'`.
- **Reset.** `verify click --role button --name 'Reset controls'`. Then `verify expect --not --url-contains args=` and `verify expect --in preview --role button --name Button --exact`.
- **Save.** `verify fill --within 'role=row[name=/^label/]' --role textbox --value 'Verify me'`, then `verify click --role button --name 'Save changes to story'`. `verify expect --text 'Story saved'` and `verify expect --file code/addons/onboarding/example-stories/Button.stories.tsx --contains 'Verify me'`. Restore: `git checkout -- code/addons/onboarding/example-stories/Button.stories.tsx`.
- **Link.** `verify open '/story/example-button--primary&args=label:Linked'`, then `verify expect --in preview --role button --name Linked`.
- **Props.** `verify expect --role row --name 'backgroundColor'`. The row comes from the component's types.

## Gotchas

- The save bar buttons are named `Save changes to story` and `Create new story with these settings`. Their visible text differs.
- The save bar and the URL lag behind the canvas a little. Check the canvas first.
- Saving formats the whole story file, so the diff is larger than one line.
- A placeholder row named `propertyName` means the props are still loading.
