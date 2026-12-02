import { LitElement, html } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';

import './button.css';

/**
 * Primary UI component for user interaction
 *
 * Clicks on the inner `<button>` bubble up, so listen for `click` on `<example-button>`.
 */
export class ExampleButton extends LitElement {
  static properties = {
    primary: { type: Boolean },
    backgroundColor: { type: String, attribute: 'background-color' },
    size: { type: String },
    label: { type: String },
  };

  constructor() {
    super();
    this.primary = false;
    this.size = 'medium';
    this.label = '';
  }

  // Render into light DOM so the shared button.css applies
  createRenderRoot() {
    return this;
  }

  render() {
    const mode = this.primary ? 'storybook-button--primary' : 'storybook-button--secondary';

    return html`
      <button
        type="button"
        class=${['storybook-button', `storybook-button--${this.size || 'medium'}`, mode].join(' ')}
        style=${styleMap({ backgroundColor: this.backgroundColor })}
      >
        ${this.label}
      </button>
    `;
  }
}

if (!customElements.get('example-button')) {
  customElements.define('example-button', ExampleButton);
}

/** Renders `<example-button>` from story args */
export const Button = ({ primary, backgroundColor, size, label, onClick }) => html`
  <example-button
    ?primary=${primary}
    .backgroundColor=${backgroundColor}
    .size=${size || 'medium'}
    .label=${label}
    @click=${onClick}
  ></example-button>
`;
