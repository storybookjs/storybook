declare var STORYBOOK_ENV: 'vue3';

declare var FEATURES: { docgenServer?: boolean };

declare var PLUGINS_SETUP_FUNCTIONS: Set<(app, context) => unknown>;
declare var PLUGINS_PENDING_SETUP_FUNCTIONS: Array<(app, context) => unknown>;
