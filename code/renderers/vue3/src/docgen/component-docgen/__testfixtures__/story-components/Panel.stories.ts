// Fixture read from disk by the docgen tests. Excluded from the package tsconfig program, since it
// imports `.vue` SFCs that plain `tsc` cannot resolve.
import { Transition, h } from 'vue';

import Button from '../Button.vue';
import { Badge as Pill } from '../barrel/src/index';
import { plainValue as PLAIN_VALUE, plainValue as PlainValue, plainValue } from '../plain-value';
import Card from '../subcomponents/Card.vue';
import cardHeader from '../subcomponents/CardHeader.vue';
import * as summary from '../summary/components';
import { Tag } from '../summary/components';
import Styles from './panel.css';
import type { Size } from './sizes';

export default {
  title: 'Example/Panel',
  component: Card,
  subcomponents: { Header: cardHeader, Tag: summary.Tag },
};

export const Default = {
  render: () => ({
    components: { Button, Card, cardHeader, Pill, Tag, Transition },
    setup: () => ({ PLAIN_VALUE, PlainValue, plainValue, Styles, size: 'small' satisfies Size, h }),
    template: '<Card content="Hello"><Button label="Read" :size="size" /></Card>',
  }),
};
