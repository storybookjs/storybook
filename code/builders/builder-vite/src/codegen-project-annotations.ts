import { getFrameworkName, loadPreviewOrConfigFile } from 'storybook/internal/common';
import { isCsfFactoryPreview, readConfig } from 'storybook/internal/csf-tools';
import type { Options, PreviewAnnotation } from 'storybook/internal/types';

import { genArrayFromRaw, genImport, genSafeVariableName } from 'knitwork';
import { filename } from 'pathe/utils';
import { dedent } from 'ts-dedent';

import { toImportPath } from './utils/import-path.ts';
import { genModuleImporter, getModuleImporter } from './utils/module-importer.ts';
import { processPreviewAnnotation } from './utils/process-preview-annotation.ts';

/** Generates the code for the `PROJECT_ANNOTATIONS_FILE` virtual module. */
export async function generateProjectAnnotationsCode(options: Options, projectRoot: string) {
  const { presets, configDir } = options;
  const frameworkName = await getFrameworkName(options);

  const previewOrConfigFile = loadPreviewOrConfigFile({ configDir });
  const previewConfig = previewOrConfigFile ? await readConfig(previewOrConfigFile) : undefined;
  const isCsf4 = previewConfig ? isCsfFactoryPreview(previewConfig) : false;

  const previewAnnotations = await presets.apply<PreviewAnnotation[]>(
    'previewAnnotations',
    [],
    options
  );
  const moduleImporter = await getModuleImporter(options);

  return generateProjectAnnotationsCodeFromPreviews({
    previewAnnotations,
    previewFile: previewOrConfigFile,
    projectRoot,
    frameworkName,
    isCsf4,
    moduleImporter,
  });
}

export function generateProjectAnnotationsCodeFromPreviews(options: {
  previewAnnotations: (PreviewAnnotation | undefined)[];
  previewFile?: PreviewAnnotation;
  projectRoot: string;
  frameworkName: string;
  isCsf4: boolean;
  // Only the project's preview file is imported through it
  moduleImporter?: string;
}) {
  const { projectRoot } = options;

  const toModule = (previewAnnotation: PreviewAnnotation) => {
    const url = processPreviewAnnotation(previewAnnotation, projectRoot);
    const variable =
      genSafeVariableName(filename(url)).replace(/_(45|46|47)/g, '_') + '_' + hash(url);
    return { url, variable, import: genImport(url, { name: '*', as: variable }) };
  };
  // A preset may leave an undefined entry
  const annotations = options.previewAnnotations.filter((path) => path !== undefined).map(toModule);
  const previewFile = options.previewFile ? toModule(options.previewFile) : undefined;
  const importer =
    options.moduleImporter !== undefined && previewFile !== undefined
      ? genModuleImporter(options.moduleImporter)
      : undefined;

  const moduleAt = (index: number, variable: string) =>
    `hmrPreviewAnnotationModules[${index}] ?? ${variable}`;
  const loadPreviewFile = ({ url, variable }: ReturnType<typeof toModule>, index: number) => {
    if (!importer) {
      return moduleAt(index, variable);
    }
    const importPath = JSON.stringify(toImportPath(url));
    return `await importModule(${importPath}, async () => ${moduleAt(index, variable)})`;
  };
  // First, so the importer's module evaluates before the preview file and the preview annotations
  const importerPrelude = importer ? `${importer}\n\n` : '';
  const maybeAsync = importer ? 'async ' : '';

  if (options.isCsf4 && previewFile) {
    return dedent`
      ${importerPrelude}${previewFile.import}

      export ${maybeAsync}function getProjectAnnotations(hmrPreviewAnnotationModules = []) {
        const preview = ${loadPreviewFile(previewFile, 0)};
        return preview.default.composed;
      }

      if (import.meta.hot) {
        import.meta.hot.accept([${JSON.stringify(previewFile.url)}], (previewAnnotationModules) => {
          // getProjectAnnotations has changed so we need to patch the new one in
          window?.__STORYBOOK_PREVIEW__?.onGetProjectAnnotationsChanged({
            getProjectAnnotations: () => getProjectAnnotations(previewAnnotationModules),
          });
        });
      }
    `.trim();
  }

  const modules = previewFile ? [...annotations, previewFile] : annotations;
  const configs = annotations.map(({ variable }, index) => moduleAt(index, variable));
  if (previewFile) {
    configs.push(loadPreviewFile(previewFile, annotations.length));
  }

  // A definePreview re-exported from another module is only recognizable once it is loaded.
  // Inline the Preview tag check to avoid including the CSF factory in legacy preview bundles.
  const returnProjectAnnotations = previewFile
    ? dedent`
        const preview = configs[${annotations.length}].default;
        return preview != null && typeof preview === 'object' && preview._tag === 'Preview'
          ? preview.composed : composeConfigs(configs);
      `
    : 'return composeConfigs(configs);';

  return dedent`
    ${importerPrelude}import { composeConfigs } from 'storybook/preview-api';

    ${modules.map((module) => module.import).join('\n')}

    export ${maybeAsync}function getProjectAnnotations(hmrPreviewAnnotationModules = []) {
      const configs = ${genArrayFromRaw(configs, '  ')};
      ${returnProjectAnnotations}
    }

    if (import.meta.hot) {
      import.meta.hot.accept(${JSON.stringify(modules.map((module) => module.url))}, (previewAnnotationModules) => {
        // getProjectAnnotations has changed so we need to patch the new one in
        window?.__STORYBOOK_PREVIEW__?.onGetProjectAnnotationsChanged({
          getProjectAnnotations: () => getProjectAnnotations(previewAnnotationModules),
        });
      });
    }
  `.trim();
}

/** djb2 hash — http://www.cse.yorku.ca/~oz/hash.html */
function hash(value: string) {
  let acc = 5381;
  for (let i = 0; i < value.length; i++) {
    acc = ((acc << 5) + acc + value.charCodeAt(i)) >>> 0;
  }
  return acc;
}
