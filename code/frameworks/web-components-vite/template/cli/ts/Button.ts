import { LitElement, html } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';

import './button.css';

export interface ButtonProps {
  /** Is this the principal call to action on the page? */
  primary?: boolean;
  /** What background color to use */
  backgroundColor?: string;
  /** How large should the button be? */
  size?: 'small' | 'medium' | 'large';
  /** Button contents */
  label: string;
  /** Optional click handler */
  onClick?: () => void;
}
/** Primary UI component for user interaction */
export class DemoButton extends LitElement {
  static properties = {
    primary: { type: Boolean },
    backgroundColor: { type: String },
    size: { type: String },
    label: { type: String },
    onClick: { type: Object },
  };

  declare primary?: ButtonProps['primary'];
  declare backgroundColor?: ButtonProps['backgroundColor'];
  declare size?: ButtonProps['size'];
  declare label: ButtonProps['label'];
  declare onClick?: ButtonProps['onClick'];

  constructor() {
    super();
    this.label = '';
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

declare global {
  interface HTMLElementTagNameMap {
    'demo-button': DemoButton;
  }
}
