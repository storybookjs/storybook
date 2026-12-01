import { defineComponent } from 'vue';

const SHARED_EVENTS = ['change'];

export const First = defineComponent({
  emits: SHARED_EVENTS,
  methods: {
    fire(): void {
      /** First changed. */
      this.$emit('change');
    },
  },
});

export const Second = defineComponent({
  emits: SHARED_EVENTS,
  setup(_props, { emit }) {
    const socket = { emit: (_event: string) => {} };
    /** Opens the websocket. */
    socket.emit('change');
    return { fire: () => emit('change') };
  },
});
