import { describe, expect, it } from 'vitest';

import { mapArgTypes } from './map-arg-types.ts';

describe('mapArgTypes', () => {
  it('maps an attribute with a type object', () => {
    const argTypes = mapArgTypes({
      attributes: [{ name: 'label', description: 'Label.', type: { text: 'string' } }],
    });

    expect(argTypes).toMatchInlineSnapshot(`
      {
        "label": {
          "description": "Label.",
          "name": "label",
          "required": false,
          "table": {
            "category": "attributes",
            "defaultValue": {
              "summary": undefined,
            },
            "type": {
              "summary": "string",
            },
          },
          "type": {
            "name": "string",
          },
        },
      }
    `);
  });

  it('maps a plain string type', () => {
    const argTypes = mapArgTypes({
      attributes: [{ name: 'label', type: 'string' }],
    });

    expect(argTypes).toMatchInlineSnapshot(`
      {
        "label": {
          "description": undefined,
          "name": "label",
          "required": false,
          "table": {
            "category": "attributes",
            "defaultValue": {
              "summary": undefined,
            },
            "type": {
              "summary": "string",
            },
          },
          "type": {
            "name": "string",
          },
        },
      }
    `);
  });

  it('leaves the type undefined when the manifest has no type text', () => {
    const argTypes = mapArgTypes({
      attributes: [{ name: 'x', type: {} }],
    });

    expect(argTypes).toMatchInlineSnapshot(`
      {
        "x": {
          "description": undefined,
          "name": "x",
          "required": false,
          "table": {
            "category": "attributes",
            "defaultValue": {
              "summary": undefined,
            },
            "type": {
              "summary": undefined,
            },
          },
          "type": {
            "name": undefined,
          },
        },
      }
    `);
  });

  it('skips a method member', () => {
    const argTypes = mapArgTypes({
      members: [{ name: 'focus', kind: 'method' }],
    });

    expect(argTypes).toMatchInlineSnapshot(`
      {}
    `);
  });

  it('maps CSS custom properties without a recognized syntax to strings', () => {
    const argTypes = mapArgTypes({
      cssProperties: [
        { name: '--animation-duration', default: '1s' },
        { name: '--circle-size', type: { text: '<length>' }, default: '1em' },
      ],
    });

    expect(argTypes['--animation-duration']).toMatchObject({ type: { name: 'string' } });
    expect(argTypes['--circle-size']).toMatchObject({ type: { name: 'string' } });
  });

  it('prefers a CSS custom property syntax over its type text', () => {
    const argTypes = mapArgTypes({
      cssProperties: [{ name: '--accent', syntax: '<color>', type: { text: '<number>' } }],
    });

    expect(argTypes['--accent']).toMatchObject({
      type: { name: 'string' },
      control: { type: 'color' },
      table: { type: { summary: '<color>' } },
    });
  });

  it('reads a bare string type on CSS custom properties', () => {
    const argTypes = mapArgTypes({
      cssProperties: [{ name: '--scale', type: '<number>' }],
    });

    expect(argTypes['--scale']).toMatchObject({ type: { name: 'number' } });
  });

  it('ignores a non-string syntax and falls back to the type text', () => {
    const manifest = JSON.parse(`{
      "cssProperties": [
        { "name": "--accent", "syntax": 42, "type": { "text": "<number>" } },
        { "name": "--size", "syntax": { "text": "<color>" } }
      ]
    }`);

    const argTypes = mapArgTypes(manifest);

    expect(argTypes['--accent']).toMatchObject({ type: { name: 'number' } });
    expect(argTypes['--size']).toMatchObject({ type: { name: 'string' } });
  });

  it('reads `syntax` only for CSS custom properties', () => {
    const argTypes = mapArgTypes({
      attributes: [{ name: 'label', syntax: '<color>', type: { text: 'string' } }],
    });

    expect(argTypes.label).toMatchObject({
      type: { name: 'string' },
      table: { category: 'attributes', type: { summary: 'string' } },
    });
  });

  it('ignores a non-string type text', () => {
    const manifest = JSON.parse(`{
      "attributes": [{ "name": "label", "type": { "text": 42 } }]
    }`);

    const argTypes = mapArgTypes(manifest);

    expect(argTypes.label).toMatchObject({
      type: { name: undefined },
      table: { type: { summary: undefined } },
    });
  });
});
