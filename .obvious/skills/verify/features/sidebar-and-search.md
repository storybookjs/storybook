# Sidebar and search

The sidebar lists every component, story and docs page. A user browses the tree, searches, filters by tag or status, and hides the sidebar or the panel with shortcuts.

## Sub-features

- `sidebar-select` opens an entry and marks it as selected.
- `search-open` focuses search by click and by shortcut.
- `search-results` lists matches and opens one from the keyboard.
- `search-more` expands a list that is longer than the limit.
- `search-empty` says when nothing matches.
- `filter-tags` narrows the tree and survives a reload.
- `shortcut-layout` hides and shows the sidebar and the addon panel.

## How to get to it (user POV)

- Click a row in the tree.
- Click the search field, or press Ctrl+K or Cmd+K.
- Click the filter icon in the search field, or open a link that contains `&tags=`.
- Press Alt+S for the sidebar and Alt+A for the panel.

## Driving it with verify

Preconditions: none.

- **Select.** `verify open /story/example-button--primary`, then `verify click --row example-button--secondary`. `verify expect --url-contains path=/story/example-button--secondary` and `verify expect --row example-button--secondary --attr data-selected=true`.
- **Open search.** `verify press ControlOrMeta+K`. `verify expect --role searchbox --name 'Search for components' --focused`.
- **No match.** `verify fill --role searchbox --name 'Search for components' --value zzzz`. `verify expect --text 'No components found'`.
- **Match.** `verify fill --role searchbox --name 'Search for components' --value typography`. `verify expect --role option --name 'Typography brand'`.
- **Open a result.** `verify press ArrowDown`, `verify expect --role option --name 'Typography brand' --attr aria-selected=true`, `verify press Enter`. The page opens and the tree is back: `verify expect --url-contains path=/docs/brand-typography--docs` and `verify expect --role treegrid --name Stories`.
- **Show more.** The list stops at 50 results. `verify fill --role searchbox --name 'Search for components' --value story`, `verify expect --role option --name 'more results'`, `verify click --role option --name 'more results'`, `verify expect --not --role option --name 'more results'`, `verify expect --role listbox --contains Story`.
- **Clear.** `verify click --role searchbox --name 'Search for components'`, then `verify press Escape`. `verify expect --role searchbox --name 'Search for components' --has-value ''`. A second `verify press Escape` closes search: `verify expect --role treegrid --name Stories`.
- **Filter.** `verify click --role button --name 'Tag filters'` and `verify click --role checkbox --name 'tag filter: component-one'`. `verify expect --url-contains tags=component-one`, `verify expect --row core-tags-config` and `verify expect --not --row core-basics`.
- **Filter survives.** `verify reload`. `verify expect --role button --name '1 active tag filter'` and `verify expect --not --row core-basics`.
- **Clear the filter.** `verify click --role button --name '1 active tag filter'` and `verify click --role button --name 'Clear filters'`. `verify expect --row core-basics`.
- **Hide the sidebar.** `verify press Escape`, then `verify press Alt+S`. `verify expect --not --role treegrid --name Stories`. Bring it back: `verify press Alt+S`, `verify expect --role treegrid --name Stories`.
- **Hide the panel.** `verify open /story/example-button--primary`, `verify expect --role tablist --name 'Available addons'`, `verify press Alt+A`. `verify expect --not --role tablist --name 'Available addons'`. Bring it back: `verify press Alt+A`, `verify expect --role tablist --name 'Available addons'`.

## Gotchas

- Enter does nothing until an arrow key or the pointer highlights a result.
- The tree is virtualized: a row far away is not in the page. `--row` scrolls to it. A `--role row` target does not.
- While search is open, it covers the tree and rows cannot be clicked, also after `Clear search`. Escape closes it.
- A docs page has no addon panel, so test the panel shortcut on a story.
- Shortcuts do nothing while a text field has focus.
- Clearing the filters leaves an empty `tags=` in the URL. Check for the row, not for the parameter.
- `--not --row` also passes for a mistyped id. Check first that the row exists.
