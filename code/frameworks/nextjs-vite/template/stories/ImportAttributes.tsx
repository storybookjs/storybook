import data from './ImportAttributes.json' with { type: 'json' };

export function ImportAttributes() {
  return <div>{data.message}</div>;
}
