import preview from '../../.storybook/preview';

/**
 * Progress bars show how far along an ongoing operation is as a horizontal fill. Use them for file uploads,
 * multi-step flows, or any task with measurable progress.
 */
const meta = preview.meta({
  title: 'Components/Progress Bar',
  component: 'wa-progress-bar',
});

export const Default = meta.story(() => `
<wa-progress-bar value="40"></wa-progress-bar>
`);

/** Use the `label` attribute to tell assistive devices how to announce the progress bar. */
export const Label = meta.story(() => `
<wa-progress-bar value="50" label="Upload progress"></wa-progress-bar>
`);

/**
 * Add the `indeterminate` attribute when an operation is pending but its progress can't be measured. In this state, `value` is ignored and the label, if present, isn't shown.
 */
export const Indeterminate = meta.story(() => `
<wa-progress-bar indeterminate></wa-progress-bar>
`);

/**
 * Set the `--track-height` custom property to change the bar's thickness, and `--track-color` / `--indicator-color` to recolor it.
 */
export const Customizing = meta.story(() => `
<wa-progress-bar
  value="60"
  style="
    --track-height: 1.5rem;
    --track-color: var(--wa-color-neutral-fill-quiet);
    --indicator-color: var(--wa-color-success-fill-loud);
  "
></wa-progress-bar>
`);

/** Use the default slot to show a value inside the bar. */
export const ShowingValues = meta.story(() => `
<div class="wa-stack">
  <wa-progress-bar value="50" id="progress-bar-demo">50%</wa-progress-bar>

  <wa-divider></wa-divider>

  <div class="wa-cluster">
    <wa-button pill appearance="filled">
      <wa-icon name="minus" label="Decrease"></wa-icon>
    </wa-button>
    <wa-button pill appearance="filled">
      <wa-icon name="plus" label="Increase"></wa-icon>
    </wa-button>
  </div>
</div>

<script type="module">
  const progressBar = document.querySelector('#progress-bar-demo');
  const subtractButton = document.querySelector(
    'wa-button:has(wa-icon[name="minus"])',
  );
  const addButton = document.querySelector(
    'wa-button:has(wa-icon[name="plus"])',
  );

  addButton.addEventListener('click', () => {
    const value = Math.min(100, progressBar.value + 10);
    progressBar.value = value;
    progressBar.textContent = \`\${value}%\`;
  });

  subtractButton.addEventListener('click', () => {
    const value = Math.max(0, progressBar.value - 10);
    progressBar.value = value;
    progressBar.textContent = \`\${value}%\`;
  });
</script>
`);
