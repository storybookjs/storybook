export type ButtonProps = {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
};

// Colors come from the theme tokens in src/theme.css, so the button follows the current mode.
export default function Button({
  label,
  onClick,
  disabled = false,
  variant = 'primary',
}: ButtonProps) {
  const background = variant === 'primary' ? 'var(--color-accent)' : 'var(--color-bg-card)';
  const color = variant === 'primary' ? 'var(--color-accent-contrast)' : 'var(--color-text)';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={{
        backgroundColor: background,
        border: 'none',
        borderRadius: 6,
        color,
        cursor: disabled ? 'not-allowed' : 'pointer',
        fontSize: 14,
        fontWeight: 600,
        opacity: disabled ? 0.6 : 1,
        padding: '8px 16px',
      }}
    >
      {label}
    </button>
  );
}
