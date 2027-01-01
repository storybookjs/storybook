import type { CsfObject } from 'storybook/internal/csf-tools';

import picocolors from 'picocolors';

import { readForEdit } from '../helpers/edit-parsed-file.ts';
import type { Fix } from '../types.ts';

const legacyPath = ['parameters', 'viewport', 'defaultViewport'];

// A viewport global won over the parameter, so one set on the same object keeps winning.
const migrate = (object: CsfObject) => {
  if (!readForEdit(object, legacyPath)) {
    return;
  }
  const globals = object.target.kind === 'config' ? 'initialGlobals' : 'globals';
  const globalPath = [globals, 'viewport', 'value'];
  if (readForEdit(object, globalPath)) {
    object.remove(legacyPath);
  } else {
    object.move(legacyPath, globalPath);
  }
};

export const viewportDefaultViewport: Fix = {
  id: 'viewport-default-viewport',
  link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#viewportdefaultviewport-parameter-and-responsiveviewport-removed',

  prompt() {
    return `Move removed ${picocolors.cyan('parameters.viewport.defaultViewport')} values to the ${picocolors.cyan('viewport')} global`;
  },

  transform: () => [
    {
      filter: { kind: ['preview', 'story'], code: 'defaultViewport' },
      editConfig: migrate,
      editCsf: (csf) => csf.objects().forEach(migrate),
    },
  ],
};
