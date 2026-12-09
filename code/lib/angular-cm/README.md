# Angular Component Meta

In-process Angular docgen: reads component metadata straight from TypeScript sources with a warm `LanguageService`.

`AngularComponentMetaManager` keeps one warm `LanguageService` per matched tsconfig and emits a Compodoc-shaped record, which this package's own `extractArgTypes` turns into argTypes.

This package is Node-only and internal: it is bundled into `@storybook/angular-vite` rather than published.

## Relationship to `@storybook/angular-compodoc`

The conversion here is a deliberate fork of the one in `@storybook/angular-compodoc`, which is deleted in Storybook 11 along with the Compodoc pipeline.
That copy stays frozen on the legacy behaviour its committed baselines pin; this one is the successor and carries only the corrected rules, so the two are **not** kept in sync and fixes belong here.

## Known limitations

These are inherited from the Compodoc behaviour this replaces, and are not fixed yet:

- **Numeric enums produce no control.** `enum Size { Small, Medium }` and `enum Size { Small = 1, Medium }` both surface as `empty-enum` rather than a select, because auto-incremented members carry no initializer to read. String enums and union type aliases resolve correctly. The type checker could answer this via `getConstantValue`, so this is fixable here in a way it was not in Compodoc.
- **Compiled libraries are only partly read.** A `.d.ts` keeps no decorators, so a component there is read from the `ɵɵComponentDeclaration` type Angular compiles into its `static ɵcmp`: selector, standalone, and the input and output maps. Other `.d.ts` classes are dropped, and so is a directive, whose `ɵɵDirectiveDeclaration` is not read. A compiled component base contributes its inputs and outputs. A compiled directive base or a plain `.d.ts` base contributes its properties and methods, plus any member typed as a signal input, model or output. A compiled host directive contributes the same signal-typed members a compiled directive base does; its decorator-based `@Input`/`@Output` are not read, because its `ɵɵDirectiveDeclaration` is not.
- **A template's scope stops at compiled libraries.** `extractTemplateScope` follows what a story's module metadata imports through NgModule `exports` and array constants in source files. A class of a `.d.ts` is left out, because a directive and an NgModule there are not read, so the components a library's module exports would be missing while its standalone components were not.
- **Package imports resolve to compiled JavaScript.** Docgen follows a package's runtime entry rather than its `types`, so a component imported straight from a package is not read from its `.d.ts`; one reached through a local re-export is.

Learn more about Storybook at [storybook.js.org](https://storybook.js.org/?ref=readme).
