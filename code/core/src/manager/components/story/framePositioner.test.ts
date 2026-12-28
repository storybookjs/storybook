import { describe, expect, it } from 'vitest';

import { computeClip, computePlacement, computeScale } from './framePositioner.ts';

describe('computePlacement', () => {
  it('places the frame over its slot, relative to the root', () => {
    expect(
      computePlacement(
        { left: 140, top: 260, width: 300, height: 200 },
        { left: 100, top: 60 },
        { left: 0, top: 0 }
      )
    ).toEqual({ x: 40, y: 200, width: 300, height: 200 });
  });

  it('adds what the root has scrolled', () => {
    expect(
      computePlacement(
        { left: 140, top: -40, width: 300, height: 200 },
        { left: 100, top: 60 },
        { left: 15, top: 500 }
      )
    ).toEqual({ x: 55, y: 400, width: 300, height: 200 });
  });

  it('keeps fractions of a pixel', () => {
    expect(
      computePlacement(
        { left: 10.5, top: 20.25, width: 99.5, height: 50.75 },
        { left: 0.25, top: 0 },
        { left: 0, top: 0 }
      )
    ).toEqual({ x: 10.25, y: 20.25, width: 99.5, height: 50.75 });
  });

  it('reports a slot without size as it is', () => {
    expect(
      computePlacement(
        { left: 50, top: 70, width: 0, height: 0 },
        { left: 50, top: 50 },
        { left: 0, top: 0 }
      )
    ).toEqual({ x: 0, y: 20, width: 0, height: 0 });
  });

  it('works in the pixels of a root that is scaled down', () => {
    expect(
      computePlacement(
        { left: 132, top: 220, width: 240, height: 96 },
        { left: 100, top: 60 },
        { left: 0, top: 50 },
        { x: 0.8, y: 0.8 }
      )
    ).toEqual({ x: 40, y: 250, width: 300, height: 120 });
  });
});

describe('computeScale', () => {
  it('is the size on screen over the layout size', () => {
    expect(computeScale(240, 300)).toBe(0.8);
    expect(computeScale(450, 300)).toBe(1.5);
  });

  it('takes a difference of less than a pixel as rounding', () => {
    expect(computeScale(300.4, 300)).toBe(1);
    expect(computeScale(299.6, 300)).toBe(1);
  });

  it('is one for an element without layout size', () => {
    expect(computeScale(0, 0)).toBe(1);
  });
});

describe('computeClip', () => {
  const slot = { left: 100, top: 100, width: 300, height: 200 };

  it('cuts nothing off a slot that no box cuts off', () => {
    expect(computeClip(slot, [])).toBeUndefined();
    expect(computeClip(slot, [{ left: 0, top: 0, width: 1000, height: 1000 }])).toBeUndefined();
    expect(computeClip(slot, [slot])).toBeUndefined();
  });

  it('cuts off what sticks out of a box, on each side', () => {
    expect(computeClip(slot, [{ left: 120, top: 130, width: 200, height: 100 }])).toEqual({
      top: 30,
      right: 80,
      bottom: 70,
      left: 20,
    });
  });

  it('cuts off the most that any of the boxes cuts off', () => {
    expect(
      computeClip(slot, [
        { left: 0, top: 0, width: 1000, height: 160 },
        { left: 150, top: 0, width: 1000, height: 1000 },
      ])
    ).toEqual({ top: 0, right: 0, bottom: 140, left: 50 });
  });

  it('measures in pixels of the frame when the surface is scaled', () => {
    expect(
      computeClip(slot, [{ left: 100, top: 100, width: 300, height: 100 }], { x: 0.5, y: 0.5 })
    ).toEqual({ top: 0, right: 0, bottom: 200, left: 0 });
  });
});
