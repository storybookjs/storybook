import type { ButtonProps } from './props';

export const Button = (props: ButtonProps & { size?: Size; chart?: Chart.Options }) => props.label;
