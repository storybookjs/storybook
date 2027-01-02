import { addons, types } from 'storybook/manager-api';

import { getConfig } from './config.ts';
import { ADDON_ID, INSPECTOR_ID, PALETTE_ID, PALETTE_TOOL_ID, SIDEBAR_ID } from './constants.ts';
import { Inspector } from './inspector/Inspector.tsx';
import { PaletteOverlay } from './palette/PaletteOverlay.tsx';
import { PaletteTool } from './palette/PaletteTool.tsx';
import { setPaletteOpen } from './palette/store.ts';
import { SidebarPreference, hideSidebarUnlessPreferred } from './sidebar.ts';

addons.register(ADDON_ID, (api) => {
  const { hideSidebar, commandPalette, inspector } = getConfig();

  if (hideSidebar) {
    hideSidebarUnlessPreferred(api);
    addons.add(SIDEBAR_ID, { type: types.experimental_OVERLAY, render: SidebarPreference });
  }

  if (commandPalette) {
    api.experimental_overrideShortcutAction('search', () => setPaletteOpen(true));
    addons.add(PALETTE_ID, { type: types.experimental_OVERLAY, render: PaletteOverlay });
    addons.add(PALETTE_TOOL_ID, {
      type: types.TOOL,
      title: 'Command palette',
      render: PaletteTool,
    });
  }

  if (inspector) {
    addons.add(INSPECTOR_ID, { type: types.experimental_PANEL_VIEW, render: Inspector });
  }
});
