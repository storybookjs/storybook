// Fixture read from disk by the docgen tests. Excluded from the package tsconfig program, since it
// imports a `.vue` SFC that plain `tsc` cannot resolve.
import readButton from '../Button.vue';

export default { title: 'Example/NoMeta' };

export const Default = {
  render: () => ({ components: { readButton }, template: '<read-button label="Read" />' }),
};
