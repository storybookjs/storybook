// Augments a module that the Button imports, from a file the Button does not import.
export const theme = 'dark';

declare module './props' {
  interface ButtonProps {
    variant?: 'primary' | 'secondary';
  }
}
