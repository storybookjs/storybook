import type { TSESLint } from '@typescript-eslint/utils';

import type { CategoryId } from '../utils/constants.ts';

export interface CompatibleFlatConfig {
  name?: string;
  files?: string[];
  rules?: Record<string, 'off' | 'warn' | 'error'>;
  plugins?: Record<string, { meta: { name: string } }>;
}

export type RuleModule = TSESLint.RuleModule<'', []> & {
  meta: { hasSuggestions?: boolean };
};

export type StorybookRule<
  TMessageIds extends string,
  TOptions extends readonly unknown[],
> = TSESLint.RuleModule<TMessageIds, TOptions, StorybookRuleMetaDocs> & {
  name: string;
};

// These 2 types are copied from @typescript-eslint/experimental-utils' CreateRuleMeta
// and modified to our needs
export type StorybookRuleMetaDocs = TSESLint.RuleMetaDataDocs & {
  /** Whether or not this rule should be excluded from linter config */
  excludeFromConfig?: boolean;
  /** Which configs the rule should be part of */
  categories?: CategoryId[];
};

export type StorybookRuleMeta<TMessageIds extends string = ''> = TSESLint.RuleMetaData<
  TMessageIds,
  StorybookRuleMetaDocs
> & {
  /** Severity of the rule to be defined in eslint config */
  severity: 'off' | 'warn' | 'error';
};

// Comment out for testing purposes:
// const docs: StorybookRuleMetaDocs = {
//   description: 'bla',
// }

// const meta: StorybookRuleMeta<'someId'> = {
//   messages: {
//     someId: 'yea',
//   },
//   type: 'problem',
//   schema: [],
//   docs,
//   severity: 'error',
// }
