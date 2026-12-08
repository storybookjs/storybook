import { moduleScopeExport } from 'storybook/internal/csf-tools';

import type { LoaderContext } from 'webpack';

type Callback = LoaderContext<unknown>['callback'];

export default function loader(
  this: LoaderContext<unknown>,
  code: string,
  map: Parameters<Callback>[2],
  meta: Parameters<Callback>[3]
) {
  const callback = this.async();
  this.fs.readFile(this.resourcePath, (error, source) => {
    const moduleScope =
      error || !source ? undefined : moduleScopeExport(code, String(source), this.resourcePath);
    callback(null, moduleScope ? `${code}\n${moduleScope}` : code, map, meta);
  });
}
