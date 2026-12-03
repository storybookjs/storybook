import { existsSync } from 'node:fs';

import { listArgsDeclaration, referenceArgsDeclaration } from 'storybook/internal/cli';
import {
  ANGULAR_ARGS_DECLARATION_FILE,
  ANGULAR_ARGS_DECLARATION_HEADER,
  getFrameworkPackageName,
  referencesAngularArgsDeclaration,
} from 'storybook/internal/common';

import { join } from 'pathe';
import { dedent } from 'ts-dedent';

import type { Fix } from '../types.ts';

const TYPESCRIPT_FILE = /\.[cm]?tsx?$/;

interface ArgsDeclarationWiring {
  declarationPath: string;
  tsconfigPath?: string;
}

const listsArgsDeclaration = (tsconfigText: string): boolean => {
  try {
    return listArgsDeclaration(tsconfigText) === tsconfigText;
  } catch {
    return false;
  }
};

export const angularViteArgsDeclaration: Fix<ArgsDeclarationWiring> = {
  id: 'angular-vite-args-declaration',
  link: 'https://storybook.js.org/docs/get-started/frameworks/angular-vite#aliased-inputs-and-outputs-in-story-args',

  async check({ mainConfig, configDir, previewConfigPath, files }) {
    if (
      !configDir ||
      !previewConfigPath ||
      !TYPESCRIPT_FILE.test(previewConfigPath) ||
      getFrameworkPackageName(mainConfig) !== '@storybook/angular-vite'
    ) {
      return null;
    }

    const features: { docgenServer?: boolean; experimentalDocgenServer?: boolean } =
      mainConfig.features ?? {};
    if ((features.docgenServer ?? features.experimentalDocgenServer) === false) {
      return null;
    }

    const declarationPath = join(configDir, ANGULAR_ARGS_DECLARATION_FILE);
    const tsconfig = join(configDir, 'tsconfig.json');
    const tsconfigPath = existsSync(tsconfig) ? tsconfig : undefined;
    const isWired =
      existsSync(declarationPath) &&
      referencesAngularArgsDeclaration(await files.read(previewConfigPath)) &&
      (!tsconfigPath || listsArgsDeclaration(await files.read(tsconfigPath)));

    return isWired ? null : { declarationPath, tsconfigPath };
  },

  prompt: () =>
    dedent`
      "@storybook/angular-vite" can type story args by the names that aliased inputs and outputs bind under.
      We'll add ${ANGULAR_ARGS_DECLARATION_FILE} to your Storybook config directory, which \`storybook dev\` keeps current, and load it from your preview file and the tsconfig.json next to it.
      Once the file lists a component, an arg under the field name of an aliased input or output is a type error: \`backgroundColor = input('', { alias: 'background-color' })\` takes the arg 'background-color'.
    `,

  transform: () => [
    { filter: { kind: ['preview'], id: TYPESCRIPT_FILE }, handler: referenceArgsDeclaration },
  ],

  async run({ result: { declarationPath, tsconfigPath }, files }) {
    if (!existsSync(declarationPath)) {
      files.write(declarationPath, ANGULAR_ARGS_DECLARATION_HEADER);
    }
    if (tsconfigPath) {
      await files.edit(tsconfigPath, listArgsDeclaration);
    }
  },
};
