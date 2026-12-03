export type TagProps = {
  label: string;
  tone?: 'neutral' | 'positive' | 'notice';
};

// Colors come from src/theme.css; the neutral tone changes with the theme, the others do not.
export default function Tag({ label, tone = 'neutral' }: TagProps) {
  return <span className={`tag tag-${tone}`}>{label}</span>;
}
