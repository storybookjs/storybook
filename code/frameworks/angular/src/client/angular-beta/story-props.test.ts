import { expect, it, vi } from 'vitest';

import { isolateStoryProps } from './story-props.ts';

it('keeps shared inputs aliased and picks up changes to an existing story arg', () => {
  const details = { size: 10 };
  const initialArgs = { config: { details }, details };
  const initial = isolateStoryProps(initialArgs, initialArgs);
  expect(initial.props?.config.details).toBe(initial.props?.details);
  expect(initial.props?.details).not.toBe(details);

  const editedArgs = { ...initialArgs, config: { details, enabled: true } };
  const edited = isolateStoryProps(editedArgs, editedArgs, initial.copies);
  expect(edited.props?.config.details).toBe(edited.props?.details);
  expect(edited.props?.details).toBe(initial.props?.details);

  details.size = 20;
  const updated = isolateStoryProps(editedArgs, editedArgs, edited.copies);
  expect(updated.props?.config.details).toBe(updated.props?.details);
  expect(updated.props?.details.size).toBe(20);
  expect(edited.props?.details.size).toBe(10);
});

it('copies renamed plain args and preserves mapped values and non-data properties', () => {
  const callback = vi.fn();
  const date = new Date(0);
  const config = Object.freeze({ callback, date });
  const mapped = { value: 'Resolved' };
  const { props } = isolateStoryProps({ options: config, mapped }, { config, mapped: 'selected' });

  expect(props?.options).not.toBe(config);
  expect(Object.isFrozen(props?.options)).toBe(true);
  expect(props?.options.callback).toBe(callback);
  expect(props?.options.date).toBe(date);
  expect(props?.mapped).toBe(mapped);
});

it('keeps a selected item identical to the item in the rendered list', () => {
  const selected = { label: 'Selected' };
  const args = { items: [selected] };
  const { props, copies } = isolateStoryProps({ items: args.items, selected }, args);

  expect(props).toEqual({ items: [selected], selected });
  expect(props?.selected).toBe(props?.items[0]);
  expect(props?.selected).not.toBe(selected);

  const selectionOnly = isolateStoryProps({ selected }, args, copies);
  expect(selectionOnly.props?.selected).toBe(props?.selected);
});

it('isolates a renamed arg when another raw arg has the destination name', () => {
  const args = { config: { size: 10 }, alternateConfig: { size: 20 } };
  const { props } = isolateStoryProps({ config: args.alternateConfig }, args);
  const config = props?.config;

  expect(config).toEqual({ size: 20 });
  config.size = 30;

  expect(args).toEqual({ config: { size: 10 }, alternateConfig: { size: 20 } });
});
