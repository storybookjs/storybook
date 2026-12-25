// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';

import { draw } from './canvas.ts';
import { labelStacks } from './labels.ts';
import { drawSelectedElement } from './visualizer.ts';

vi.mock('./canvas.ts', { spy: true });
vi.mock('./labels.ts', { spy: true });

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

const measure = (style: string) => {
  const context = { fillRect: vi.fn() } as unknown as CanvasRenderingContext2D;
  vi.mocked(draw).mockImplementation((callback) => callback(context));
  vi.mocked(labelStacks).mockImplementation(() => {});

  const element = document.createElement('div');
  element.setAttribute('style', style);
  document.body.append(element);
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 50));

  drawSelectedElement(element);
  const labels = vi.mocked(labelStacks).mock.calls[0][2];
  return labels.map(({ type, position, text }) => `${type} ${position}: ${text}`);
};

it('labels fractional sizes and subtracts them from the content', () => {
  expect(measure('padding: 10.5px; border: 1.5px solid; margin: 2.25px')).toEqual([
    'content center: 76 x 26',
    'padding top: 10.50',
    'padding right: 10.50',
    'padding bottom: 10.50',
    'padding left: 10.50',
    'border top: 1.50',
    'border right: 1.50',
    'border bottom: 1.50',
    'border left: 1.50',
    'margin top: 2.25',
    'margin right: 2.25',
    'margin bottom: 2.25',
    'margin left: 2.25',
  ]);
});

it('labels whole sizes without decimals and leaves out zero sizes', () => {
  expect(measure('padding: 10px 0px; border: 0px solid; margin: 0px')).toEqual([
    'content center: 100 x 30',
    'padding top: 10',
    'padding bottom: 10',
  ]);
});
