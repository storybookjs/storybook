import type { FC } from 'react';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useId } from 'react-aria/useId';

import { Link } from 'storybook/internal/components';
import type { InputType, ObjectControlFields } from 'storybook/internal/csf';

import { isPlainObject } from 'es-toolkit/predicate';
import { styled } from 'storybook/theming/emotion';

import {
  BooleanControl,
  ColorControl,
  DateControl,
  FilesControl,
  NumberControl,
  ObjectControl,
  OptionsControl,
  RangeControl,
  TextControl,
} from '../../controls';
import { getControlId } from '../../controls/helpers.ts';
import type { ArgType, Args } from './types';

export interface ArgControlProps {
  row: ArgType;
  arg: any;
  updateArgs: (args: Args) => void;
  isRequired: boolean;
  storyId?: string;
  controlsId?: string;
}

const Controls: Record<string, FC<any>> = {
  array: ObjectControl,
  object: ObjectControl,
  boolean: BooleanControl,
  color: ColorControl,
  date: DateControl,
  number: NumberControl,
  check: OptionsControl,
  'inline-check': OptionsControl,
  radio: OptionsControl,
  'inline-radio': OptionsControl,
  select: OptionsControl,
  'multi-select': OptionsControl,
  range: RangeControl,
  text: TextControl,
  file: FilesControl,
};

const NoControl = () => <>-</>;

const Fields = styled.div({
  flex: 1,
  minWidth: 0,
  containerType: 'inline-size',
  display: 'grid',
  gap: 10,
});

const Field = styled.div(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: '4px 12px',
  alignItems: 'baseline',
  '& > :first-child': {
    fontSize: theme.typography.size.s1,
    fontWeight: theme.typography.weight.bold,
    overflowWrap: 'anywhere',
  },
  '@container (min-width: 340px)': {
    gridTemplateColumns: 'minmax(0, 28%) minmax(0, 1fr)',
  },
}));

// Raw JSON can replace a value with a type that its configured control cannot render.
function acceptsValue(type: string, value: unknown) {
  // Every control can show an empty value.
  if (value == null) {
    return true;
  }
  switch (type) {
    case 'color':
      return typeof value === 'string';
    case 'range':
      return typeof value === 'number';
    case 'check':
    case 'inline-check':
    case 'multi-select':
    case 'file':
      return Array.isArray(value);
    default:
      return true;
  }
}

function fieldControl(value: unknown, config: InputType['control'], hasOptions: boolean) {
  const control = typeof config === 'string' ? { type: config } : config;
  if (control === false || control?.disable) {
    return null;
  }
  if (control?.type && acceptsValue(control.type, value)) {
    return control;
  }
  if (hasOptions) {
    return { ...control, type: 'select' };
  }
  // An empty value does not reveal its type, and ArgControl shows "-" for a control without one.
  if (value == null && !control?.fields) {
    return { ...control };
  }
  switch (typeof value) {
    case 'string':
      return { ...control, type: 'text' };
    case 'number':
    case 'boolean':
      return { ...control, type: typeof value };
    default:
      return { ...control, type: 'object', fields: control?.fields ?? isPlainObject(value) };
  }
}

function ObjectFields({
  fields,
  value,
  name,
  onChange,
  storyId,
  readonly,
}: {
  fields: ObjectControlFields;
  value: Args;
  name: string;
  onChange: (value: Args) => void;
  storyId?: string;
  readonly?: boolean;
}) {
  const controlsId = useId();
  // A debounced color change can arrive after a sibling has already updated the object.
  const latest = useRef(value);
  useLayoutEffect(() => {
    latest.current = value;
  }, [value]);
  // It can also arrive after a reset or the raw editor has replaced these fields. Applying it
  // then would bring back the object it was made on.
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function updateField(key: string, next: unknown) {
    if (!mounted.current) {
      return;
    }
    latest.current = { ...latest.current, [key]: next };
    onChange(latest.current);
  }

  const keys = Object.keys(fields === true ? value : fields);
  return (
    <Fields role="group" aria-label={name}>
      {keys.map((key) => {
        const field = fields === true ? undefined : fields[key];
        const current = Object.hasOwn(value, key) ? value[key] : undefined;
        const control = fieldControl(current, field?.control, !!field?.options);
        if (!control) {
          return null;
        }
        const fieldName = `${name}.${key}`;
        const label = field?.name ?? key;
        return (
          <Field key={key}>
            {control.type === 'text' || control.type === 'number' ? (
              <label htmlFor={getControlId(fieldName, storyId, controlsId)}>{label}</label>
            ) : (
              <span>{label}</span>
            )}
            <div>
              <ArgControl
                key={control.type}
                row={{
                  key: fieldName,
                  // FilesControl reads control.readOnly, while the other inputs use table.readonly.
                  control: readonly ? { ...control, readOnly: true } : control,
                  options: field?.options,
                  table: { readonly },
                }}
                arg={current}
                updateArgs={(update) => updateField(key, update[fieldName])}
                isRequired={false}
                storyId={storyId}
                controlsId={controlsId}
              />
            </div>
          </Field>
        );
      })}
    </Fields>
  );
}

export const ArgControl: FC<ArgControlProps> = ({
  row,
  arg,
  updateArgs,
  isRequired,
  storyId,
  controlsId,
}) => {
  const { key, control } = row;

  const [isFocused, setFocused] = useState(false);
  // box because arg can be a fn (e.g. actions) and useState calls fn's
  const [boxedValue, setBoxedValue] = useState({ value: arg });

  useEffect(() => {
    if (!isFocused) {
      setBoxedValue({ value: arg });
    }
  }, [isFocused, arg]);

  const onChange = useCallback(
    (argVal: any) => {
      setBoxedValue({ value: argVal });
      updateArgs({ [key]: argVal });
      return argVal;
    },
    [updateArgs, key]
  );

  const onBlur = useCallback(() => setFocused(false), []);
  const onFocus = useCallback(() => setFocused(true), []);

  if (!control || control.disable) {
    const canBeSetup = control?.disable !== true && row?.type?.name !== 'function';
    if (!canBeSetup) {
      return <NoControl />;
    }
    // Both nodes are always rendered; the parent row toggles their visibility with CSS on
    // :hover and :focus-within, so the link stays reachable for keyboard users.
    return (
      <>
        <span className="sbdocs sbdocs-argcontrol-setup">
          <Link
            href="https://storybook.js.org/docs/essentials/controls?ref=ui"
            target="_blank"
            withArrow
          >
            Setup controls
          </Link>
        </span>
        <span className="sbdocs sbdocs-argcontrol-placeholder">
          <NoControl />
        </span>
      </>
    );
  }
  // row.name is a display name and not a suitable DOM input id or name - i might contain whitespace etc.
  // row.key is a hash key and therefore a much safer choice
  const props = {
    name: key,
    storyId,
    controlsId,
    argType: row,
    value: boxedValue.value,
    required: isRequired,
    onChange,
    onBlur,
    onFocus,
  };
  if (control.type === 'object' && control.fields && isPlainObject(props.value)) {
    return (
      <ObjectControl
        {...props}
        fieldEditor={
          <ObjectFields {...props} fields={control.fields} readonly={row.table?.readonly} />
        }
      />
    );
  }
  const Control = Controls[control.type] || NoControl;
  return <Control {...props} {...control} controlType={control.type} />;
};
