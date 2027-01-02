import React, { type ReactNode, useLayoutEffect, useRef } from 'react';

import type { Addon_BaseType, Addon_Collection } from 'storybook/internal/types';

const renderedNames = new Map<string, string>();

export const PanelTitle = ({ title: Title }: Pick<Addon_BaseType, 'title'>) =>
  typeof Title === 'function' ? <Title /> : <>{Title as ReactNode}</>;

/** The name of a panel as text, for places that cannot render its title. */
export const getPanelName = (id: string, { experimental_name: name, title }: Addon_BaseType) =>
  name ?? (typeof title === 'string' ? title : renderedNames.get(id)) ?? id;

const NameReader = ({ id, title }: { id: string; title: Addon_BaseType['title'] }) => {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    // The number at the end is the count that many titles show in a badge.
    const text = ref.current?.textContent?.replace(/\s*\d+$/, '').trim();
    if (text) {
      renderedNames.set(id, text);
    }
  });
  return (
    <span ref={ref} hidden>
      <PanelTitle title={title} />
    </span>
  );
};

/** Renders the titles that are components out of sight, to read the name of those panels. */
export const PanelNameReaders = ({ panels }: { panels: Addon_Collection<Addon_BaseType> }) => (
  <>
    {Object.entries(panels)
      .filter(([, { experimental_name: name, title }]) => !name && typeof title !== 'string')
      .map(([id, { title }]) => (
        <NameReader key={id} id={id} title={title} />
      ))}
  </>
);
