// How much of a component an extraction service extracts. `full` is everything it can; `basic` is
// a part that is cheaper to extract, which a service that has one defines.
export type ExtractionDetail = 'basic' | 'full';

// Whether a payload extracted at `stored` detail answers a request for `asked` detail.
export const covers = (stored: ExtractionDetail, asked: ExtractionDetail): boolean =>
  stored === 'full' || asked === 'basic';
