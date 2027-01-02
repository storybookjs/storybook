import React, { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react';

import { Button, Modal, ToggleButton } from 'storybook/internal/components';

import {
  BookmarkHollowIcon,
  CommandIcon,
  ComponentIcon,
  DocumentIcon,
  SearchIcon,
} from '@storybook/icons';

import {
  type API_KeyCollection,
  eventMatchesShortcut,
  shortcutToHumanString,
} from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';

import { PreviewPane } from './PreviewPane.tsx';
import {
  type EntryItem,
  type Item,
  KINDS,
  type Kind,
  createSearch,
  getTextParts,
} from './search.ts';

const MAX_RESULTS = 50;

const KIND_LABELS: Record<Kind, string> = {
  component: 'Component',
  story: 'Story',
  docs: 'Doc',
  command: 'Command',
};

const KIND_ICONS = {
  component: ComponentIcon,
  story: BookmarkHollowIcon,
  docs: DocumentIcon,
  command: CommandIcon,
};

const KindIcon = styled(({ kind, ...props }: { kind: Kind; className?: string }) => {
  const Icon = KIND_ICONS[kind];
  return <Icon aria-hidden {...props} />;
})(({ theme, kind }) => ({
  flex: 'none',
  color: {
    component: theme.color.secondary,
    story: theme.color.seafoam,
    docs: theme.color.gold,
    command: theme.base === 'dark' ? '#B88DE0' : theme.color.purple,
  }[kind],
}));

const SearchRow = styled.label(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '0 16px',
  height: 48,
  borderBottom: `1px solid ${theme.appBorderColor}`,
  color: theme.textMutedColor,
}));

const Input = styled.input(({ theme }) => ({
  flex: 1,
  minWidth: 0,
  height: '100%',
  border: 0,
  outline: 0,
  padding: 0,
  background: 'transparent',
  color: theme.color.defaultText,
  fontFamily: 'inherit',
  fontSize: theme.typography.size.s3,
  '&::placeholder': { color: theme.textMutedColor, opacity: 1 },
}));

const Filters = styled.div(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 6,
  padding: '10px 16px',
  borderBottom: `1px solid ${theme.appBorderColor}`,
}));

const Body = styled.div({
  display: 'flex',
  height: 'min(420px, calc(85vh - 48px))',
});

const List = styled.div({
  flex: '1 1 60%',
  minWidth: 0,
  overflowY: 'auto',
  padding: '4px 0 8px',
});

const Side = styled.div(({ theme }) => ({
  flex: '1 1 40%',
  minWidth: 0,
  overflowY: 'auto',
  padding: 20,
  borderLeft: `1px solid ${theme.appBorderColor}`,
  '@media (max-width: 599px)': { display: 'none' },
}));

const GroupTitle = styled.div(({ theme }) => ({
  padding: '10px 16px 6px',
  fontSize: theme.typography.size.s2 - 1,
  fontWeight: theme.typography.weight.bold,
  color: theme.textMutedColor,
}));

const Option = styled.div(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  minHeight: 40,
  padding: '4px 16px',
  cursor: 'pointer',
  fontSize: theme.typography.size.s2,
  '&[aria-selected="true"]': { background: theme.background.hoverable },
}));

const Tiles = styled.div({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
  gap: 10,
  padding: '0 16px 4px',
});

const Tile = styled.div(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  minWidth: 0,
  padding: 10,
  cursor: 'pointer',
  borderRadius: theme.appBorderRadius,
  boxShadow: `inset 0 0 0 1px ${theme.appBorderColor}`,
  fontSize: theme.typography.size.s2,
  '&[aria-selected="true"]': { boxShadow: `inset 0 0 0 2px ${theme.color.secondary}` },
}));

const Labels = styled.div({
  flex: 1,
  minWidth: 0,
  '& > *': { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
});

const Name = styled.div(({ theme }) => ({
  fontWeight: theme.typography.weight.bold,
  color: theme.color.defaultText,
}));

const Path = styled.div(({ theme }) => ({
  fontSize: theme.typography.size.s1,
  color: theme.textMutedColor,
}));

const Match = styled.mark(({ theme }) => ({
  background: 'transparent',
  color: theme.base === 'light' ? theme.color.secondary : theme.barSelectedColor,
}));

const Keys = styled.span({ display: 'flex', gap: 4 });

const Key = styled.kbd(({ theme }) => ({
  padding: '0 6px',
  borderRadius: 3,
  fontFamily: theme.typography.fonts.base,
  fontSize: theme.typography.size.s1,
  lineHeight: '18px',
  background: theme.base === 'light' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.1)',
  color: theme.color.defaultText,
}));

const Message = styled.p(({ theme }) => ({
  margin: 0,
  padding: '48px 20px',
  textAlign: 'center',
  fontSize: theme.typography.size.s2,
  color: theme.textMutedColor,
}));

const MoreButton = styled(Button)({ margin: '4px 12px' });

const ScreenReaderStatus = ({ children }: { children: string }) => (
  <div className="sb-sr-only" role="status">
    {children}
  </div>
);

export interface PaletteProps {
  open: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Every item that can be found. */
  items: Item[];
  /** The entries opened last, the newest first. */
  recent: EntryItem[];
  /** The items listed before the user types. */
  suggestions: Item[];
  onSelect: (item: Item) => void;
  /** The keys that opened the palette. They close it too. */
  shortcut?: API_KeyCollection;
}

export const Palette = ({ open, onOpenChange, ...props }: PaletteProps) => (
  <Modal
    open={open}
    onOpenChange={onOpenChange}
    ariaLabel="Command palette"
    width={720}
    transitionDuration={120}
  >
    <PaletteContent {...props} onClose={() => onOpenChange(false)} />
  </Modal>
);

const PaletteContent = ({
  items,
  recent,
  suggestions,
  onSelect,
  onClose,
  shortcut,
}: Omit<PaletteProps, 'open' | 'onOpenChange'> & { onClose: () => void }) => {
  const id = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<Kind>();
  const [limit, setLimit] = useState(MAX_RESULTS);
  const [activeKey, setActiveKey] = useState<string>();

  const search = useMemo(() => createSearch(items), [items]);
  const isSearching = query.trim() !== '' || kind !== undefined;
  const found = useMemo(() => {
    if (!isSearching) {
      return suggestions;
    }
    const matching = query.trim() ? search(query) : items;
    return kind ? matching.filter((item) => item.kind === kind) : matching;
  }, [isSearching, items, kind, query, search, suggestions]);

  const tiles = isSearching ? [] : recent;
  const rows = found.slice(0, limit);
  const options: Item[] = [...tiles, ...rows];
  const activeIndex = Math.max(
    options.findIndex(({ key }) => key === activeKey),
    0
  );
  const active = options[activeIndex];
  const hiddenCount = found.length - rows.length;
  const listId = `${id}-list`;
  const getOptionId = (item: Item) => `${id}-${item.key}`;

  useEffect(() => {
    if (active) {
      document.getElementById(`${id}-${active.key}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [active, id]);

  const startOver = () => {
    setActiveKey(undefined);
    setLimit(MAX_RESULTS);
    listRef.current?.scrollTo({ top: 0 });
  };

  const moveTo = (index: number) => {
    const last = options.length - 1;
    setActiveKey(options[index < 0 ? last : index > last ? 0 : index]?.key);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    // Storybook ignores shortcuts in inputs, and the browser would act on the keys instead.
    if (shortcut && shortcut.length > 1 && eventMatchesShortcut(event, shortcut)) {
      event.preventDefault();
      onClose();
      return;
    }
    const isOnTile = activeIndex < tiles.length;
    const isQueryEmpty = query === '';

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        moveTo(isOnTile ? tiles.length : activeIndex + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveTo(isOnTile ? -1 : activeIndex === tiles.length ? 0 : activeIndex - 1);
        break;
      case 'ArrowRight':
        if (isOnTile && isQueryEmpty) {
          event.preventDefault();
          moveTo(Math.min(activeIndex + 1, tiles.length - 1));
        }
        break;
      case 'ArrowLeft':
        if (isOnTile && isQueryEmpty) {
          event.preventDefault();
          moveTo(Math.max(activeIndex - 1, 0));
        }
        break;
      case 'Enter':
        event.preventDefault();
        if (active) {
          onSelect(active);
        }
        break;
    }
  };

  const getOptionProps = (item: Item) => ({
    id: getOptionId(item),
    role: 'option',
    'aria-selected': item === active,
    onClick: () => onSelect(item),
    onPointerMove: () => setActiveKey(item.key),
  });

  return (
    <>
      <SearchRow>
        <SearchIcon aria-hidden size={16} />
        <Input
          role="combobox"
          aria-label="Search components, stories, docs, and commands"
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active ? getOptionId(active) : undefined}
          placeholder="Search components, stories, docs, and commands…"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            startOver();
          }}
          onKeyDown={onKeyDown}
        />
      </SearchRow>
      <Filters role="group" aria-label="Show only">
        {KINDS.map((each) => (
          <ToggleButton
            key={each}
            ariaLabel={false}
            size="small"
            pressed={kind === each}
            onClick={() => {
              setKind(kind === each ? undefined : each);
              startOver();
            }}
          >
            <KindIcon kind={each} />
            {KIND_LABELS[each]}
          </ToggleButton>
        ))}
      </Filters>
      <Body>
        <List ref={listRef}>
          <div id={listId} role="listbox" aria-label="Results">
            {tiles.length > 0 && (
              <div role="group" aria-labelledby={`${id}-recent`}>
                <GroupTitle id={`${id}-recent`}>Recently opened</GroupTitle>
                <Tiles>
                  {tiles.map((item) => (
                    <Tile key={item.key} {...getOptionProps(item)}>
                      <KindIcon kind={item.kind} />
                      <Labels>
                        <Name>{item.name}</Name>
                        <Path>{item.path.at(-1)}</Path>
                      </Labels>
                    </Tile>
                  ))}
                </Tiles>
              </div>
            )}
            {rows.length > 0 && (
              <div role="group" aria-labelledby={`${id}-rows`}>
                <GroupTitle id={`${id}-rows`}>{isSearching ? 'Results' : 'Commands'}</GroupTitle>
                {rows.map((item) => (
                  <Option key={item.key} {...getOptionProps(item)}>
                    <KindIcon kind={item.kind} />
                    <Labels>
                      <Name>
                        {getTextParts(item.name, query).map(({ text, isMatch }, index) =>
                          isMatch ? <Match key={index}>{text}</Match> : text
                        )}
                      </Name>
                      {item.path.length > 0 && <Path>{item.path.join(' / ')}</Path>}
                    </Labels>
                    {item.kind === 'command' && item.command.keys && (
                      <Keys>
                        {item.command.keys.map((key) => (
                          <Key key={key}>{shortcutToHumanString([key])}</Key>
                        ))}
                      </Keys>
                    )}
                  </Option>
                ))}
              </div>
            )}
          </div>
          {options.length === 0 && <Message>No results found</Message>}
          {hiddenCount > 0 && (
            <MoreButton ariaLabel={false} variant="ghost" onClick={() => setLimit(Infinity)}>
              Show {hiddenCount} more results
            </MoreButton>
          )}
        </List>
        {isSearching && active && (
          <Side>
            <PreviewPane item={active} items={items} onSelect={onSelect} />
          </Side>
        )}
      </Body>
      <ScreenReaderStatus>
        {isSearching ? `${found.length} ${found.length === 1 ? 'result' : 'results'}` : ''}
      </ScreenReaderStatus>
    </>
  );
};
