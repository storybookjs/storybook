Finding: dev server fails to start with the framework preset error on storybook 11.1.0-alpha.2 with @storybook/react-vite 11.1.0-alpha.2.

- Log: dev-6006-clean.log, lines 20-29: "SB_CORE-SERVER_0002 (CriticalPresetLoadError): Storybook failed to load the following preset: @storybook/react-vite/preset." and "Error [ERR_PACKAGE_PATH_NOT_EXPORTED]: Package subpath './preset' is not defined by "exports" in .\node_modules\@storybook\react-vite\package.json imported from .\node_modules\storybook\dist\_node-chunks\chunk-HF25KIGM.js".
- node_modules/@storybook/react-vite/package.json (11.1.0-alpha.2) has no "./preset" export.
- node_modules/@storybook/react-vite/dist has no preset file.
- node_modules/storybook/dist/_node-chunks/chunk-MHEQ2VOY.js:3373 resolves `${frameworkName}/preset`.
- Core and react-vite come from the same build (both 11.1.0-alpha.2).
