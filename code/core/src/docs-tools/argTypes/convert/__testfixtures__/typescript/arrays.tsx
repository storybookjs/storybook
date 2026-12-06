import type { FC } from 'react';
import React from 'react';

interface ItemInterface {
  text: string;
  value: string;
}
interface Point {
  x: number;
  y: number;
}
interface Props {
  arrayOfPoints: Point[];
  arrayOfInlineObjects: { w: number; h: number }[];
  arrayOfPrimitive: string[];
  arrayOfComplexObject: ItemInterface[];
  nullableArray: string[] | null;
  optionalNullableArray?: string[] | null;
  stringOrArray: string | string[];
  nullableComplexArray: ItemInterface[] | null;
}
export const Component: FC<Props> = (props: Props) => <>JSON.stringify(props)</>;
