import { LitElement, html } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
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

  declare primary: boolean;
  declare backgroundColor?: string;
  declare size?: 'small' | 'medium' | 'large';
  declare label: string;

  constructor() {
    super();
    this.primary = false;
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

declare global {
  interface HTMLElementTagNameMap {
    'example-button': ExampleButton;
  }
}

/** Renders `<example-button>` from story args */
export const Button = ({ primary, backgroundColor, size, label, onClick }: ButtonProps) => html`
  <example-button
    ?primary=${primary}
    background-color=${ifDefined(backgroundColor)}
    size=${ifDefined(size)}
    label=${label}
    @click=${onClick}
  ></example-button>
`;
