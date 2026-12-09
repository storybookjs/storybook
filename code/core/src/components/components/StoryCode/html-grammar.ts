import { parser as css } from '@lezer/css';
import { configureNesting, parser as html } from '@lezer/html';
import { parser as javascript } from '@lezer/javascript';

// HTML as components write it, with `<Button />` closing itself, that reads what is in a
// `<script>` as TypeScript, which a `<script lang="ts">` holds, and what is in a `<style>` as CSS.
export const parser = html.configure({
  dialect: 'selfClosing',
  wrap: configureNesting([
    { tag: 'script', parser: javascript.configure({ dialect: 'ts' }) },
    { tag: 'style', parser: css },
  ]),
});
