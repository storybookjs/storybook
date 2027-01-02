import React, { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react';

import { Button, Modal, ToggleButton } from 'storybook/internal/components';

import { SearchIcon } from '@storybook/icons';

import { type API_KeyCollection, eventMatchesShortcut } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';

import { Columns, NARROW_QUERY, getRowId } from './Columns.tsx';
import { KindIcon } from './KindIcon.tsx';
import { PreviewPane } from './PreviewPane.tsx';
import { Key, ShortcutKeys } from './ShortcutKeys.tsx';
import { type Browser, type Direction, type Row, move, selectRow } from './columns.ts';
import { type Item, KINDS, type Kind, createSearch, getTextParts } from './search.ts';

const MAX_RESULTS = 50;

const BROWSE_KEYS: Record<string, Direction | undefined> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Home: 'start',
  End: 'end',
};

const KIND_LABELS: Record<Kind, string> = {
  component: 'Component',
  story: 'Story',
  docs: 'Doc',
  command: 'Command',
};

const SearchRow = styled.label(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '0 16px',
  flex: 'none',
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
  flex: 'none',
  flexWrap: 'wrap',
  gap: 6,
  padding: '10px 16px',
  borderBottom: `1px solid ${theme.appBorderColor}`,
}));

const Layout = styled.div({ display: 'flex', flexDirection: 'column', maxHeight: '85vh' });

const Body = styled.div({
  display: 'flex',
  flex: '0 1 432px',
  minHeight: 144,
});

const Hints = styled.div(({ theme }) => ({
  display: 'flex',
  flex: 'none',
  gap: 20,
  padding: '10px 16px',
  borderTop: `1px solid ${theme.appBorderColor}`,
  fontSize: theme.typography.size.s1,
  color: theme.textMutedColor,
  [`@media ${NARROW_QUERY}, (max-height: 479px)`]: { display: 'none' },
}));

const Hint = styled.span({ display: 'flex', alignItems: 'center', gap: 4 });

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
  /** The columns shown before the user types. */
  browser: Browser;
  /** The key of the entry that is open. The columns start there. */
  currentKey?: string;
  onSelect: (item: Item) => void;
  /** The keys that opened the palette. They close it too. */
  shortcut?: API_KeyCollection;
}

export const Palette = ({ open, onOpenChange, ...props }: PaletteProps) => (
  <Modal
    open={open}
    onOpenChange={onOpenChange}
    ariaLabel="Command palette"
    width={1040}
    transitionDuration={120}
  >
    <PaletteContent {...props} onClose={() => onOpenChange(false)} />
  </Modal>
);

const PaletteContent = ({
  items,
  browser,
  currentKey,
  onSelect,
  onClose,
  shortcut,
}: Omit<PaletteProps, 'open' | 'onOpenChange'> & { onClose: () => void }) => {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const foundKeyRef = useRef<string>(undefined);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<Kind>();
  const [limit, setLimit] = useState(MAX_RESULTS);
  const [activeKey, setActiveKey] = useState<string>();

  const [stored, setPosition] = useState(() => browser.getPosition(currentKey));
  const [spokenColumn, setSpokenColumn] = useState('');

  const search = useMemo(() => createSearch(items), [items]);
  const isSearching = query.trim() !== '' || kind !== undefined;
  const found = useMemo(() => {
    if (!isSearching) {
      return [];
    }
    const matching = query.trim() ? search(query) : items;
    return kind ? matching.filter((item) => item.kind === kind) : matching;
  }, [isSearching, items, kind, query, search]);

  const options = found.slice(0, limit);
  const activeIndex = Math.max(
    options.findIndex(({ key }) => key === activeKey),
    0
  );
  const active = options[activeIndex];

  const columns = useMemo(() => browser.getColumns(stored), [browser, stored]);
  const position = { ...stored, depth: Math.min(stored.depth, columns.length - 1) };
  const column = columns[position.depth];
  const row: Row | undefined = column.rows[column.current];

  const hiddenCount = found.length - options.length;
  const listId = `${id}-list`;
  const columnsId = `${id}-columns`;
  const getOptionId = (item: Item) => `${id}-${item.key}`;

  useEffect(() => {
    if (active) {
      document.getElementById(`${id}-${active.key}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [active, id]);

  const changeSearch = (nextQuery: string, nextKind: Kind | undefined) => {
    // Erasing a query letter by letter finds other things on the way, which the user didn't look for.
    const isErasing = nextQuery !== query && query.startsWith(nextQuery);
    foundKeyRef.current = (isErasing && foundKeyRef.current) || active?.key;
    // The columns open at what was found, to show what is around it.
    if (foundKeyRef.current && nextQuery.trim() === '' && !nextKind) {
      setPosition(browser.getPosition(foundKeyRef.current));
    }
    if (!isErasing) {
      foundKeyRef.current = undefined;
    }
    setQuery(nextQuery);
    setKind(nextKind);
    setActiveKey(undefined);
    setLimit(MAX_RESULTS);
    setSpokenColumn('');
    listRef.current?.scrollTo({ top: 0 });
  };

  const goTo = (next: typeof position) => {
    setPosition(next);
    if (next.depth !== position.depth) {
      const { label, rows } = browser.getColumns(next)[next.depth];
      setSpokenColumn(`${label}, ${rows.length} ${rows.length === 1 ? 'item' : 'items'}`);
    }
  };

  const go = (direction: Direction) => goTo(move(columns, position, direction));

  const openRow = (opened: Row | undefined) => {
    if (opened?.item) {
      onSelect(opened.item);
    } else {
      go('right');
    }
  };

  const pressRow = (pressed: Row, depth: number) => {
    if (pressed.item && pressed.kind !== 'component') {
      onSelect(pressed.item);
      return;
    }
    const next = selectRow(position, depth, pressed);
    // A narrow window shows one column, so the next one takes its place.
    goTo(
      window.matchMedia(NARROW_QUERY).matches ? move(browser.getColumns(next), next, 'right') : next
    );
  };

  const moveTo = (index: number) => {
    const last = options.length - 1;
    foundKeyRef.current = undefined;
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
    if (!isSearching && query === '') {
      const direction = BROWSE_KEYS[event.key];
      const hasModifier = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
      if (direction && !hasModifier) {
        event.preventDefault();
        go(direction);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        openRow(row);
      }
      return;
    }

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        moveTo(activeIndex + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveTo(activeIndex - 1);
        break;
      case 'Enter':
        event.preventDefault();
        if (active) {
          onSelect(active);
        } else if (!isSearching) {
          openRow(row);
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

  const activeId = isSearching
    ? active && getOptionId(active)
    : row && getRowId(columnsId, position.depth, row);

  return (
    <Layout>
      <SearchRow>
        <SearchIcon aria-hidden size={16} />
        <Input
          ref={inputRef}
          role="combobox"
          aria-label="Search components, stories, docs, and commands"
          aria-expanded={!isSearching || options.length > 0}
          aria-controls={
            isSearching ? listId : columns.map((_, index) => `${columnsId}-${index}`).join(' ')
          }
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          placeholder="Search components, stories, docs, and commands…"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => changeSearch(event.target.value, kind)}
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
            onClick={() => changeSearch(query, kind === each ? undefined : each)}
          >
            <KindIcon kind={each} />
            {KIND_LABELS[each]}
          </ToggleButton>
        ))}
      </Filters>
      <Body>
        {isSearching ? (
          <>
            <List ref={listRef}>
              <div id={listId} role="listbox" aria-label="Results">
                {options.map((item) => (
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
                    {item.kind === 'command' && <ShortcutKeys keys={item.command.keys} />}
                  </Option>
                ))}
              </div>
              {options.length === 0 && <Message>No results found</Message>}
              {hiddenCount > 0 && (
                <MoreButton ariaLabel={false} variant="ghost" onClick={() => setLimit(Infinity)}>
                  Show {hiddenCount} more results
                </MoreButton>
              )}
            </List>
            {active && (
              <Side>
                <PreviewPane item={active} items={items} onSelect={onSelect} />
              </Side>
            )}
          </>
        ) : (
          <Columns
            id={columnsId}
            columns={columns}
            depth={position.depth}
            currentKey={currentKey}
            onPress={pressRow}
            onBack={() => {
              go('left');
              inputRef.current?.focus();
            }}
          />
        )}
      </Body>
      <Hints>
        <Hint>
          <Key>↑</Key> <Key>↓</Key> move
        </Hint>
        {!isSearching && (
          <Hint>
            <Key>←</Key> <Key>→</Key> change column
          </Hint>
        )}
        <Hint>
          <Key>Enter</Key> open
        </Hint>
        <Hint>
          <Key>Esc</Key> close
        </Hint>
      </Hints>
      <ScreenReaderStatus>
        {isSearching
          ? `${found.length} ${found.length === 1 ? 'result' : 'results'}`
          : spokenColumn}
      </ScreenReaderStatus>
    </Layout>
  );
};
