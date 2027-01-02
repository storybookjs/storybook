# Storybook Minimal UI addon

Gives your stories the whole screen. This addon hides the sidebar, opens a command palette to find components, stories, docs, and commands, and shows every addon panel in one inspector.

## Installation

```sh
npx storybook add @storybook/addon-minimal-ui
```

## Usage

- **Find anything:** press <kbd>⌘</kbd> <kbd>K</kbd> (<kbd>Ctrl</kbd> <kbd>K</kbd> on Windows and Linux), or select the search button in the toolbar. The palette uses the keys you chose for search in Storybook's shortcut settings.
- **Browse:** before you type, the palette shows your folders, components, and stories in columns, starting at the open story. Move with the arrow keys and press <kbd>Enter</kbd> to open a story. The first column also leads to commands and the stories you opened last.
- **Bring back the sidebar:** press <kbd>Alt</kbd> <kbd>S</kbd>, or select the menu button in the toolbar. Storybook remembers your choice.

## Configuration

Turn off any part in `.storybook/manager.ts`:

```ts
import { addons } from 'storybook/manager-api';

addons.setConfig({
  minimalUi: {
    hideSidebar: true,
    commandPalette: true,
    inspector: true,
  },
});
```

Learn more about Storybook at [storybook.js.org](https://storybook.js.org/?ref=readme).
