import React, { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import type { Addon_BaseType, Addon_Collection } from 'storybook/internal/types';

import { PanelErrorBoundary } from './PanelErrorBoundary.tsx';

const createHost = () => {
  const host = document.createElement('div');
  host.style.height = '100%';
  return host;
};

/** Gives every panel one DOM element of its own, which can move without losing the panel's state. */
export const usePanelHosts = () => {
  const hosts = useRef(new Map<string, HTMLElement>()).current;
  return (id: string) => {
    const host = hosts.get(id) ?? createHost();
    hosts.set(id, host);
    return host;
  };
};

interface PanelPortalsProps {
  panels: Addon_Collection<Addon_BaseType>;
  getHost: (id: string) => HTMLElement;
}

/** Renders every panel once, like the tabs do, because panels also work while they are hidden. */
export const PanelPortals = ({ panels, getHost }: PanelPortalsProps) => (
  <>
    {Object.entries(panels).map(([id, { render: Panel }]) =>
      createPortal(
        <PanelErrorBoundary panelId={id}>
          <Panel active />
        </PanelErrorBoundary>,
        getHost(id),
        id
      )
    )}
  </>
);

/** The place where a panel shows now. A panel can be in one slot at a time. */
export const PanelSlot = ({ host }: { host: HTMLElement }) => {
  const slot = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    slot.current?.append(host);
    return () => host.remove();
  }, [host]);

  return <div ref={slot} style={{ height: '100%' }} />;
};
