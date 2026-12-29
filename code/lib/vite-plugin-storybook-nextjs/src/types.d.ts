declare module 'sb-original/image-context' {
  import type { StaticImport } from 'next/dist/shared/lib/get-img-props';
  import type { Context } from 'react';
  import type { ImageProps } from 'next/image';
  import type { ImageProps as LegacyImageProps } from 'next/legacy/image';

  export const ImageContext: Context<
    Partial<
      Omit<ImageProps, 'src'> & {
        src: string | StaticImport;
      }
    > &
      Omit<LegacyImageProps, 'src'>
  >;
}

declare module 'sb-original/default-loader' {
  import type { ImageLoaderProps } from 'next/image';

  export const defaultLoader: (props: ImageLoaderProps) => string;
}

// TODO: Should be removed once storybook/test is available
declare module 'storybook/test' {
  import type { Mock } from 'vitest';
  export type { Mock };
  // biome-ignore lint/suspicious/noExplicitAny: will be removed
  export function fn<A = any, B = any>(...args: any[]): Mock;
  // biome-ignore lint/suspicious/noExplicitAny: will be removed
  export function fn<A = any, B = any>(implementation: (...args: A[]) => B): Mock;
}
