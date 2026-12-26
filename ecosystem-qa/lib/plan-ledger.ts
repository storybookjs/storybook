import { type Place, placesOf, VERIFIED } from './plan-check.ts';
import { decisionCell, layoutPlan, tableHead, tableRow } from './plan-layout.ts';
import type { Plan } from './plan-schema.ts';
import type { QaStatus, Window } from './window.ts';

const STATUS_LABEL: Record<QaStatus, string> = {
  needed: 'qa:needed',
  undeclared: 'no QA label',
  skip: 'qa:skip',
  verified: 'qa:success',
};

const placeText = (place: Place): string => {
  switch (place.kind) {
    case 'entry':
      return `tested by \`${place.slug}\``;
    case 'group':
      return place.group.slug === null
        ? 'in no group yet'
        : `group \`${place.group.slug}\`: ${decisionCell(place.group.decision) || 'no decision yet'}`;
    case 'manual':
      return place.row.check === null ? 'no decision yet' : `manual QA: ${place.row.check}`;
    case 'none':
      return `no QA: ${place.row.reason}`;
  }
};

// Where each PR of the window ended up, for a reader who looks one PR up.
export const renderLedger = (plan: Plan, window: Window): string => {
  const { at } = layoutPlan(plan);
  const places = placesOf(plan, at);
  const rows = window.prs.map((pr) => {
    const own = places.get(pr.number) ?? [];
    const where = own.length
      ? own.map(placeText).join('; ')
      : pr.status === 'verified'
        ? VERIFIED
        : 'nowhere';
    return tableRow([String(pr.number), STATUS_LABEL[pr.status], pr.area ?? '', pr.title, where]);
  });
  return [
    `# Where each PR of the window of the QA plan for Storybook ${plan.line} is`,
    '',
    ...tableHead(['PR', 'Status', 'Area', 'Title', 'Where']),
    ...rows,
    '',
  ].join('\n');
};
