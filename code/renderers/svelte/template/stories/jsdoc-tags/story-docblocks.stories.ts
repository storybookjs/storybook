import type { Meta } from '@storybook/svelte';

import TaggedButton from './tagged-button.svelte';

/**
 * Meta docblock description. The stories in this file show how Storybook reads JSDoc tags in CSF
 * meta and story docblocks today.
 *
 * @summary Meta summary
 * @import import { TaggedButton } from '@example/tagged-button';
 * @deprecated Meta deprecated note
 * @example <TaggedButton label="Meta example" />
 * @since 1.0.0
 */
const meta = {
  component: TaggedButton,
  tags: ['autodocs'],
  args: { label: 'TaggedButton' },
  parameters: {
    // These stories only exist to show their descriptions in Autodocs and the manifests
    chromatic: { disableSnapshot: true },
  },
} satisfies Meta<typeof TaggedButton>;

export default meta;

/**
 * Story docblock description.
 *
 * @summary Story summary
 * @deprecated Story deprecated note
 * @example <TaggedButton label="Story example" />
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
