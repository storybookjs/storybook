// Keep these external so ESM executes setup-file (channel + FEATURES) and cursor reset before
// the virtual project-annotations module evaluates `.storybook/preview`.
import '@storybook/addon-vitest/internal/setup-file';
import '@storybook/addon-vitest/internal/setup-file.browser.4';
import '@storybook/addon-vitest/internal/setup-file-with-project-annotations';
