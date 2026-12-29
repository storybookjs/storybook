import { keyframes } from 'storybook/theming/emotion';

export const rotate360 = keyframes`
	from {
		transform: rotate(0deg);
	}
	to {
		transform: rotate(360deg);
	}
`;

export const pulse = keyframes({
  '50%': { opacity: 0.5 },
});
