export type FederationStatus = {
  mode: 'local' | 'static' | 'original' | 'unverified';
  skipped?: { name: string; reason: string }[];
  blocked?: string;
  pending?: boolean;
  packages: {
    name: string;
    installed?: string;
    entry?: string;
    version?: string;
    warning?: string;
    stale?: boolean;
  }[];
};

// A dedicated port ties updates to one document, even when its iframe survives a reload.
export function federationToolbarScript(status: FederationStatus, managerOrigins?: string[]) {
  const json = JSON.stringify(status).replaceAll('<', '\\u003c');
  return `(() => {
    const status = ${json};
    const origins = ${JSON.stringify(managerOrigins ?? []).replaceAll('<', '\\u003c')};
    let port;
    window.addEventListener('message', event => {
      if (event.data !== 'storybook:federation:connect' || event.source !== parent ||
          !event.ports[0] || (origins.length ? !origins.includes(event.origin) : !document.referrer || event.origin !== new URL(document.referrer).origin)) return;
      port?.close();
      port = event.ports[0];
      const active = port;
      active.onmessage = () => {
        if (port === active) {
          delete document.documentElement.dataset.federationToolbar;
          port = undefined;
        }
        active.close();
      };
      document.documentElement.dataset.federationToolbar = '';
      port.postMessage(status);
    });
    window.addEventListener('storybook:federation:stale', event => {
      status.packages.forEach((pkg,i) => {pkg.stale = event.detail[i]});
      port?.postMessage(status);
    });
  })();`;
}
