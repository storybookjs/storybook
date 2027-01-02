import React from 'react';

import { Button, Placeholder } from 'storybook/internal/components';
import type {
  Addon_PanelSummaryProps,
  ArgTypes,
  Args,
  StrictArgTypes,
} from 'storybook/internal/types';

import { ChevronSmallRightIcon, UndoIcon } from '@storybook/icons';

import { useArgs, useGlobals, useParameter, useStorybookState } from 'storybook/manager-api';
import type { DocgenService } from 'storybook/open-service';
import { styled } from 'storybook/theming/emotion';

import { ArgControl } from '../../../../addons/docs/src/blocks/components/ArgsTable/ArgControl.tsx';
import { includeConditionalArg } from '../../csf/includeConditionalArg.ts';
import { PARAM_KEY } from '../constants.ts';
import { type ControlsParameters, ControlsRows, applyPresetColors } from './ControlsPanel.tsx';

const MAX_CONTROLS = 3;

const Field = styled.div(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontSize: theme.typography.size.s2,
}));

const Footer = styled.div({
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
});

const hasControl = ({ control }: StrictArgTypes[string]) =>
  typeof control === 'object' ? !control.disable : !!control;

const isIncluded = (row: StrictArgTypes[string], args: Args, globals: Args) => {
  try {
    return includeConditionalArg(row, args, globals);
  } catch {
    return false;
  }
};

type ControlRow = StrictArgTypes[string] & { key: string };

/** The rows that have a control, with the args that the story itself sets first. */
export const getControlRows = (
  rows: StrictArgTypes,
  args: Args,
  initialArgs: Args,
  globals: Args
): ControlRow[] => {
  const withControl = Object.entries(rows)
    .filter(([, row]) => hasControl(row) && !row.table?.disable && isIncluded(row, args, globals))
    .map(([key, row]) => ({ ...row, key, name: row.name ?? key }));
  const isSet = ({ key }: { key: string }) => initialArgs[key] !== undefined;
  return [...withControl.filter(isSet), ...withControl.filter((row) => !isSet(row))];
};

interface ControlsSummaryProps extends Addon_PanelSummaryProps {
  docgenService?: DocgenService;
}

const Fields = ({
  rows,
  isLoading,
  openPanel,
}: Addon_PanelSummaryProps & { rows: ArgTypes; isLoading: boolean }) => {
  const [args, updateArgs, resetArgs, initialArgs] = useArgs();
  const [globals] = useGlobals();
  const { presetColors } = useParameter<ControlsParameters>(PARAM_KEY, {});
  const controls = getControlRows(
    applyPresetColors(rows, presetColors) as StrictArgTypes,
    args ?? {},
    initialArgs ?? {},
    globals
  );

  if (controls.length === 0) {
    return isLoading ? (
      <Placeholder>Loading controls…</Placeholder>
    ) : (
      <div>This story has no controls</div>
    );
  }

  return (
    <>
      {controls.slice(0, MAX_CONTROLS).map((row) => (
        <Field key={row.key}>
          {row.name}
          <ArgControl
            row={row}
            arg={args?.[row.key]}
            updateArgs={updateArgs}
            isRequired={!!row.type?.required}
            controlsId="summary"
          />
        </Field>
      ))}
      <Footer>
        <Button ariaLabel={false} variant="ghost" padding="none" onClick={openPanel}>
          {controls.length === 1 ? 'View control' : `View all ${controls.length} controls`}{' '}
          <ChevronSmallRightIcon />
        </Button>
        <Button
          ariaLabel="Reset controls"
          variant="ghost"
          padding="small"
          onClick={() => resetArgs()}
        >
          <UndoIcon />
        </Button>
      </Footer>
    </>
  );
};

export const ControlsSummary = ({ docgenService, openPanel }: ControlsSummaryProps) => {
  const { path } = useStorybookState();
  return (
    <ControlsRows docgenService={docgenService}>
      {(rows, isLoading) => (
        // The key resets what the controls remember, such as an open color picker, per story.
        <Fields key={path} rows={rows} isLoading={isLoading} openPanel={openPanel} />
      )}
    </ControlsRows>
  );
};
