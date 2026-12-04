// enables other addons/presets to detect if a11y is enabled and adjust their behavior accordingly
// using await presets.apply('isAddonA11yEnabled', false);
export const isAddonA11yEnabled = true;

// Resolved through the addon, so projects that don't depend on axe-core directly still get it.
export const optimizeViteDeps = ['@storybook/addon-a11y > axe-core'];
