import { addons } from 'storybook/manager-api';

import { registerService } from '../../manager.ts';
import { storyComponentsServiceDef } from './definition.ts';

const ADDON_ID = 'core/story-components';

export default addons.register(ADDON_ID, () => {
  if (globalThis.FEATURES?.docgenServer) {
    registerService(storyComponentsServiceDef);
  }
});
