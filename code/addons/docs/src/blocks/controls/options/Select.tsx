import type { ChangeEvent, FC } from 'react';
import React from 'react';

import { logger } from 'storybook/internal/client-logger';

import { ChevronSmallDownIcon } from '@storybook/icons';

import { type CSSObject, styled } from 'storybook/theming/emotion';

import { getControlId } from '../helpers';
import type { ControlProps, NormalizedOptionsConfig, OptionsSelection } from '../types';
import { selectedKey, selectedKeys, selectedValues } from './helpers';

const styleResets: CSSObject = {
  // resets
  appearance: 'none',
  border: '0 none',
  boxSizing: 'inherit',
  display: ' block',
  margin: ' 0',
  background: 'transparent',
  padding: 0,
  fontSize: 'inherit',
  position: 'relative',
};

const OptionsSelect = styled.select(styleResets, ({ theme }) => ({
  boxSizing: 'border-box',
  position: 'relative',
  // The end of the text stays clear of the chevron that stands over it.
  padding: '6px 30px 6px 10px',
  width: '100%',
  textOverflow: 'ellipsis',

  color: theme.input.color || 'inherit',
  background: theme.input.background,
  borderRadius: theme.input.borderRadius,
  boxShadow: `${theme.input.border} 0 0 0 1px inset`,

  fontSize: theme.typography.size.s2 - 1,
  lineHeight: '20px',

  '&:focus': {
    boxShadow: `${theme.color.secondary} 0 0 0 1px inset`,
    outline: 'none',
  },

  '&[disabled]': {
    cursor: 'not-allowed',
    opacity: 0.5,
  },

  '::placeholder': {
    color: theme.textMutedColor,
  },

  '&[multiple]': {
    overflow: 'auto',
    padding: 0,

    option: {
      display: 'block',
      padding: '6px 10px',
      marginLeft: 1,
      marginRight: 1,

      '&:hover': {
        background: theme.background.hoverable,
      },
      '&:checked': {
        background: 'transparent',
        color: theme.color.secondary,
        fontWeight: theme.typography.weight.bold,
      },
    },
  },
}));

const SelectWrapper = styled.span(({ theme }) => ({
  display: 'inline-block',
  lineHeight: 'normal',
  overflow: 'hidden',
  position: 'relative',
  verticalAlign: 'top',
  width: '100%',

  svg: {
    position: 'absolute',
    zIndex: 1,
    pointerEvents: 'none',
    height: '12px',
    marginTop: '-6px',
    right: '12px',
    top: '50%',
    fill: theme.textMutedColor,

    path: {
      fill: theme.textMutedColor,
    },
  },
}));

type SelectConfig = NormalizedOptionsConfig & { isMulti: boolean };
type SelectProps = ControlProps<OptionsSelection> & SelectConfig;

const NO_SELECTION = 'Choose option...';

const SingleSelect: FC<SelectProps> = ({
  name,
  storyId,
  controlsId,
  value,
  options,
  onChange,
  argType,
  required,
}) => {
  const handleChange = (e: ChangeEvent<HTMLSelectElement>) => {
    onChange(options[e.currentTarget.value]);
  };
  const selection = selectedKey(value, options) || NO_SELECTION;
  const controlId = getControlId(name, storyId, controlsId);

  const readonly = !!argType?.table?.readonly;

  return (
    <SelectWrapper>
      <ChevronSmallDownIcon />
      <label htmlFor={controlId} className="sb-sr-only">
        {name}
      </label>
      <OptionsSelect
        disabled={readonly}
        id={controlId}
        value={selection}
        onChange={handleChange}
        aria-required={required || undefined}
      >
        <option disabled={selection === NO_SELECTION} key="no-selection">
          {NO_SELECTION}
        </option>
        {Object.keys(options).map((key) => (
          <option key={key} value={key}>
            {key}
          </option>
        ))}
      </OptionsSelect>
    </SelectWrapper>
  );
};

const MultiSelect: FC<SelectProps> = ({
  name,
  storyId,
  controlsId,
  value,
  options,
  onChange,
  argType,
  required,
}) => {
  const handleChange = (e: ChangeEvent<HTMLSelectElement>) => {
    const selection = Array.from(e.currentTarget.options)
      .filter((option) => option.selected)
      .map((option) => option.value);
    onChange(selectedValues(selection, options));
  };
  const selection = selectedKeys(value, options);
  const controlId = getControlId(name, storyId, controlsId);

  const readonly = !!argType?.table?.readonly;

  return (
    <SelectWrapper>
      <label htmlFor={controlId} className="sb-sr-only">
        {name}
      </label>
      <OptionsSelect
        disabled={readonly}
        id={controlId}
        multiple
        value={selection}
        onChange={handleChange}
        aria-required={required || undefined}
      >
        {Object.keys(options).map((key) => (
          <option key={key} value={key}>
            {key}
          </option>
        ))}
      </OptionsSelect>
    </SelectWrapper>
  );
};

export const SelectControl: FC<SelectProps> = (props) => {
  const { name, options } = props;
  if (!options) {
    logger.warn(`Select with no options: ${name}`);
    return <>-</>;
  }

  // oxlint-disable-next-line react-classic/destructuring-assignment
  return props.isMulti ? <MultiSelect {...props} /> : <SingleSelect {...props} />;
};
