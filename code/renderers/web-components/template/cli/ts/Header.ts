import { LitElement, html } from 'lit';

import './Button';
import './header.css';

export type User = {
  name: string;
};

export interface HeaderProps {
  user?: User;
  onLogin?: () => void;
  onLogout?: () => void;
  onCreateAccount?: () => void;
}

/**
 * Page header with login controls
 *
 * @fires login - When the "Log in" button is clicked
 * @fires logout - When the "Log out" button is clicked
 * @fires create-account - When the "Sign up" button is clicked
 */
export class ExampleHeader extends LitElement {
  static properties = {
    user: { attribute: false },
  };

  declare user?: User;

  // Render into light DOM so the shared header.css applies
  createRenderRoot() {
    return this;
  }

  #emit(type: 'login' | 'logout' | 'create-account') {
    this.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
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
                ? html`<example-button
                    size="small"
                    label="Log out"
                    @click=${() => this.#emit('logout')}
                  ></example-button>`
                : html`<example-button
                      size="small"
                      label="Log in"
                      @click=${() => this.#emit('login')}
                    ></example-button>
                    <example-button
                      style="margin-left: 10px"
                      primary
                      size="small"
                      label="Sign up"
                      @click=${() => this.#emit('create-account')}
                    ></example-button>`
            }
          </div>
        </div>
      </header>
    `;
  }
}

if (!customElements.get('example-header')) {
  customElements.define('example-header', ExampleHeader);
}

declare global {
  interface HTMLElementTagNameMap {
    'example-header': ExampleHeader;
  }
}

/** Renders `<example-header>` from story args */
export const Header = ({ user, onLogin, onLogout, onCreateAccount }: HeaderProps) => html`
  <example-header
    .user=${user}
    @login=${onLogin}
    @logout=${onLogout}
    @create-account=${onCreateAccount}
  ></example-header>
`;
