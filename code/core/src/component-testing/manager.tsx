import React from 'react';

import { projectRelativePath } from 'storybook/internal/router';
import { AddonPanel } from 'storybook/internal/components';

import { type Combo, Consumer, addons, types } from 'storybook/manager-api';

import { Panel } from './components/Panel.tsx';
import { PanelTitle } from './components/PanelTitle.tsx';
import { listenForRenderLifecycle } from './components/renderLifecycle.ts';
import { ADDON_ID, PANEL_ID } from './constants.ts';
import { isInteractionsDisabled } from './utils.ts';

export default addons.register(ADDON_ID, (api) => {
  if (globalThis?.FEATURES?.interactions) {
    listenForRenderLifecycle(api);

    const filter = ({ state }: Combo) => {
      const origin = (state.refId && state.refs[state.refId]?.url) || document.location.origin;
      const { pathname, search = '' } = state.location;
      const relative = projectRelativePath(state.path);
      const path =
        pathname +
        (relative !== state.path
          ? search.replace(state.path, relative)
          : state.refId
            ? search.replace(`/${state.refId}_`, '/')
            : search);
      return {
        refId: state.refId,
        storyId: state.storyId,
        storyUrl: origin + path,
      };
    };

    addons.add(PANEL_ID, {
      type: types.PANEL,
      title: () => <PanelTitle />,
      match: ({ viewMode }) => viewMode === 'story',
      disabled: isInteractionsDisabled,
      render: ({ active }) => {
        return (
          <AddonPanel active={!!active}>
            <Consumer filter={filter}>{(props) => <Panel {...props} />}</Consumer>
          </AddonPanel>
        );
      },
    });
  }
});
