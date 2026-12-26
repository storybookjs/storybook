import { lstatSync, rmSync, unlinkSync } from 'node:fs';

import type {
  BindMountSandboxHandle,
  BindMountSandboxProviderConfig,
  SandboxProvider,
} from '@ai-hero/sandcastle';

export class RefusedCopy extends Error {}

// `docker cp` hands a symlink over as a symlink, and reading the copy would read the file of the
// host that it names. The check looks at the host's own copy, which the sandbox cannot change.
export const refuseUnlessRegular = (hostPath: string, sandboxPath: string): void => {
  const copied = lstatSync(hostPath);
  if (copied.isFile()) {
    return;
  }
  if (copied.isDirectory()) {
    rmSync(hostPath, { recursive: true });
  } else {
    unlinkSync(hostPath);
  }
  throw new RefusedCopy(
    `The sandbox handed over ${sandboxPath} as something other than a regular file, so the runner read nothing of it and ended the run.`
  );
};

type BindMountProvider = SandboxProvider & Pick<BindMountSandboxProviderConfig, 'create'>;

// Sandcastle copies the agent's session out of the sandbox after every turn and reads it. It turns
// a failed copy into a message, so `refused` is how the runner learns that it refused one.
export const regularFilesOut = (
  provider: SandboxProvider,
  refused: (refusal: RefusedCopy) => void
): SandboxProvider => {
  const { create } = provider as BindMountProvider;
  const wrapped: BindMountProvider = {
    ...provider,
    create: async (options): Promise<BindMountSandboxHandle> => {
      const handle = await create(options);
      return {
        ...handle,
        copyFileOut: async (sandboxPath, hostPath) => {
          await handle.copyFileOut(sandboxPath, hostPath);
          try {
            refuseUnlessRegular(hostPath, sandboxPath);
          } catch (error) {
            refused(error as RefusedCopy);
            throw error;
          }
        },
      };
    },
  };
  return wrapped;
};
