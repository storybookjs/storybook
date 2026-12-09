import { storyImportPath } from 'storybook/internal/common';
import { moduleScopeRegistration } from 'storybook/internal/csf-tools';

import type { LoaderContext } from 'webpack';

type Callback = LoaderContext<{ workingDir: string }>['callback'];

// Hands the names a story file has at its top to the preview, under the path the index knows it by.
export default function loader(
  this: LoaderContext<{ workingDir: string }>,
  code: string,
  map: Parameters<Callback>[2],
  meta: Parameters<Callback>[3]
) {
  const callback = this.async();
  const { workingDir } = this.getOptions();
  this.fs.readFile(this.resourcePath, (error, source) => {
    const moduleScope =
      error || !source
        ? undefined
        : moduleScopeRegistration(
            code,
            String(source),
            storyImportPath(workingDir, this.resourcePath),
            this.resourcePath
          );
    callback(null, moduleScope ? `${code}\n${moduleScope}` : code, map, meta);
  });
}
