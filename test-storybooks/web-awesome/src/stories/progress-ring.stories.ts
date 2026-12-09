import preview from '../../.storybook/preview';

/**
 * Progress rings show how far along a determinate operation is using a circular indicator. Use them as a
 * compact alternative to progress bars when horizontal space is limited.
 */
const meta = preview.meta({
  title: 'Components/Progress Ring',
  component: 'wa-progress-ring',
});

export const Default = meta.story(() => `
<wa-progress-ring value="25"></wa-progress-ring>
`);

/** Use the `label` attribute to tell assistive devices how to announce the progress ring. */
export const Label = meta.story(() => `
<wa-progress-ring value="25" label="Sync progress"></wa-progress-ring>
`);

/** Use the `--size` custom property to set the diameter of the ring. */
export const Size = meta.story(() => `
<wa-progress-ring value="50" style="--size: 200px"></wa-progress-ring>
`);

/**
 * Use the `--track-width` and `--indicator-width` custom properties to set the width of the ring's track and indicator independently.
 */
export const TrackIndicatorWidth = meta.story(() => `
<wa-progress-ring
  value="50"
  style="--track-width: 6px; --indicator-width: 12px"
></wa-progress-ring>
`);

/** Use the `--track-color` and `--indicator-color` custom properties to recolor the ring. */
export const Colors = meta.story(() => `
<wa-progress-ring
  value="50"
  style="
    --track-color: var(--wa-color-success-fill-quiet);
    --indicator-color: var(--wa-color-success-fill-loud);
  "
></wa-progress-ring>
`);

/** Use the default slot to show a value inside the ring. */
export const ShowingValues = meta.story(() => `
<div class="progress-ring-overview">
  <wa-progress-ring value="50" class="progress-ring-values"
    >50%</wa-progress-ring
  >

  <wa-divider></wa-divider>

  <div class="wa-cluster">
    <wa-button appearance="filled" circle
      ><wa-icon name="minus" label="Decrease"></wa-icon
    ></wa-button>
    <wa-button appearance="filled" circle
      ><wa-icon name="plus" label="Increase"></wa-icon
    ></wa-button>
  </div>
</div>

<script type="module">
  const progressRing = document.querySelector('.progress-ring-values');
  const subtractButton = document.querySelector(
    '.progress-ring-overview wa-button:has(wa-icon[name="minus"])',
  );
  const addButton = document.querySelector(
    '.progress-ring-overview wa-button:has(wa-icon[name="plus"])',
  );

  addButton.addEventListener('click', () => {
    const value = Math.min(100, progressRing.value + 10);
    progressRing.value = value;
    progressRing.textContent = \`\${value}%\`;
  });

  subtractButton.addEventListener('click', () => {
    const value = Math.max(0, progressRing.value - 10);
    progressRing.value = value;
    progressRing.textContent = \`\${value}%\`;
  });
</script>
`);
