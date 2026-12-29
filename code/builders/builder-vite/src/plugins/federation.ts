import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join } from 'node:path';

import type { FederationManifest } from 'storybook/internal/core-server';
import type { Options } from 'storybook/internal/types';
import type { Plugin, Rollup } from 'vite';

import { federationRange } from '../federation/range.ts';
import { federationPackageName } from '../federation/specifier.ts';

const prefix = '\0storybook-federation:';

type PackageMetadata = {
  name: string;
  version: string;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
};

export function packageMetadata(entry: string, name: string) {
  let directory = dirname(entry);
  while (directory !== dirname(directory)) {
    const path = join(directory, 'package.json');
    if (existsSync(path)) {
      const pkg: PackageMetadata = JSON.parse(readFileSync(path, 'utf8'));
      if (pkg.name === name) {
        return pkg;
      }
    }
    directory = dirname(directory);
  }
}

type EmittedChunk = Pick<Rollup.OutputChunk, 'code'> &
  Partial<Pick<Rollup.OutputChunk, 'importedBindings'>>;

/** Some Vite versions omit importedBindings. Parse each affected chunk once per build. */
export function createBindingReader(
  parse: (code: string) => ReturnType<Rollup.PluginContext['parse']>
) {
  const cache = new WeakMap<EmittedChunk, Map<string, string[]>>();
  return (chunk: EmittedChunk, name: string) => {
    const known = chunk.importedBindings?.[name];
    if (known) return known;
    const cached = cache.get(chunk);
    if (cached) return cached.get(name) ?? ['*'];

    const byPackage = new Map<string, string[]>();
    for (const node of parse(chunk.code).body) {
      if (
        node.type !== 'ImportDeclaration' &&
        node.type !== 'ExportNamedDeclaration' &&
        node.type !== 'ExportAllDeclaration'
      )
        continue;
      const source = node.source?.value;
      if (typeof source !== 'string') continue;
      const bindings = byPackage.get(source) ?? [];
      byPackage.set(source, bindings);
      if (node.type === 'ExportAllDeclaration') {
        bindings.push('*');
        continue;
      }
      for (const spec of node.specifiers) {
        if (spec.type === 'ImportDefaultSpecifier') bindings.push('default');
        else if (spec.type === 'ImportNamespaceSpecifier') bindings.push('*');
        else {
          const imported = spec.type === 'ImportSpecifier' ? spec.imported : spec.local;
          bindings.push(imported.type === 'Identifier' ? imported.name : String(imported.value));
        }
      }
    }
    cache.set(chunk, byPackage);
    return byPackage.get(name) ?? ['*'];
  };
}

export function federationPlugin(
  dependencies: string[],
  extraShared: string[] = [],
  runtime: string[] = []
): Plugin {
  const packages = new Set(dependencies);
  const entries = new Map<string, string>();
  const versions = new Map<string, { version: string; range?: string }>();
  const shared: Record<string, string> = Object.create(null);
  const facades = new Map<string, string>();
  let root: string;

  return {
    name: 'storybook:experimental-federation',
    apply: 'build',
    enforce: 'pre',
    configResolved(config) {
      root = config.root;
    },
    async buildStart() {
      const importer = join(root, 'package.json');
      const require = createRequire(importer);
      const consumer = existsSync(importer) ? JSON.parse(readFileSync(importer, 'utf8')) : {};
      const emit = (name: string, id: string) => {
        this.emitFile({
          type: 'chunk',
          id,
          name: name.replaceAll('/', '-'),
          preserveSignature: 'strict',
        });
        entries.set(name, id);
      };
      const peerEntries = new Map<string, string>();
      for (const name of packages) {
        const owner = federationPackageName(name);
        if (runtime.includes(name)) {
          this.error(`Expected a replaceable package name, received "${name}"`);
        }
        const entry = await this.resolve(name, importer, { skipSelf: true });
        if (!entry || entry.external) {
          this.error(`Cannot resolve federation dependency "${name}" from ${root}`);
        }
        const pkg = packageMetadata(entry.id, owner);
        if (!pkg?.version) {
          this.error(`Cannot determine installed version for federation dependency "${name}"`);
        }
        const declared =
          consumer.dependencies?.[owner] ??
          consumer.devDependencies?.[owner] ??
          consumer.peerDependencies?.[owner] ??
          consumer.optionalDependencies?.[owner];
        const range = declared && (await federationRange(root, owner, declared, pkg.version));
        if (declared && !range) {
          this.warn(`Cannot resolve ${owner}@${declared}. Skipping the package range check.`);
        }
        versions.set(name, {
          version: pkg.version,
          range,
        });
        emit(name, entry.id);
        for (const peer of new Set([...Object.keys(pkg.peerDependencies ?? {}), ...extraShared])) {
          if (runtime.includes(peer) || packages.has(peer)) {
            continue;
          }
          const resolved = await this.resolve(peer, entry.id, { skipSelf: true });
          if (
            (!resolved || !isAbsolute(resolved.id)) &&
            pkg.peerDependenciesMeta?.[peer]?.optional
          ) {
            continue;
          }
          if (!resolved || resolved.external) {
            this.error(`Cannot resolve shared peer "${peer}" of "${name}"`);
          }
          const existing = peerEntries.get(peer);
          if (existing && existing !== resolved.id) {
            this.error(`Conflicting resolutions for shared peer "${peer}"`);
          }
          if (!existing) {
            const metadata = packageMetadata(
              resolved.id,
              peer
                .split('/')
                .slice(0, peer.startsWith('@') ? 2 : 1)
                .join('/')
            );
            if (!metadata?.version) {
              this.error(`Cannot determine installed version for shared peer "${peer}"`);
            }
            peerEntries.set(peer, resolved.id);
            shared[peer] = metadata.version;
            emit(peer, resolved.id);
          }
        }
      }
      // Emit CommonJS facades in the preview graph so a replacement imports the renderer's own runtime.
      for (const name of runtime) {
        const id = prefix + name;
        const keys = Object.keys(require(name)).filter(
          (key) => key !== 'default' && key !== '__esModule'
        );
        facades.set(
          id,
          `import runtime from "${name}"; export default runtime; export const { ${keys.join(',')} } = runtime;`
        );
        shared[name] = require(`${name.split('/')[0]}/package.json`).version;
        emit(name, id);
      }
    },
    resolveId(id) {
      if (facades.has(id)) {
        return id;
      }
      if (packages.has(id)) {
        return { id, external: true };
      }
    },
    load(id) {
      return facades.get(id);
    },
    transformIndexHtml: {
      order: 'post',
      handler(_, ctx) {
        const { bundle } = ctx;
        if (ctx.path !== '/iframe.html' || !bundle) {
          return;
        }
        const imports = new Map<string, string>();
        const styles = new Set<string>();
        const visited = new Set<string>();
        // Vite can't follow a bare external import when it collects styles for the HTML entry.
        function collectStyles(fileName: string) {
          const chunk = bundle?.[fileName];
          if (!chunk || chunk.type !== 'chunk' || visited.has(fileName)) {
            return;
          }
          visited.add(fileName);
          chunk.imports.forEach(collectStyles);
          chunk.viteMetadata?.importedCss.forEach((file) => styles.add(file));
        }
        for (const [name, id] of entries) {
          const entry = Object.values(bundle).find(
            (file) => file.type === 'chunk' && file.facadeModuleId === id
          );
          assert(entry, `Missing federation entry for "${name}"`);
          imports.set(name, './' + entry.fileName);
          collectStyles(entry.fileName);
        }
        return [
          {
            tag: 'script',
            attrs: { type: 'importmap', id: 'storybook-importmap' },
            injectTo: 'head-prepend',
            children: JSON.stringify({ imports: Object.fromEntries(imports) }).replaceAll(
              '<',
              '\\u003c'
            ),
          },
          ...Array.from(styles, (file) => ({
            tag: 'link',
            attrs: { rel: 'stylesheet', href: './' + file },
            injectTo: 'head-prepend' as const,
          })),
        ];
      },
    },
    generateBundle(_, bundle) {
      const chunks = Object.values(bundle).filter((file) => file.type === 'chunk');
      const bindingsFor = createBindingReader((code) => this.parse(code));
      const dependencies: FederationManifest['dependencies'] = Object.create(null);
      for (const name of packages) {
        const entry = chunks.find((chunk) => chunk.facadeModuleId === entries.get(name));
        const imports = new Set<string>();
        let used = false;
        for (const chunk of chunks) {
          if (chunk.dynamicImports.includes(name)) {
            used = true;
            imports.add('*');
          }
          if (!chunk.imports.includes(name)) continue;
          used = true;
          for (const binding of bindingsFor(chunk, name)) {
            if (binding !== '*' && !entry?.exports.includes(binding)) {
              this.error(`Federation dependency "${name}" does not expose "${binding}"`);
            }
            imports.add(binding);
          }
        }
        if (!used) this.error(`No external import found for federation dependency "${name}"`);
        dependencies[name] = { ...versions.get(name)!, imports: [...imports].sort() };
      }
      this.emitFile({
        type: 'asset',
        fileName: 'manifests/federation.json',
        source: JSON.stringify({ version: 1, dependencies, shared }),
      });
    },
  };
}

export async function consumerFederationPlugin({ presets, features }: Options) {
  if (!features?.experimental_federation) return;
  const config = await presets.apply('federation');
  if (!config?.dependencies?.length) return;
  const facades = await presets.apply<string[]>('experimental_federationFacades', []);
  return federationPlugin(config.dependencies, config.shared, facades);
}
