import { type VariantProps, cva } from './cva.ts';

export const buttonVariants = cva('button', {
  variants: {
    variant: { default: 'button--default', outline: 'button--outline' },
    size: { sm: 'button--sm', lg: 'button--lg' },
    inset: { true: 'button--inset', false: '' },
  },
  defaultVariants: { variant: 'default', size: 'sm' },
});

export type ButtonVariants = VariantProps<typeof buttonVariants>;
