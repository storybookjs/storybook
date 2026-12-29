import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from 'react';

import { Button, PopoverProvider } from 'storybook/internal/components';
import { Addon_TypesEnum, type Addon_BaseType } from 'storybook/internal/types';
import type { FederationStatus } from 'storybook/internal/core-server';

import { useStorybookApi, useStorybookState } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';

const Status = createContext<FederationStatus | undefined>(undefined);
export const useFederationStatus = () => useContext(Status);

function frameFor(refId?: string) {
  const frame = document.getElementById(
    refId ? 'storybook-ref-' + refId : 'storybook-preview-iframe'
  );
  return frame instanceof HTMLIFrameElement ? frame : undefined;
}

function valid(data: FederationStatus) {
  const text = (value: unknown) => value === undefined || typeof value === 'string';
  return (
    data &&
    ['local', 'static', 'original'].includes(data.mode) &&
    text(data.blocked) &&
    (data.skipped === undefined ||
      (Array.isArray(data.skipped) &&
        data.skipped.every(
          (pkg) => pkg && typeof pkg.name === 'string' && typeof pkg.reason === 'string'
        ))) &&
    (data.pending === undefined || typeof data.pending === 'boolean') &&
    Array.isArray(data.packages) &&
    data.packages.every(
      (pkg) =>
        pkg &&
        typeof pkg.name === 'string' &&
        text(pkg.version) &&
        text(pkg.entry) &&
        text(pkg.installed) &&
        (pkg.stale === undefined || typeof pkg.stale === 'boolean') &&
        text(pkg.warning)
    )
  );
}

export function FederationProvider({
  children,
  enabled,
}: PropsWithChildren<{ enabled?: boolean }>) {
  const { refId, refs } = useStorybookState();
  const url = refId ? refs[refId]?.url : document.baseURI;
  const [result, setResult] = useState<{ id?: string; status: FederationStatus }>();
  useEffect(() => {
    if (!url || !enabled) return;
    let port: MessagePort | undefined;
    const disconnect = () => {
      port?.postMessage('disconnect');
      port?.close();
      port = undefined;
    };
    const connect = (event?: Event) => {
      const frame = frameFor(refId);
      if (event && event.target !== frame) return;
      disconnect();
      setResult(undefined);
      if (!frame?.contentWindow) return;
      const { port1, port2 } = new MessageChannel();
      port = port1;
      port1.onmessage = ({ data }) => {
        if (port === port1 && valid(data)) setResult({ id: refId, status: data });
      };
      frame.contentWindow.postMessage(
        'storybook:federation:connect',
        new URL(url, document.baseURI).origin,
        [port2]
      );
    };
    document.addEventListener('load', connect, true);
    connect();
    return () => {
      document.removeEventListener('load', connect, true);
      disconnect();
    };
  }, [refId, url, enabled]);
  return (
    <Status.Provider value={enabled && result?.id === refId ? result?.status : undefined}>
      {children}
    </Status.Provider>
  );
}

const Panel = styled.div(({ theme }) => ({
  display: 'grid',
  gap: 12,
  padding: 12,
  width: 340,
  maxWidth: '85vw',
  whiteSpace: 'normal',
  fontSize: theme.typography.size.s2,
  overflowWrap: 'anywhere',
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    textAlign: 'left',
    fontSize: theme.typography.size.s1,
  },
  'th,td': { padding: '6px 6px 6px 0', borderBottom: '1px solid ' + theme.appBorderColor },
  th: { color: theme.textMutedColor },
}));
const Dot = styled.span<{ tone: string }>(({ theme, tone }) => ({
  display: 'inline-block',
  width: 8,
  height: 8,
  borderRadius: '50%',
  background:
    tone === 'Blocked'
      ? theme.color.negative
      : tone === 'Warning'
        ? theme.color.warning
        : tone === 'Live'
          ? theme.color.positive
          : theme.textMutedColor,
}));

export const federationTool: Addon_BaseType = {
  id: 'federation',
  title: 'Federation',
  type: Addon_TypesEnum.TOOLEXTRA,
  render: FederationTool,
};

function FederationTool() {
  const reported = useFederationStatus();
  const api = useStorybookApi();
  const { refs, refId, storyId, viewMode, customQueryParams } = useStorybookState();
  if (!storyId) return null;
  const names = globalThis.STORYBOOK_OVERRIDE_NAMES;
  const status: FederationStatus | undefined =
    reported ??
    (names?.length &&
    (refId
      ? refs[refId]?.isProject && refs[refId]?.previewInitialized
      : !globalThis.STORYBOOK_WORKSPACE_ONLY)
      ? {
          mode: 'unverified',
          packages: [],
          skipped: names.map((name) => ({
            name,
            reason: 'This preview has not confirmed the override.',
          })),
        }
      : undefined);
  if (!status) return null;
  const title = refId ? refs[refId]?.title || refId : 'Workspace root';
  const toggle = () => {
    const frame = frameFor(refId);
    if (!frame || !refId) return;
    const url = new URL(
      api.getStoryHrefs(storyId, { refId, viewMode, queryParams: customQueryParams }).previewHref,
      document.baseURI
    );
    url.searchParams.delete('original');
    if (status.mode !== 'original') url.searchParams.set('original', '1');
    frame.src = url.href;
  };
  return (
    <FederationButton
      key={JSON.stringify([refId, status.mode])}
      status={status}
      title={title}
      toggle={refId && status.mode !== 'local' && status.packages.length ? toggle : undefined}
    />
  );
}

function federationLabel(status: FederationStatus) {
  if (status.mode === 'unverified') return 'Warning';
  if (!status.packages.length && status.skipped?.length) return 'Not applied';
  if (status.mode === 'original') return 'Original';
  if (status.blocked) return 'Blocked';
  if (status.pending) return 'Building';
  if (status.packages.some((p) => p.stale || p.warning)) return 'Warning';
  return 'Live';
}

export function FederationButton({
  status,
  title,
  toggle,
}: {
  status: FederationStatus;
  title: string;
  toggle?: () => void;
}) {
  const original = status.mode === 'original';
  const unverified = status.mode === 'unverified';
  const skippedAll = !status.packages.length && !!status.skipped?.length;
  const label = federationLabel(status);
  return (
    <PopoverProvider
      ariaLabel="Federation"
      placement="bottom-end"
      padding="none"
      popover={
        <Panel>
          <strong>{title}</strong>
          {status.blocked && <div>{status.blocked}</div>}
          {original && !skippedAll && <div>Original build · No overrides applied.</div>}
          {status.packages.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>Dependency</th>
                  <th>Installed</th>
                  <th>Previewing</th>
                </tr>
              </thead>
              <tbody>
                {status.packages.map((pkg) => (
                  <React.Fragment key={pkg.name}>
                    <tr>
                      <td>{pkg.name}</td>
                      <td>{pkg.installed ?? '—'}</td>
                      <td>
                        {original
                          ? 'Installed'
                          : status.pending || status.blocked
                            ? '—'
                            : 'Local ' + (pkg.version ?? '')}
                      </td>
                    </tr>
                    {!original && pkg.entry && (
                      <tr>
                        <td colSpan={3}>
                          Entry: <code>{pkg.entry}</code>
                        </td>
                      </tr>
                    )}
                    {!original && (pkg.warning || pkg.stale) && (
                      <tr>
                        <td colSpan={3}>
                          {pkg.stale && 'Build failed. Showing the last successful build. '}
                          {pkg.warning}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          )}
          {!!status.skipped?.length && (
            <details open={!!skippedAll}>
              <summary>
                {unverified ? 'Unverified overrides' : 'Overrides not applied'} (
                {status.skipped.length})
              </summary>
              {status.skipped.map(({ name, reason }) => (
                <p key={name}>
                  <strong>{name}</strong> · {reason}
                </p>
              ))}
            </details>
          )}
          {toggle && (
            <Button ariaLabel={false} onClick={toggle}>
              {original ? 'Retry overrides' : 'View original'}
            </Button>
          )}
        </Panel>
      }
    >
      <Button variant="ghost" padding="small" ariaLabel={'Federation: ' + label}>
        <Dot tone={label} />
        {label}
      </Button>
    </PopoverProvider>
  );
}
