# Cause: `#.storybook/preview` does not resolve from stories in packages/design-system-react-native

- The CSF factories codemod (`storybook automigrate csf-factories --config-dir .rnstorybook --yes`) rewrote 84 story files under `packages/design-system-react-native/src/**` to `import preview from '#.storybook/preview';`.
- It added the `imports` map `{"#.storybook/preview": "./.storybook/preview.tsx"}` only to `apps/storybook-react-native/package.json`.
- A `#` specifier resolves through the nearest `package.json`. `packages/design-system-react-native/package.json` has no `imports` field (`grep -n imports` finds nothing), so the specifier stays unresolved there.
- Build log: `[UNLOADABLE_DEPENDENCY] Could not load ../../packages/design-system-react-native/dist/index.mjs#.storybook/preview` from `packages/design-system-react-native/src/components/HeaderStandard/HeaderStandard.stories.tsx:1:21`, `No such file or directory (os error 2)`. `npx storybook build` exit 1.
- Fix tried: none that stays inside the repo. An `imports` entry in the package file would need a `./` target outside the package, which Node's `imports` does not allow. Not pursued further because the failure is the codemod output itself.
- Separately, `packages/design-tokens/dist` was not built, so the build first failed on `../../../packages/design-tokens/dist/styles.css`. Building it with `yarn workspace @metamask/design-tokens run build` (exit 0) cleared that error. This is a setup precondition, not a finding; the baseline dev log shows the same error.
