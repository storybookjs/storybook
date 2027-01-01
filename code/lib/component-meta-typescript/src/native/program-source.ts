import { basename, dirname, join } from 'pathe';
import type {
  API,
  CreateSnapshotParams,
  Project,
  RawCompilerOptions,
  Snapshot,
  SyntheticProjectId,
} from 'typescript-native/sync';

import type { NativeCommandLine } from './native-project.ts';

export interface ProgramSource {
  open(api: API, rootFiles: ReadonlySet<string>, commandLine: NativeCommandLine): Snapshot;
  retarget(
    rootFiles: ReadonlySet<string>,
    commandLine: NativeCommandLine,
    otherChanges: CreateSnapshotParams
  ): CreateSnapshotParams;
  find(snapshot: Snapshot): Project | undefined;
}

export class SyntheticProgramSource implements ProgramSource {
  private id: SyntheticProjectId | undefined;

  open(api: API, rootFiles: ReadonlySet<string>, commandLine: NativeCommandLine): Snapshot {
    const snapshot = api.createSnapshot({
      createPrograms: [programParams(rootFiles, commandLine)],
    });
    this.id = snapshot.operation.createdPrograms?.[0]?.getProject().id;
    return snapshot;
  }

  retarget(
    rootFiles: ReadonlySet<string>,
    commandLine: NativeCommandLine,
    otherChanges: CreateSnapshotParams
  ): CreateSnapshotParams {
    if (this.id === undefined) {
      throw new Error('The program was retargeted before TypeScript created it');
    }
    return {
      ...otherChanges,
      reconfigurePrograms: [{ id: this.id, ...programParams(rootFiles, commandLine) }],
    };
  }

  find(snapshot: Snapshot): Project | undefined {
    return this.id === undefined ? undefined : snapshot.getProgram(this.id)?.getProject();
  }
}

const programParams = (rootFiles: ReadonlySet<string>, commandLine: NativeCommandLine) => ({
  rootFiles: [...rootFiles],
  compilerOptions: commandLine.options,
  options: { projectReferences: commandLine.projectReferences?.map(({ path }) => ({ path })) },
});

// Only a configured project runs the content mappers of its tsconfig, such as the Svelte one
// (microsoft/TypeScript#64641). `configFileName` sits next to `tsconfig`, so `${configDir}` in
// `tsconfig` means the same directory. Its name is longer than the name of `tsconfig`, so it never
// replaces the tsconfig it extends, also one named `tsconfig.storybook-docgen.json`.
export class TsconfigProgramSource implements ProgramSource {
  private readonly configFileName: string;

  constructor(
    private readonly tsconfig: string,
    private readonly compilerOptions: RawCompilerOptions = {}
  ) {
    this.configFileName = join(
      dirname(tsconfig),
      `${basename(tsconfig, '.json')}.storybook-docgen.json`
    );
  }

  open(api: API, rootFiles: ReadonlySet<string>, commandLine: NativeCommandLine): Snapshot {
    return api.createSnapshot({
      fileSystem: this.layer(rootFiles, commandLine),
      openProjects: [this.configFileName],
    });
  }

  retarget(
    rootFiles: ReadonlySet<string>,
    commandLine: NativeCommandLine,
    otherChanges: CreateSnapshotParams
  ): CreateSnapshotParams {
    const { fileNotifications } = otherChanges;
    return {
      ...otherChanges,
      fileSystem: this.layer(rootFiles, commandLine),
      fileNotifications: {
        ...fileNotifications,
        changed: [...(fileNotifications?.changed ?? []), this.configFileName],
      },
    };
  }

  find(snapshot: Snapshot): Project | undefined {
    return snapshot.getConfiguredProject(this.configFileName);
  }

  // Without `include: []`, the tsconfig would inherit the `include` of `tsconfig`, and its program
  // would hold every file that `tsconfig` includes.
  private layer(
    rootFiles: ReadonlySet<string>,
    commandLine: NativeCommandLine
  ): CreateSnapshotParams['fileSystem'] {
    const config = {
      extends: this.tsconfig,
      compilerOptions: this.compilerOptions,
      include: [],
      files: [...rootFiles],
      references: commandLine.projectReferences?.map(({ path }) => ({ path })),
    };
    return { kind: 'layer', files: { [this.configFileName]: JSON.stringify(config) } };
  }
}
