import type { ChangeEvent, FC } from 'react';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import { Button, Form } from 'storybook/internal/components';

import { clamp } from 'es-toolkit/math';
import { styled } from 'storybook/theming/emotion';

import { getControlId, getControlSetterButtonId } from './helpers';
import type { ControlProps, NumberConfig, NumberValue } from './types';

const Wrapper = styled.label({
  display: 'flex',
});

type NumberProps = ControlProps<NumberValue | null> & NumberConfig;

export const parse = (value: string) => {
  const result = parseFloat(value);
  return Number.isNaN(result) ? undefined : result;
};

export const format = (value: NumberValue) => (value != null ? String(value) : '');

const FormInput = styled(Form.Input)(({ theme }) => ({
  background: theme.base === 'light' ? theme.color.lighter : 'transparent',
}));

export const NumberControl: FC<NumberProps> = ({
  name,
  storyId,
  controlsId,
  value,
  onChange,
  min,
  max,
  step,
  onBlur,
  onFocus,
  argType,
  required,
}) => {
  const [inputValue, setInputValue] = useState(typeof value === 'number' ? value : '');
  const [forceVisible, setForceVisible] = useState(false);
  const [parseError, setParseError] = useState<Error | null>(null);
  const isTyping = useRef(false);
  const readonly = !!argType?.table?.readonly;
  // With a single limit, clamp() would take it for the maximum.
  const clampToLimits = useCallback(
    (number: number) => clamp(number, min ?? -Infinity, max ?? Infinity),
    [min, max]
  );

  const handleChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      isTyping.current = true;
      setInputValue(event.target.value);

      const result = parse(event.target.value);
      if (result === undefined) {
        setParseError(new Error(`'${event.target.value}' is not a number`));
      } else {
        onChange(clampToLimits(result));
        // Clear any previous parse errors
        setParseError(null);
      }
    },
    [onChange, setParseError, clampToLimits]
  );

  const onForceVisible = useCallback(() => {
    setInputValue('0');
    onChange(0);
    setForceVisible(true);
  }, [setForceVisible]);

  const htmlElRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (forceVisible && htmlElRef.current) {
      htmlElRef.current.select();
    }
  }, [forceVisible]);

  useEffect(() => {
    const newInputValue = typeof value === 'number' ? value : '';
    const typed = isTyping.current ? parse(String(inputValue)) : undefined;
    // On the way to 350 with a minimum of 100, the text is 3 while the value is 100. Keep the text.
    const isFromTyping = typed !== undefined && clampToLimits(typed) === value;
    if (!isFromTyping && inputValue !== newInputValue) {
      isTyping.current = false;
      setInputValue(newInputValue);
    }
  }, [value]);

  const finishTyping = (text: string) => {
    const typed = isTyping.current ? parse(text) : undefined;
    isTyping.current = false;
    if (typed !== undefined && clampToLimits(typed) !== typed) {
      setInputValue(clampToLimits(typed));
    }
  };

  if (value === undefined) {
    return (
      <Button
        ariaLabel={false}
        variant="outline"
        size="medium"
        id={getControlSetterButtonId(name, storyId, controlsId)}
        onClick={onForceVisible}
        disabled={readonly}
      >
        Set number
      </Button>
    );
  }

  return (
    <Wrapper>
      <FormInput
        ref={htmlElRef}
        id={getControlId(name, storyId, controlsId)}
        type="number"
        onChange={handleChange}
        size="flex"
        placeholder="Edit number..."
        value={inputValue}
        valid={parseError ? 'error' : undefined}
        autoFocus={forceVisible}
        aria-required={required || undefined}
        readOnly={readonly}
        {...{ name, min, max, step, onFocus }}
        onBlur={(event) => {
          finishTyping(event.currentTarget.value);
          onBlur?.(event);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            finishTyping(event.currentTarget.value);
          }
        }}
      />
    </Wrapper>
  );
};
