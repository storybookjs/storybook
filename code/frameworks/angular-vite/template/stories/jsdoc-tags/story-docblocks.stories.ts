import type { Meta, StoryObj } from '@storybook/angular-vite';

import { TaggedButtonComponent } from './tagged-button.component';

/**
 * Meta docblock description. The stories in this file show how Storybook reads JSDoc tags in CSF
 * meta and story docblocks today.
 *
 * @summary Meta summary
 * @import import { TaggedButtonComponent } from '@example/tagged-button';
 * @deprecated Meta deprecated note
 * @example <TaggedButton label="Meta example" />
 * @since 1.0.0
 */
const meta: Meta<TaggedButtonComponent> = {
  component: TaggedButtonComponent,
  tags: ['autodocs'],
  args: { label: 'TaggedButtonComponent' },
  parameters: {
    // These stories only exist to show their descriptions in Autodocs and the manifests
    chromatic: { disableSnapshot: true },
  },
};

export default meta;

/**
 * Story docblock description.
 *
 * @summary Story summary
 * @deprecated Story deprecated note
 * @example <tagged-button label="Story example"></tagged-button>
 * @since 1.0.0
 */
export const AllTags: StoryObj<TaggedButtonComponent> = {};

/**
 * Story docblock description that the describe tag replaces.
 *
 * @describe Story describe text
 */
export const Describe: StoryObj<TaggedButtonComponent> = {};

/**
 * Story docblock description that the desc tag replaces.
 *
 * @desc Story desc text
 */
export const Desc: StoryObj<TaggedButtonComponent> = {};

/** A story. @deprecated Use another story. */
export const InlineDeprecated: StoryObj<TaggedButtonComponent> = {};

/** A story. Ask @design before you change it. */
export const AtInProse: StoryObj<TaggedButtonComponent> = {};

/** Mail me@example.com for help. */
export const AtInEmail: StoryObj<TaggedButtonComponent> = {};

/** Use the `@summary` tag. */
export const AtInBackticks: StoryObj<TaggedButtonComponent> = {};

/**
 * A story.
 * @summary a story
 * Ask @design first.
 */
export const TagThenText: StoryObj<TaggedButtonComponent> = {};
