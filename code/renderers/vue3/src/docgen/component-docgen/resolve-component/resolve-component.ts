import { type ResolveMetaComponent, createMetaComponentResolver } from 'storybook/internal/common';
import type { CsfFile, ESTreeNode } from 'storybook/internal/csf-tools';

/** The component a story file documents, located on disk. */
export interface ResolvedVueComponent {
  /** Local identifier `meta.component` refers to in the story file. */
  localName: string;
  /** Specifier the component is imported from, as written in the story file. */
  importId: string;
  /** Absolute path of the module the component is imported from. */
  path: string;
  /** Export name inside that module — `default` for a default import. */
  exportName: string;
}

/** Reason a story file yielded no component to extract docgen from. */
export type UnresolvedComponentReason =
  | 'no-meta-component'
  | 'no-component-import'
  | 'unreadable-component-expression'
  | 'missing-export';

const resolveComponent = createMetaComponentResolver({ extensions: ['.vue'] });

export type ResolveVueMetaComponent = (
  csf: CsfFile,
  storyPath: string,
  componentNode?: ESTreeNode
) => { component: ResolvedVueComponent } | { reason: UnresolvedComponentReason };

const resolverWith =
  (resolve: ResolveMetaComponent): ResolveVueMetaComponent =>
  (csf, storyPath, componentNode) => {
    const resolved = resolve(csf, storyPath, componentNode);
    if ('reason' in resolved) {
      return resolved;
    }

    const { localName, importId, path, exportName } = resolved.component;
    if (!importId || !path) {
      return { reason: 'no-component-import' };
    }

    return { component: { localName, importId, path, exportName } };
  };

/**
 * Locates the component behind `meta.component` in a parsed CSF file.
 *
 * `vue-component-meta` extracts from a module on disk, so the shared resolver's looser results — a
 * component declared in the story file, or a specifier that does not resolve — are reported here as
 * no component at all. Passing `componentNode` resolves a declared subcomponent's expression
 * instead, through the same following.
 */
export const resolveMetaComponent = resolverWith(resolveComponent);

/**
 * A {@link resolveMetaComponent} for the story files that one call resolves together, which reads
 * each module once. Make one per call, and do not keep it after the call.
 */
export const snapshotMetaComponentResolver = (filesRead?: Set<string>): ResolveVueMetaComponent =>
  resolverWith(resolveComponent.snapshot(filesRead));
