import React, { memo, useLayoutEffect, useRef } from 'react';

import { ChevronLeftIcon } from '@storybook/icons';

import { styled } from 'storybook/theming/emotion';

import { KindIcon } from './KindIcon.tsx';
import { ShortcutKeys } from './ShortcutKeys.tsx';
import type { Row, ShownColumn } from './columns.ts';

/** Where the columns take turns, because they don't fit beside each other. */
export const NARROW_QUERY = '(max-width: 719px)';
const NARROW = `@media ${NARROW_QUERY}`;
const MIN_COLUMNS = 3;

const Wrapper = styled.div({ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 });

const BackButton = styled.button(({ theme }) => ({
  display: 'none',
  [NARROW]: {
    display: 'flex',
    flex: 'none',
    alignItems: 'center',
    gap: 10,
    height: 44,
    padding: '0 16px',
    border: 0,
    borderBottom: `1px solid ${theme.appBorderColor}`,
    background: 'transparent',
    color: theme.color.defaultText,
    font: 'inherit',
    fontSize: theme.typography.size.s2,
    fontWeight: theme.typography.weight.bold,
    textAlign: 'left',
    cursor: 'pointer',
    '&:focus-visible': { outline: `2px solid ${theme.color.secondary}`, outlineOffset: -2 },
  },
}));

const Scroller = styled.div({
  position: 'relative',
  display: 'flex',
  flex: 1,
  minHeight: 0,
  overflowX: 'auto',
  overflowY: 'hidden',
});

const ColumnBox = styled.div(({ theme }) => ({
  flex: 'none',
  boxSizing: 'border-box',
  width: 232,
  padding: 8,
  overflowX: 'hidden',
  overflowY: 'auto',
  borderRight: `1px solid ${theme.appBorderColor}`,
  '&:nth-last-of-type(2)': { flex: '1 0 240px' },
  '&:last-of-type': { width: 300, borderRight: 0 },
  [NARROW]: {
    display: 'none',
    '&&[data-active="true"]': { display: 'block', flex: 1, width: 'auto', borderRight: 0 },
  },
}));

const RowBox = styled.div(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  boxSizing: 'border-box',
  minHeight: 36,
  padding: '6px 10px',
  borderRadius: theme.appBorderRadius,
  cursor: 'pointer',
  fontSize: theme.typography.size.s2,
  lineHeight: '20px',
  color: theme.color.defaultText,
  scrollMarginBlock: 8,
  contentVisibility: 'auto',
  containIntrinsicSize: 'auto 36px',
  '&:hover': { background: theme.background.hoverable },
  '&[aria-selected="true"]': {
    background: theme.background.hoverable,
    fontWeight: theme.typography.weight.bold,
  },
  '&[data-active="true"]': {
    background:
      theme.base === 'dark'
        ? `color-mix(in srgb, ${theme.color.secondary}, black 30%)`
        : theme.color.secondary,
    color: theme.color.lightest,
    '& svg, & small': { color: 'inherit' },
  },
  [NARROW]: { minHeight: 44 },
}));

const Divider = styled.div(({ theme }) => ({
  height: 1,
  margin: '8px 10px',
  background: theme.appBorderColor,
}));

const Name = styled.span({
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  // The selected row shows its whole name.
  '[data-active="true"] > &': { whiteSpace: 'normal', overflowWrap: 'anywhere' },
});

const Detail = styled.small(({ theme }) => ({
  flexShrink: 4,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontSize: theme.typography.size.s1,
  fontWeight: theme.typography.weight.regular,
  color: theme.textMutedColor,
}));

const End = styled(Detail)({ flex: 'none', marginLeft: 'auto' });

export const getRowId = (id: string, depth: number, { key }: Row) =>
  `${id}-${depth}-${encodeURIComponent(key)}`;

const getCountLabel = ({ kind, count }: Row) => {
  const [one, many] = kind === 'component' ? ['story', 'stories'] : ['component', 'components'];
  return ` ${count} ${count === 1 ? one : many}`;
};

interface ColumnRowProps {
  id: string;
  row: Row;
  depth: number;
  isCurrent: boolean;
  isActive: boolean;
  isOpen: boolean;
  onPress: (row: Row, depth: number) => void;
}

const ColumnRow = memo(
  ({ id, row, depth, isCurrent, isActive, isOpen, onPress }: ColumnRowProps) => (
    <RowBox
      id={id}
      role="option"
      aria-selected={isCurrent}
      data-active={isActive}
      onClick={() => onPress(row, depth)}
    >
      <KindIcon kind={row.kind} />
      <Name>{row.name}</Name>
      {row.detail && <Detail>{row.detail}</Detail>}
      {isOpen && <End>Open now</End>}
      {row.count !== undefined && (
        <>
          <End aria-hidden>{row.count}</End>
          <span className="sb-sr-only">{getCountLabel(row)}</span>
        </>
      )}
      {row.item?.kind === 'command' && (
        <End as="span">
          <ShortcutKeys keys={row.item.command.keys} />
        </End>
      )}
    </RowBox>
  )
);
ColumnRow.displayName = 'ColumnRow';

interface ColumnsProps {
  id: string;
  columns: ShownColumn[];
  depth: number;
  /** The key of the entry that is open. */
  currentKey?: string;
  onPress: (row: Row, depth: number) => void;
  onBack: () => void;
}

/**
 * The folders, components and stories side by side. The search field keeps the focus and points at
 * the selected row.
 */
export const Columns = ({ id, columns, depth, currentKey, onPress, onBack }: ColumnsProps) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;
  const press = useRef((row: Row, column: number) => onPressRef.current(row, column)).current;

  const last = columns[columns.length - 1];
  const canGoDeeper = last.rows.some(({ item, kind }) => !item || kind === 'component');
  const emptyCount = Math.max(MIN_COLUMNS - columns.length, canGoDeeper ? 1 : 0);
  const parent = depth > 0 ? columns[depth - 1].rows[columns[depth - 1].current] : undefined;

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    scroller
      .querySelectorAll('[aria-selected="true"]')
      .forEach((element) => element.scrollIntoView({ block: 'nearest' }));
    // The selected column and the one it leads to are both in sight.
    const boxes = scroller.children as HTMLCollectionOf<HTMLElement>;
    const from = boxes[depth];
    const to = boxes[Math.min(depth + 1, boxes.length - 1)];
    scroller.scrollLeft = Math.min(
      Math.max(scroller.scrollLeft, to.offsetLeft + to.offsetWidth - scroller.clientWidth),
      from.offsetLeft
    );
  }, [columns, depth]);

  return (
    <Wrapper>
      {parent && (
        <BackButton type="button" onClick={onBack}>
          <ChevronLeftIcon aria-hidden />
          <span className="sb-sr-only">Back from </span>
          <Name>{parent.name}</Name>
        </BackButton>
      )}
      {/* The focus stays in the search field. */}
      <Scroller ref={scrollerRef} onMouseDown={(event) => event.preventDefault()}>
        {columns.map(({ label, rows, current }, column) => (
          <ColumnBox
            key={column}
            id={`${id}-${column}`}
            role="listbox"
            aria-label={label}
            tabIndex={-1}
            data-active={column === depth}
          >
            {rows.map((row, index) => (
              <React.Fragment key={row.key}>
                <ColumnRow
                  id={getRowId(id, column, row)}
                  row={row}
                  depth={column}
                  isCurrent={index === current}
                  isActive={index === current && column === depth}
                  isOpen={row.key === currentKey}
                  onPress={press}
                />
                {row.kind === 'commands' && index < rows.length - 1 && (
                  <Divider role="presentation" />
                )}
              </React.Fragment>
            ))}
          </ColumnBox>
        ))}
        {Array.from({ length: emptyCount }, (_, index) => (
          <ColumnBox key={`empty-${index}`} />
        ))}
      </Scroller>
    </Wrapper>
  );
};
