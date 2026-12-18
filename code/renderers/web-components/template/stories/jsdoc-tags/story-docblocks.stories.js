import './tagged-button';

/**
 * Meta docblock description. The stories in this file show how Storybook reads JSDoc tags in CSF
 * meta and story docblocks today.
 *
 * @summary Meta summary
 * @import import '@example/tagged-button';
 * @deprecated Meta deprecated note
 * @example <jsdoc-tagged-button label="Meta example"></jsdoc-tagged-button>
 * @since 1.0.0
 */
export default {
  component: 'jsdoc-tagged-button',
  tags: ['autodocs'],
  args: { label: 'jsdoc-tagged-button' },
  parameters: {
    // These stories only exist to show their descriptions in Autodocs and the manifests
    chromatic: { disableSnapshot: true },
  },
};

/**
 * Story docblock description.
 *
 * @summary Story summary
 * @deprecated Story deprecated note
 * @example <jsdoc-tagged-button label="Story example"></jsdoc-tagged-button>
 * @since 1.0.0
 */
export const AllTags = {};

/**
 * Story docblock description that the describe tag replaces.
 *
 * @describe Story describe text
 */
export const Describe = {};

/**
 * Story docblock description that the desc tag replaces.
 *
 * @desc Story desc text
 */
export const Desc = {};

/** A story. @deprecated Use another story. */
export const InlineDeprecated = {};

/** A story. Ask @design before you change it. */
export const AtInProse = {};

/** Mail me@example.com for help. */
export const AtInEmail = {};

/** Use the `@summary` tag. */
export const AtInBackticks = {};

/**
 * A story.
 * @summary a story
 * Ask @design first.
 */
export const TagThenText = {};
