declare var DOCS_OPTIONS: any;
declare var CONFIG_TYPE: 'DEVELOPMENT' | 'PRODUCTION';
declare var STORYBOOK_OVERRIDE_NAMES: string[] | undefined;
declare var STORYBOOK_WORKSPACE_ONLY: boolean | undefined;
/**
 * The network address of the Storybook instance. Used by Storybook to generate a QR code so users
 * can access the story on mobile devices.
 */
declare var STORYBOOK_NETWORK_ADDRESS: string | undefined;

declare var __STORYBOOK_ADDONS_MANAGER: any;
declare var RELEASE_NOTES_DATA: any;

declare var FEATURES: import('storybook/internal/types').StorybookConfigRaw['features'];

declare var REFS: any;
declare var VERSIONCHECK: any;
declare var LOGLEVEL: 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'silent' | undefined;

declare var __REACT__: any;
declare var __REACT_ARIA_FOCUS_SCOPE__: any;
declare var __REACT_DOM__: any;
declare var __REACT_DOM_CLIENT__: any;
declare var __REACT_JSX_RUNTIME__: typeof import('react/jsx-runtime');
declare var __REACT_JSX_DEV_RUNTIME__: typeof import('react/jsx-dev-runtime');
declare var __STORYBOOK_COMPONENTS__: any;
declare var __STORYBOOK_CHANNELS__: any;
declare var __STORYBOOK_CORE_EVENTS__: any;
declare var __STORYBOOK_CORE_EVENTS_MANAGER_ERRORS__: any;
declare var __STORYBOOK_ROUTER__: any;
declare var __STORYBOOK_THEMING__: any;
declare var __STORYBOOK_THEMING_CREATE__: any;
declare var __STORYBOOK_ACTIONS__: any;
declare var __STORYBOOK_API__: any;
declare var __STORYBOOK_ICONS__: any;
declare var __STORYBOOK_CLIENT_LOGGER__: any;
declare var __STORYBOOK_ADDONS_CHANNEL__: any;
declare var __STORYBOOK_TYPES__: any;
declare var STORYBOOK_RENDERER: string | undefined;
declare var sendTelemetryError: (error: any) => void;
