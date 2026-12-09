// The docs of shadcn-vue run in Nuxt, which gives `NuxtLink` to its examples. Here it is a link.
import { defineComponent, h } from 'vue';

export const NuxtLink = defineComponent({
  props: { to: { type: String, required: true } },
  setup:
    (props, { slots }) =>
    () =>
      h('a', { href: props.to }, slots.default?.()),
});
