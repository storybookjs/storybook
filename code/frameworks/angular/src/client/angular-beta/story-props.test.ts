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
  class Model {
    size = 10;
  }

  const callback = vi.fn();
  const date = new Date(0);
  const model = new Model();
  const config = Object.freeze({ callback, date, model });
  const mapped = { value: 'Resolved' };
  const { props } = isolateStoryProps(
    { options: config, mapped, model },
    { config, mapped: 'selected', model }
  );

  expect(props?.options).not.toBe(config);
  expect(Object.isFrozen(props?.options)).toBe(true);
  expect(props?.options.callback).toBe(callback);
  expect(props?.options.date).toBe(date);
  expect(props?.options.model).toBe(model);
  expect(props?.model).toBe(model);
  expect(props?.mapped).toBe(mapped);
});

it('preserves cycles and refreshes their rendered references when the source changes', () => {
  type Node = { label: string; links: Node[] };
  const node: Node = { label: 'Original', links: [] };
  node.links.push(node);
  const args = { node, links: node.links };

  const initial = isolateStoryProps(args, args);
  expect(initial.props?.node).not.toBe(node);
  expect(initial.props?.node.links).toBe(initial.props?.links);
  expect(initial.props?.links[0]).toBe(initial.props?.node);

  const unchanged = isolateStoryProps(args, args, initial.copies);
  expect(unchanged.props?.node).toBe(initial.props?.node);
  expect(unchanged.props?.links).toBe(initial.props?.links);

  node.label = 'Updated';
  const updated = isolateStoryProps(args, args, unchanged.copies);
  expect(updated.props?.node.label).toBe('Updated');
  expect(updated.props?.node.links).toBe(updated.props?.links);
  expect(updated.props?.links[0]).toBe(updated.props?.node);
  expect(initial.props?.node.label).toBe('Original');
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
