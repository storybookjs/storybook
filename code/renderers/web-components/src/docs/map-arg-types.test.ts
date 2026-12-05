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

  it('maps a CSS custom property without type text to a string', () => {
    const argTypes = mapArgTypes({
      cssProperties: [
        {
          name: '--animation-duration',
          description: 'Duration of the circle animation',
          default: '1s',
        },
      ],
    });

    expect(argTypes).toMatchInlineSnapshot(`
      {
        "--animation-duration": {
          "description": "Duration of the circle animation",
          "name": "--animation-duration",
          "required": false,
          "table": {
            "category": "css custom properties",
            "defaultValue": {
              "summary": "1s",
            },
            "type": {
              "summary": undefined,
            },
          },
          "type": {
            "name": "string",
          },
        },
      }
    `);
  });

  it('maps a CSS custom property typed with a CSS syntax to a string', () => {
    const argTypes = mapArgTypes({
      cssProperties: [
        {
          name: '--circle-size',
          description: 'The size of the circle',
          type: { text: 'length' },
          default: '1em',
        },
      ],
    });

    expect(argTypes['--circle-size']).toEqual({
      name: '--circle-size',
      required: false,
      description: 'The size of the circle',
      type: { name: 'string' },
      table: {
        category: 'css custom properties',
        type: { summary: 'length' },
        defaultValue: { summary: '1em' },
      },
    });
  });

  it('maps `<number>` and `<integer>` syntax to numbers and `<color>` syntax to a color control', () => {
    const argTypes = mapArgTypes({
      cssProperties: [
        { name: '--columns', type: { text: '<integer>' } },
        { name: '--scale', syntax: '<number>' },
        { name: '--accent', syntax: '<color>' },
      ],
    });

    expect(argTypes['--columns']).toMatchObject({ type: { name: 'number' } });
    expect(argTypes['--scale']).toMatchObject({
      type: { name: 'number' },
      table: { type: { summary: '<number>' } },
    });
    expect(argTypes['--accent']).toMatchObject({
      type: { name: 'string' },
      control: { type: 'color' },
    });
  });

  it('ignores a non-string syntax and falls back to the type text', () => {
    const manifest = JSON.parse(`{
      "cssProperties": [
        { "name": "--accent", "syntax": 42, "type": { "text": "<number>" } },
        { "name": "--size", "syntax": { "text": "<color>" } },
        { "name": "--width", "type": { "text": 42 } }
      ]
    }`);

    const argTypes = mapArgTypes(manifest);

    expect(argTypes['--accent']).toMatchObject({ type: { name: 'number' } });
    expect(argTypes['--size']).toMatchObject({ type: { name: 'string' } });
    expect(argTypes['--width']).toMatchObject({ type: { name: 'string' } });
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
});
