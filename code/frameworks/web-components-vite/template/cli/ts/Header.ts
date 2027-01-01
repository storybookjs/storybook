import { LitElement, html } from 'lit';

// Registers the <demo-button> element DemoHeader renders.
import './Button';
import './header.css';

type User = {
  name: string;
};

export interface HeaderProps {
  user?: User;
  onLogin?: () => void;
  onLogout?: () => void;
  onCreateAccount?: () => void;
}
/** Header shown on every page of the example app */
export class DemoHeader extends LitElement {
  static properties = {
    user: { type: Object },
    onLogin: { type: Object },
    onLogout: { type: Object },
    onCreateAccount: { type: Object },
  };

  declare user?: HeaderProps['user'];
  declare onLogin?: HeaderProps['onLogin'];
  declare onLogout?: HeaderProps['onLogout'];
  declare onCreateAccount?: HeaderProps['onCreateAccount'];

  // Render into light DOM: the template ships global stylesheets, which shadow
  // DOM would isolate this element from.
  createRenderRoot() {
    return this;
  }

  render() {
    return html`
      <header>
        <div class="storybook-header">
          <div>
            <svg width="32" height="32" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
              <g fill="none" fillRule="evenodd">
                <path
                  d="M10 0h12a10 10 0 0110 10v12a10 10 0 01-10 10H10A10 10 0 010 22V10A10 10 0 0110 0z"
                  fill="#FFF"
                />
                <path
                  d="M5.3 10.6l10.4 6v11.1l-10.4-6v-11zm11.4-6.2l9.7 5.5-9.7 5.6V4.4z"
                  fill="#555AB9"
                />
                <path
                  d="M27.2 10.6v11.2l-10.5 6V16.5l10.5-6zM15.7 4.4v11L6 10l9.7-5.5z"
                  fill="#91BAF8"
                />
              </g>
            </svg>
            <h1>Acme</h1>
          </div>
          <div>
            ${
              this.user
                ? html`<demo-button
                    size="small"
                    .onClick=${this.onLogout}
                    label="Log out"
                  ></demo-button>`
                : html`
                    <demo-button size="small" .onClick=${this.onLogin} label="Log in"></demo-button>
                    <demo-button
                      primary
                      size="small"
                      .onClick=${this.onCreateAccount}
                      label="Sign up"
                    ></demo-button>
                  `
            }
          </div>
        </div>
      </header>
    `;
  }
}

customElements.define('demo-header', DemoHeader);

declare global {
  interface HTMLElementTagNameMap {
    'demo-header': DemoHeader;
  }
}
