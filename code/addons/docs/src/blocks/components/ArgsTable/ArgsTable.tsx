import type { FC } from 'react';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import { once } from 'storybook/internal/client-logger';
import { Button, Link, ResetWrapper } from 'storybook/internal/components';

import { DocumentIcon, UndoIcon } from '@storybook/icons';

import { pickBy } from 'es-toolkit/object';
import { styled } from 'storybook/theming/emotion';

// Bundled, rather than imported from `storybook/internal/csf`, which also pulls in the preview
// annotations and storybook/test: the manager renders this table in the Controls panel.
import { includeConditionalArg } from '../../../../../../core/src/csf/includeConditionalArg.ts';
import { EmptyBlock } from '../EmptyBlock';
import { ArgRow } from './ArgRow';
import { Empty } from './Empty';
import { SectionRow } from './SectionRow';
import { Skeleton } from './Skeleton';
import type { ArgType, ArgTypes, Args, Globals } from './types';

export const TableWrapper = styled.table<{
  compact?: boolean;
  inAddonPanel?: boolean;
  inTabPanel?: boolean;
  isLoading?: boolean;
  titled?: boolean;
}>(({ theme, compact, inAddonPanel, inTabPanel, titled }) => ({
  '&&': {
    // Resets for cascading/system styles
    borderSpacing: 0,
    color: theme.color.defaultText,

    'td, th': {
      padding: 0,
      border: 'none',
      verticalAlign: 'top',
      textOverflow: 'ellipsis',
    },
    // End Resets

    fontSize: theme.typography.size.s2 - 1,
    lineHeight: '19px',
    textAlign: 'start',
    width: '100%',

    // Margin collapse
    marginTop: inAddonPanel ? 0 : 25,
    marginBottom: inAddonPanel ? 0 : 40,

    'thead th:first-of-type, td:first-of-type': {
      // intentionally specify thead here
      width: '25%',
    },

    'th:first-of-type, td:first-of-type': {
      paddingInlineStart: 20,
    },

    'th:nth-of-type(2), td:nth-of-type(2)': {
      ...(compact
        ? null
        : {
            // Description column
            width: '35%',
          }),
    },

    'td:nth-of-type(3)': {
      ...(compact
        ? null
        : {
            // Defaults column
            width: '15%',
          }),
    },

    'th:last-of-type, td:last-of-type': {
      paddingInlineEnd: 20,
      ...(compact
        ? null
        : {
            // Controls column
            width: '25%',
          }),
    },

    th: {
      color: theme.textMutedColor,
      // Browsers center a th that inherits the initial text-align (`start`).
      textAlign: 'start',
      paddingTop: 10,
      paddingBottom: 10,
      paddingInline: 15,
      ...(titled ? { background: theme.background.app } : null),
    },

    td: {
      paddingTop: '10px',
      paddingBottom: '10px',

      '&:not(:first-of-type)': {
        paddingInline: 15,
      },

      '&:last-of-type': {
        paddingInlineEnd: 20,
      },
    },

    // Makes border alignment consistent w/other DocBlocks
    marginInline: inAddonPanel || inTabPanel ? 0 : 1,
    paddingInline: inTabPanel ? 3 : 0,

    tbody: {
      // Safari doesn't love shadows on tbody so we need to use a shadow filter. In order to do this,
      // the table cells all need to be solid so they have a background color applied.
      // I wasn't sure what kinds of content go in these tables so I was extra specific with selectors
      // to avoid unexpected surprises.
      ...(inAddonPanel
        ? null
        : {
            filter:
              theme.base === 'light'
                ? `drop-shadow(0px 1px 3px rgba(0, 0, 0, 0.10))`
                : `drop-shadow(0px 1px 3px rgba(0, 0, 0, 0.20))`,
          }),

      '> tr > *': {
        // For filter to work properly, the table cells all need to be opaque.
        background: theme.background.content,
        borderTop: `1px solid ${theme.appBorderColor}`,
      },

      ...(inAddonPanel
        ? null
        : {
            // This works and I don't know why. :)
            '> tr:first-of-type > *': {
              borderBlockStart: `1px solid ${theme.appBorderColor}`,
            },
            '> tr:last-of-type > *': {
              borderBlockEnd: `1px solid ${theme.appBorderColor}`,
            },
            '> tr > *:first-of-type': {
              borderInlineStart: `1px solid ${theme.appBorderColor}`,
            },
            '> tr > *:last-of-type': {
              borderInlineEnd: `1px solid ${theme.appBorderColor}`,
            },

            // Thank you, Safari, for making me write code like this.
            '> tr:first-of-type > td:first-of-type': {
              borderStartStartRadius: theme.appBorderRadius,
            },
            '> tr:first-of-type > td:last-of-type': {
              borderStartEndRadius: theme.appBorderRadius,
            },
            '> tr:last-of-type > td:first-of-type': {
              borderEndStartRadius: theme.appBorderRadius,
            },
            '> tr:last-of-type > td:last-of-type': {
              borderEndEndRadius: theme.appBorderRadius,
            },
          }),
    },
    // High contrast mode: ensure borders are visible with system colors
    '@media (forced-colors: active)': {
      tbody: {
        filter: 'none',

        '> tr > *': {
          borderColor: 'CanvasText',
        },
      },
    },

    // End awesome table styling
  },
}));

const TablePositionWrapper = styled.div({
  position: 'relative',
});

// A table that is a card of its own, its head inside it. Where it stands under the story whose
// controls it holds, the page joins the two into one card.
const Card = styled(TablePositionWrapper)(({ theme }) => ({
  margin: '25px 0 40px',
  border: `1px solid ${theme.appBorderColor}`,
  borderRadius: theme.appBorderRadius,
  background: theme.background.content,
  overflowX: 'auto',
  boxShadow:
    theme.base === 'light' ? '0px 1px 3px rgba(0, 0, 0, 0.10)' : '0px 1px 3px rgba(0, 0, 0, 0.20)',
  containerType: 'inline-size',
  // On a phone the name and its control are what stay; the description and default give way to
  // nothing, keeping their columns, so a cell that spans them, as a section's, spans the card. The
  // columns have the card's width between them: a control is as wide as its column, and a name too
  // long for its column breaks, so neither leaves the card.
  '@container (max-width: 599px)': {
    // The table's own rules double their class; these double the card's, which outweighs them.
    '&& :is(th, td):is(:nth-of-type(2), :nth-of-type(3)):not([colspan])': {
      width: 0,
      padding: 0,
      border: 0,
      fontSize: 0,
      visibility: 'hidden',
      '> *': { display: 'none' },
    },
    'table.docblock-argstable': { tableLayout: 'fixed' },
    'table.docblock-argstable :is(th, td)': { boxSizing: 'border-box' },
    'table.docblock-argstable thead th:first-of-type, table.docblock-argstable td:first-of-type': {
      width: '40%',
      overflowWrap: 'anywhere',
    },
    'table.docblock-argstable thead th:last-of-type': { width: '60%' },
    'td :is(input, textarea, select)': {
      width: '100%',
      minWidth: 0,
    },
    // What stands beside a control, as the button that edits an object as text, goes under it, a
    // tree of an object breaks, and the fields of a set, as a date and its time, go under another.
    'td:last-of-type > div': { flexWrap: 'wrap' },
    '.rejt-tree': { minWidth: 0, overflowWrap: 'anywhere' },
    'td fieldset': { minInlineSize: 0, flexWrap: 'wrap' },
  },
}));

const ButtonPositionWrapper = styled.div({
  position: 'absolute',
  right: 22,
  top: 10,
});

const StyledButton = styled(Button)({
  margin: '-4px -12px -4px 0',
});

const ElementName = styled.code(({ theme }) => ({
  color: theme.color.defaultText,
  fontFamily: theme.typography.fonts.mono,
  fontSize: 12,
  fontWeight: 'normal',
}));

const CodeEditedNote = styled.td(({ theme }) => ({
  color: theme.textMutedColor,
}));

export enum ArgsTableError {
  NO_COMPONENT = 'No component found.',
  ARGS_UNSUPPORTED = 'Args unsupported. See Args documentation for your framework.',
  NOT_A_STORY_COMPONENT = 'No docs found for this component on this page. Import the story file whose meta.component is this component, or pass `of={ComponentStories}`.',
}

export type SortType = 'alpha' | 'requiredFirst' | 'none';
type SortFn = (a: ArgType, b: ArgType) => number;

const sortFns: Record<SortType, SortFn | null> = {
  alpha: (a: ArgType, b: ArgType) => (a.name ?? '').localeCompare(b.name ?? ''),
  requiredFirst: (a: ArgType, b: ArgType) =>
    Number(!!b.type?.required) - Number(!!a.type?.required) ||
    (a.name ?? '').localeCompare(b.name ?? ''),
  none: null,
};

export interface ArgsTableOptionProps {
  children?: React.ReactNode;
  updateArgs?: (args: Args) => void;
  resetArgs?: (argNames?: string[]) => void;
  /** The story's code was typed in, which the reset puts back with the args, and says so. */
  codeEdited?: boolean;
  /**
   * The story is drawn by code typed for it that takes no args and has no element to set: the
   * controls are read-only and the table says so.
   */
  off?: boolean;
  /** The element of the story's code that the rows are the props of, which the table names. */
  element?: string;
  /** A card of its own, which a page joins to the story whose code it controls. */
  card?: boolean;
  compact?: boolean;
  inAddonPanel?: boolean;
  inTabPanel?: boolean;
  initialExpandedArgs?: boolean;
  isLoading?: boolean;
  sort?: SortType;
  storyId?: string;
  controlsId?: string;
  docsLang?: string;
}
interface ArgsTableDataProps {
  rows: ArgTypes;
  args?: Args;
  globals?: Globals;
}

interface ArgsTableErrorProps {
  error: ArgsTableError;
}

export interface ArgsTableLoadingProps {
  isLoading: boolean;
}

export type ArgsTableProps = ArgsTableOptionProps &
  (ArgsTableDataProps | ArgsTableErrorProps | ArgsTableLoadingProps);

type Rows = ArgType[];
type Subsection = Rows;
type Section = {
  ungrouped: Rows;
  subsections: Record<string, Subsection>;
};
type Sections = {
  ungrouped: Rows;
  ungroupedSubsections: Record<string, Subsection>;
  sections: Record<string, Section>;
};

const groupRows = (rows: ArgType, sort: SortType): Sections => {
  const sections: Sections = { ungrouped: [], ungroupedSubsections: {}, sections: {} };

  if (!rows) {
    return sections;
  }

  Object.entries(rows).forEach(([key, row]) => {
    const { category, subcategory } = row?.table || {};
    if (category) {
      const section = sections.sections[category] || { ungrouped: [], subsections: {} };
      if (!subcategory) {
        section.ungrouped.push({ key, ...row });
      } else {
        const subsection = section.subsections[subcategory] || [];
        subsection.push({ key, ...row });
        section.subsections[subcategory] = subsection;
      }
      sections.sections[category] = section;
    } else if (subcategory) {
      const subsection = sections.ungroupedSubsections[subcategory] || [];
      subsection.push({ key, ...row });
      sections.ungroupedSubsections[subcategory] = subsection;
    } else {
      sections.ungrouped.push({ key, ...row });
    }
  });

  // apply sort
  const sortFn = sortFns[sort];

  const sortSubsection = (record: Record<string, Subsection>) => {
    if (!sortFn) {
      return record;
    }
    return Object.keys(record).reduce<Record<string, Subsection>>(
      (acc, cur) => ({
        ...acc,
        [cur]: record[cur].sort(sortFn),
      }),
      {}
    );
  };

  const sorted = {
    ungrouped: sortFn ? sections.ungrouped.sort(sortFn) : sections.ungrouped,
    ungroupedSubsections: sortSubsection(sections.ungroupedSubsections),
    sections: Object.keys(sections.sections).reduce<Record<string, Section>>(
      (acc, cur) => ({
        ...acc,
        [cur]: {
          ungrouped: sortFn
            ? sections.sections[cur].ungrouped.sort(sortFn)
            : sections.sections[cur].ungrouped,
          subsections: sortSubsection(sections.sections[cur].subsections),
        },
      }),
      {}
    ),
  };

  return sorted;
};

/**
 * Wrap CSF's `includeConditionalArg` in a try catch so that invalid conditionals don't break the
 * entire UI. We can safely swallow the error because `includeConditionalArg` is also called in the
 * preview in `prepareStory`, and that exception will be bubbled up into the UI in a red screen.
 * Nevertheless, we log the error here just in case.
 */
const safeIncludeConditionalArg = (row: ArgType, args: Args, globals: Globals) => {
  try {
    return includeConditionalArg(row, args, globals);
  } catch (err: unknown) {
    once.warn((err as Error).message);
    return false;
  }
};

/**
 * Display the props for a component as a props table. Each row is a collection of ArgDefs, usually
 * derived from docgen info for the component.
 */
export const ArgsTable: FC<ArgsTableProps> = (props) => {
  const {
    updateArgs,
    resetArgs,
    codeEdited,
    off,
    element,
    card,
    compact,
    inAddonPanel,
    inTabPanel,
    initialExpandedArgs,
    sort = 'none',
    isLoading,
    storyId,
    controlsId,
    docsLang,
  } = props;

  const { rows, args, globals } =
    'rows' in props ? props : { rows: undefined, args: undefined, globals: undefined };

  const isResettingRef = useRef(false);
  const [isResetting, setIsResetting] = useState(false);

  useEffect(() => {
    isResettingRef.current = false;
    setIsResetting(false);
  }, [args]);

  const handleResetClick = useCallback(() => {
    if (!isResettingRef.current && resetArgs) {
      isResettingRef.current = true;
      setIsResetting(true);
      resetArgs();
    }
  }, [resetArgs]);

  if ('error' in props) {
    const { error } = props;
    return (
      <EmptyBlock>
        {error}&nbsp;
        <Link href="http://storybook.js.org/docs/?ref=ui" target="_blank" withArrow>
          <DocumentIcon /> Read the docs
        </Link>
      </EmptyBlock>
    );
  }

  // If the story is loading, show a skeleton
  // This happen when you load the manager and the story is not yet loaded

  // If the story is loading, show a skeleton
  // This happen when you load the manager and the story is not yet loaded
  if (isLoading) {
    return <Skeleton />;
  }
  const shown = pickBy(
    rows || {},
    (row) => !row?.table?.disable && safeIncludeConditionalArg(row, args || {}, globals || {})
  );
  const groups: Sections = groupRows(
    off
      ? Object.fromEntries(
          Object.entries(shown).map(([key, row]) => [
            key,
            { ...row, table: { ...row?.table, readonly: true } },
          ])
        )
      : shown,
    sort
  );

  // If there are no controls, show the empty state
  const hasNoUngrouped = groups.ungrouped.length === 0;
  const hasNoSections = Object.entries(groups.sections).length === 0;
  const hasNoUngroupedSubsections = Object.entries(groups.ungroupedSubsections).length === 0;

  const reset = updateArgs && !isLoading && resetArgs && (
    <StyledButton
      variant="ghost"
      padding="small"
      onClick={handleResetClick}
      disabled={isResetting}
      ariaLabel={
        isResetting
          ? 'Resetting controls...'
          : codeEdited
            ? 'Reset code and controls'
            : 'Reset controls'
      }
      lang="en"
    >
      <UndoIcon />
    </StyledButton>
  );

  if (hasNoUngrouped && hasNoSections && hasNoUngroupedSubsections) {
    const empty = <Empty inAddonPanel={inAddonPanel} />;
    // A story without controls can still have code to put back.
    return codeEdited && reset ? (
      <TablePositionWrapper>
        <ButtonPositionWrapper>{reset}</ButtonPositionWrapper>
        {empty}
      </TablePositionWrapper>
    ) : (
      empty
    );
  }

  let colSpan = 1;

  if (updateArgs) {
    colSpan += 1;
  }

  if (!compact) {
    colSpan += 2;
  }
  const expandable = Object.keys(groups.sections).length > 0;

  const common = {
    updateArgs,
    compact,
    inAddonPanel,
    initialExpandedArgs,
    storyId,
    controlsId,
  };

  // In the addon panel the panel is the card already.
  const inCard = Boolean(card) && !inAddonPanel;
  const Position = inCard ? Card : TablePositionWrapper;
  return (
    <ResetWrapper>
      <Position className={inCard ? 'docblock-argstable-card' : undefined}>
        {reset && <ButtonPositionWrapper>{reset}</ButtonPositionWrapper>}

        <TableWrapper
          {...{ compact, inTabPanel }}
          // Inside its card, the table draws no card of its own.
          inAddonPanel={inAddonPanel || inCard}
          titled={inCard || Boolean(element)}
          className="docblock-argstable sb-unstyled"
          lang="en"
        >
          <thead className="docblock-argstable-head">
            <tr>
              <th>
                {/* The rows are the props of the element, which the head names. */}
                {element ? <ElementName>{`<${element}>`}</ElementName> : <span>Name</span>}
              </th>
              {compact ? null : (
                <th>
                  <span>Description</span>
                </th>
              )}
              {compact ? null : (
                <th>
                  <span>Default</span>
                </th>
              )}
              {updateArgs ? (
                <th>
                  <span>Control</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody className="docblock-argstable-body">
            {off && updateArgs && Object.values(shown).some((row) => row?.control) && (
              <tr>
                <CodeEditedNote colSpan={colSpan}>
                  The edited code sets the props now. Reset to use the controls again.
                </CodeEditedNote>
              </tr>
            )}
            {groups.ungrouped.map((row) => (
              <ArgRow
                key={row.key}
                row={row}
                arg={args && args[row.key]}
                docsLang={docsLang}
                {...common}
              />
            ))}

            {Object.entries(groups.ungroupedSubsections).map(([subcategory, subsection]) => (
              <SectionRow
                key={subcategory}
                label={subcategory}
                level="subsection"
                colSpan={colSpan}
              >
                {subsection.map((row) => (
                  <ArgRow
                    key={row.key}
                    row={row}
                    arg={args && args[row.key]}
                    expandable={expandable}
                    {...common}
                  />
                ))}
              </SectionRow>
            ))}

            {Object.entries(groups.sections).map(([category, section]) => (
              <SectionRow key={category} label={category} level="section" colSpan={colSpan}>
                {section.ungrouped.map((row) => (
                  <ArgRow key={row.key} row={row} arg={args && args[row.key]} {...common} />
                ))}
                {Object.entries(section.subsections).map(([subcategory, subsection]) => (
                  <SectionRow
                    key={subcategory}
                    label={subcategory}
                    level="subsection"
                    colSpan={colSpan}
                  >
                    {subsection.map((row) => (
                      <ArgRow
                        key={row.key}
                        row={row}
                        arg={args && args[row.key]}
                        expandable={expandable}
                        {...common}
                      />
                    ))}
                  </SectionRow>
                ))}
              </SectionRow>
            ))}
          </tbody>
        </TableWrapper>
      </Position>
    </ResetWrapper>
  );
};
