import { LitElement, html } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';

import './button.css';

/** Primary UI component for user interaction */
export class DemoButton extends LitElement {
  static properties = {
    primary: { type: Boolean },
    backgroundColor: { type: String },
    size: { type: String },
    label: { type: String },
    onClick: { type: Object },
  };

  constructor() {
    super();
    this.primary = false;
    this.backgroundColor = null;
    this.size = 'medium';
    this.label = '';
    this.onClick = undefined;
  }

  // Render into light DOM: the template ships global stylesheets, which shadow
  // DOM would isolate this element from.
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
        @click=${this.onClick}
      >
        ${this.label}
      </button>
    `;
  }
}

customElements.define('demo-button', DemoButton);
