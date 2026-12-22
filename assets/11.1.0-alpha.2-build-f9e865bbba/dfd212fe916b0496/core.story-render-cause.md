# core.story-render cause

Error: `[plugin:vite:react-swc] failed to invoke plugin on .../packages/twenty-front/.storybook/preview.tsx` with `failed to run Wasm plugin transform ... swc_plugin_runner: 34.0.0 ... Failed to deserialize program received from host` (after-upgrade-story.png, errors in after-upgrade-story.png.errors.json).

Why: the upgrade ran `yarn dedupe` (upgrade.log, "@swc/core@npm:^1.15.11 can be deduped from 1.15.18 to 1.16.2"). Before the upgrade the project resolved its own `@swc/core ^1.15.11` to 1.15.18, which `@lingui/swc-plugin@5.11.0` (vite.config.ts:140) runs with. After dedupe the same range resolves to 1.16.2, and the plugin's wasm no longer deserializes. The 1.16.x copy is required by `@eloqnt/sdk@0.6.27` (yarn.lock:4289), a third-party lint dependency, so the dedupe folded the two copies together.

Fix tried: packages/twenty-front/package.json `"@swc/core": "~1.15.18"` (was `^1.15.11`, which also accepts 1.16.x), then `yarn install`. Expected to restore 1.15.18 for the project and keep 1.16.2 for @eloqnt/sdk.
