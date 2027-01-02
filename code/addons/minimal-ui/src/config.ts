import { addons } from 'storybook/manager-api';

/** The `minimalUi` options of `addons.setConfig()`. */
export interface MinimalUiConfig {
  /** Hide the sidebar until the user shows it. */
  hideSidebar?: boolean;
  /** Open the command palette with the search shortcut, instead of the search in the sidebar. */
  commandPalette?: boolean;
  /** Show all addon panels in one inspector, instead of one tab each. */
  inspector?: boolean;
}

export const getConfig = (): Required<MinimalUiConfig> => ({
  hideSidebar: true,
  commandPalette: true,
  inspector: true,
  ...addons.getConfig().minimalUi,
});
