import { LitElement, html } from 'lit';

import type { User } from './Header';
import './Header';
import './page.css';

export interface PageProps {
  user?: User;
  onLogin?: () => void;
  onLogout?: () => void;
  onCreateAccount?: () => void;
}

/**
 * Example page composed from `<example-header>`
 *
 * The header's `login`, `logout` and `create-account` events bubble out of `<example-page>`.
 */
export class ExamplePage extends LitElement {
  static properties = {
    user: { attribute: false },
  };

  declare user?: User;

  // Render into light DOM so the shared page.css applies
  createRenderRoot() {
    return this;
  }

  render() {
    return html`
      <article>
        <example-header .user=${this.user}></example-header>

        <section class="storybook-page">
          <h2>Pages in Storybook</h2>
          <p>
            We recommend building UIs with a
            <a href="https://componentdriven.org" target="_blank" rel="noopener noreferrer">
              <strong>component-driven</strong> </a
            >process starting with atomic components and ending with pages.
          </p>
          <p>
            Render pages with mock data. This makes it easy to build and review page states without
            needing to navigate to them in your app. Here are some handy patterns for managing page
            data in Storybook:
          </p>
          <ul>
            <li>
              Use a higher-level connected component. Storybook helps you compose such data from the
              "args" of child component stories
            </li>
            <li>
              Assemble data in the page component from your services. You can mock these services
              out using Storybook.
            </li>
          </ul>
          <p>
            Get a guided tutorial on component-driven development at
            <a href="https://storybook.js.org/tutorials/" target="_blank" rel="noopener noreferrer">
              Storybook tutorials
            </a>
            . Read more in the
            <a href="https://storybook.js.org/docs" target="_blank" rel="noopener noreferrer">
              docs
            </a>
            .
          </p>
          <div class="tip-wrapper">
            <span class="tip">Tip</span> Adjust the width of the canvas with the
            <svg width="10" height="10" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg">
              <g fill="none" fillRule="evenodd">
                <path
                  d="M1.5 5.2h4.8c.3 0 .5.2.5.4v5.1c-.1.2-.3.3-.4.3H1.4a.5.5 0 01-.5-.4V5.7c0-.3.2-.5.5-.5zm0-2.1h6.9c.3 0 .5.2.5.4v7a.5.5 0 01-1 0V4H1.5a.5.5 0 010-1zm0-2.1h9c.3 0 .5.2.5.4v9.1a.5.5 0 01-1 0V2H1.5a.5.5 0 010-1zm4.3 5.2H2V10h3.8V6.2z"
                  id="a"
                  fill="#999"
                />
              </g>
            </svg>
            Viewports addon in the toolbar
          </div>
        </section>
      </article>
    `;
  }
}

if (!customElements.get('example-page')) {
  customElements.define('example-page', ExamplePage);
}

declare global {
  interface HTMLElementTagNameMap {
    'example-page': ExamplePage;
  }
}

/** Renders `<example-page>` from story args */
export const Page = ({ user, onLogin, onLogout, onCreateAccount }: PageProps) => html`
  <example-page
    .user=${user}
    @login=${onLogin}
    @logout=${onLogout}
    @create-account=${onCreateAccount}
  ></example-page>
`;
