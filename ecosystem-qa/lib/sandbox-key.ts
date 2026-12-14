import { outputOf } from './host-watch.ts';
import { proxyTheKey, sandboxAddresses, type ProxiedKey } from './key-proxy.ts';
import { within } from './wrap-up.ts';

// Start the key proxy on the gateway of Docker's default bridge, answering only this sandbox.
export const proxyForSandbox = async (
  apiKey: string,
  { sandboxId }: { sandboxId?: string },
  log: (line: string) => void
): Promise<ProxiedKey> => {
  if (!sandboxId) {
    throw new Error('The sandbox has no container id, so the key proxy cannot answer it.');
  }
  const addresses = sandboxAddresses(await outputOf('docker', ['inspect', sandboxId]));
  return proxyTheKey(apiKey, {
    host: addresses.gateway,
    callerAddress: addresses.container,
    upstreamOrigin: 'https://api.anthropic.com',
    log,
  });
};

// Throw when the environment of the sandbox or the variables Sandcastle exports for the agent hold
// the provider key.
export const refuseKeyInSandbox = async (
  keyProxy: ProxiedKey,
  sandbox: { exec: (command: string) => Promise<{ stdout: string }> },
  agent: { env: Record<string, string> },
  log: (line: string) => void
): Promise<void> => {
  const { stdout } = await within(60, 'Reading the sandbox environment', sandbox.exec('env'));
  if (keyProxy.reaches(stdout, agent)) {
    throw new Error(
      'The environment of the sandbox or the variables Sandcastle exports for the agent hold the provider key, so the run stops here.'
    );
  }
  log(
    'Neither the environment of the sandbox nor the variables Sandcastle exports for the agent hold the provider key.'
  );
};
