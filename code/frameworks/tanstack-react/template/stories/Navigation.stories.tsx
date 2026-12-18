import React from 'react';

import type { Meta, StoryObj } from '@storybook/tanstack-react';

import {
  type AnyRouter,
  Link,
  Navigate,
  createLink,
  createRootRoute,
  createRoute,
  redirect,
  useLocation,
  useNavigate,
  useParams,
} from '@tanstack/react-router';
import { expect, fn, userEvent, within } from 'storybook/test';

const OBJECT_REF = React.createRef<HTMLAnchorElement>();
const CALLBACK_REF = fn<(instance: HTMLAnchorElement | null) => void>();
const ON_CLICK = fn();
const PREVENT_DEFAULT = fn((event: React.MouseEvent<HTMLAnchorElement>) => event.preventDefault());
const ROOT = createRootRoute();
const POSTS = createRoute({
  path: '/posts',
  getParentRoute: () => ROOT,
  validateSearch: (search: Record<string, unknown>) => ({
    page: typeof search.page === 'number' ? search.page : undefined,
    tag: typeof search.tag === 'string' ? search.tag : undefined,
  }),
  beforeLoad: ({ search }) => {
    if (search.page === 9) {
      throw redirect<AnyRouter, string, '/login'>({ to: '/login' });
    }
  },
});
const ABOUT = createRoute({ path: '/about', getParentRoute: () => ROOT });
const USER = createRoute({ path: '/users/$userId', getParentRoute: () => ROOT });
const FILES = createRoute({ path: '/files/$', getParentRoute: () => ROOT });
const LOGIN = createRoute({
  path: '/login',
  getParentRoute: () => ROOT,
  component: () => <p>Login route</p>,
});
const GUARDED = createRoute({
  path: '/guarded',
  getParentRoute: () => ROOT,
  beforeLoad: () => {
    throw redirect<AnyRouter, string, '/login'>({ to: '/login' });
  },
});
ROOT.addChildren([POSTS, ABOUT, USER, FILES, LOGIN, GUARDED]);

const CustomLink = createLink(
  React.forwardRef<HTMLAnchorElement, React.ComponentProps<'a'>>(function CustomAnchor(
    { children, ...props },
    ref
  ): React.JSX.Element {
    return (
      <a {...props} ref={ref}>
        {children}
      </a>
    );
  })
);

const meta = {
  component: StoryContent,
  parameters: { tanstack: { router: { route: ROOT, path: '/posts' } } },
  beforeEach: () => {
    CALLBACK_REF.mockClear();
    ON_CLICK.mockClear();
    PREVENT_DEFAULT.mockClear();
  },
} satisfies Meta<typeof StoryContent>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ObjectRefReceivesAnchor: Story = {
  render: () => (
    <StoryContent>
      <Link<AnyRouter, string, string> to="/about" ref={OBJECT_REF}>
        About
      </Link>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'About' });
    await expect(link.tagName).toBe('A');
    await expect(link).toHaveAttribute('href', '/about');
    await expect(OBJECT_REF.current).toBe(link);
  },
};

export const CallbackRefReceivesAnchor: Story = {
  render: () => (
    <StoryContent>
      <Link<AnyRouter, string, string> to="/about" ref={CALLBACK_REF}>
        About
      </Link>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'About' });
    await expect(link.tagName).toBe('A');
    await expect(link).toHaveAttribute('href', '/about');
    await expect(CALLBACK_REF).toHaveBeenCalledTimes(1);
    await expect(CALLBACK_REF).toHaveBeenCalledWith(link);
  },
};

export const CallerClickRunsOnce: Story = {
  render: () => (
    <StoryContent>
      <Link<AnyRouter, string, string> to="/about" onClick={ON_CLICK}>
        About
      </Link>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'About' }));
    await expect(ON_CLICK).toHaveBeenCalledTimes(1);
    await expect(canvas.getByTestId('location')).toHaveTextContent(/^\/posts$/);
    await expect(canvas.getByText('Story content')).toBeInTheDocument();
  },
};

export const PreventDefaultKeepsSearch: Story = {
  render: () => (
    <StoryContent>
      <Link<AnyRouter, string, string> to="/posts" search={{ page: 2 }} onClick={PREVENT_DEFAULT}>
        Page 2
      </Link>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Page 2' }));
    await expect(PREVENT_DEFAULT).toHaveBeenCalledTimes(1);
    await expect(canvas.getByTestId('location')).toHaveTextContent(/^\/posts$/);
    await expect(canvas.getByText('Story content')).toBeInTheDocument();
  },
};

export const DisabledLinkRunsCallerAndKeepsLocation: Story = {
  render: () => (
    <StoryContent>
      <Link<AnyRouter, string, string>
        to="/posts"
        search={{ page: 2 }}
        disabled
        onClick={ON_CLICK}
        data-testid="disabled-link"
      >
        Page 2
      </Link>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('disabled-link'));
    await expect(ON_CLICK).toHaveBeenCalledTimes(1);
    await expect(canvas.getByTestId('location')).toHaveTextContent(/^\/posts$/);
    await expect(canvas.getByText('Story content')).toBeInTheDocument();
  },
};

export const LinkUpdatesSearch: Story = {
  render: () => (
    <StoryContent>
      <Link<AnyRouter, string, string> to="/posts" search={{ page: 2 }}>
        Page 2
      </Link>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Page 2' }));
    await expect(canvas.getByTestId('location')).toHaveTextContent(/^\/posts\?page=2$/);
    await expect(canvas.getByText('Story content')).toBeInTheDocument();
  },
};

export const LinkUpdatesHash: Story = {
  render: () => (
    <StoryContent>
      <Link<AnyRouter, string, string> to="/posts" hash="details">
        Details
      </Link>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Details' }));
    await expect(canvas.getByTestId('location')).toHaveTextContent(/^\/posts#details$/);
    await expect(canvas.getByText('Story content')).toBeInTheDocument();
  },
};

export const ReloadDocumentKeepsStoryAndDocument: Story = {
  render: () => (
    <StoryContent>
      <Link<AnyRouter, string, string> to="/about" reloadDocument>
        Reload about
      </Link>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    const documentHref = window.location.href;
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Reload about' }));
    await expect(canvas.getByText('Story content')).toBeInTheDocument();
    await expect(canvas.getByTestId('location')).toHaveTextContent(/^\/posts$/);
    await expect(window.location.href).toBe(documentHref);
  },
};

export const CreatedLinkKeepsStoryOnOtherRoute: Story = {
  render: () => (
    <StoryContent>
      <CustomLink<AnyRouter, string, string> to="/about">About</CustomLink>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'About' }));
    await expect(canvas.getByText('Story content')).toBeInTheDocument();
    await expect(canvas.getByTestId('location')).toHaveTextContent(/^\/posts$/);
  },
};

export const NavigateUpdatesParams: Story = {
  parameters: { tanstack: { router: { path: '/users/$userId', params: { userId: '1' } } } },
  render: () => <UserNavigation />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('user-id')).toHaveTextContent(/^1$/);
    await userEvent.click(canvas.getByRole('button', { name: 'User 2' }));
    await expect(canvas.getByTestId('user-id')).toHaveTextContent(/^2$/);
    await expect(canvas.getByTestId('location')).toHaveTextContent(/^\/users\/2$/);
  },
};

export const BlockedNavigateSettles: Story = {
  render: () => <NavigateButton to="/about" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Navigate' }));
    await expect(await canvas.findByText('settled')).toBeInTheDocument();
    await expect(canvas.getByText('Story content')).toBeInTheDocument();
    await expect(canvas.getByTestId('location')).toHaveTextContent(/^\/posts$/);
  },
};

export const NotFoundChildNavigateSettles: Story = {
  render: () => <NavigateButton to="/posts/missing" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Navigate' }));
    await expect(await canvas.findByText('settled')).toBeInTheDocument();
    await expect(canvas.getByText('Story content')).toBeInTheDocument();
    await expect(canvas.getByTestId('location')).toHaveTextContent(/^\/posts$/);
  },
};

export const NavigateUpdatesSearch: Story = {
  render: () => <NavigateButton to="/posts" search={{ page: 2 }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Navigate' }));
    await expect(await canvas.findByText('settled')).toBeInTheDocument();
    await expect(canvas.getByTestId('location')).toHaveTextContent(/^\/posts\?page=2$/);
  },
};

export const NavigateComponentKeepsStory: Story = {
  render: () => (
    <StoryContent>
      <Navigate<AnyRouter, string, string> to="/about" />
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Story content')).toBeInTheDocument();
    await expect(canvas.getByTestId('location')).toHaveTextContent(/^\/posts$/);
  },
};

export const BeforeLoadRedirectRendersLogin: Story = {
  render: () => <NavigateButton to="/posts" search={{ page: 9 }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Navigate' }));
    await expect(await canvas.findByText('Login route')).toBeInTheDocument();
    await expect(canvas.queryByText('Story content')).not.toBeInTheDocument();
  },
};

export const InitialBeforeLoadRedirectRendersLogin: Story = {
  parameters: { tanstack: { router: { path: '/guarded' } } },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText('Login route')).toBeInTheDocument();
  },
};

export const PathParamsRenderInHref: Story = {
  render: () => (
    <StoryContent>
      <Link<AnyRouter, string, string> to="/users/$userId" params={{ userId: '42' }}>
        Ada
      </Link>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', { name: 'Ada' });
    await expect(link).toHaveAttribute('href', '/users/42');
    await expect(link).not.toHaveAttribute('params');
    await userEvent.click(link);
    await expect(canvas.getByTestId('location')).toHaveTextContent(/^\/posts$/);
    await expect(canvas.getByText('Story content')).toBeInTheDocument();
  },
};

export const StaticHref: Story = {
  render: () => (
    <StoryContent>
      <Link<AnyRouter, string, string> to="/about">About</Link>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('link', { name: 'About' })).toHaveAttribute(
      'href',
      '/about'
    );
  },
};

export const RenderPropReceivesLinkState: Story = {
  render: () => (
    <StoryContent>
      <Link<AnyRouter, string, string> to="/posts">
        {({ isActive }) => <span>{isActive ? 'active' : 'inactive'}</span>}
      </Link>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('link', { name: 'active' })).toHaveAttribute(
      'href',
      '/posts'
    );
  },
};

export const SearchSerializesInHref: Story = {
  render: () => (
    <StoryContent>
      <Link<AnyRouter, string, string> to="/posts" search={{ tag: 'news', page: 2 }}>
        News
      </Link>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'News' });
    const url = new URL(link.getAttribute('href') ?? '', window.location.href);
    await expect(url.pathname).toBe('/posts');
    await expect([...url.searchParams.entries()].sort()).toEqual([
      ['page', '2'],
      ['tag', 'news'],
    ]);
    await expect(link).not.toHaveAttribute('search');
  },
};

export const SplatParamsRenderInHref: Story = {
  render: () => (
    <StoryContent>
      <Link<AnyRouter, string, string> to="/files/$" params={{ _splat: 'reports/q2.pdf' }}>
        Files
      </Link>
    </StoryContent>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('link', { name: 'Files' })).toHaveAttribute(
      'href',
      '/files/reports/q2.pdf'
    );
  },
};

function StoryContent({ children }: { children?: React.ReactNode }): React.JSX.Element {
  const location = useLocation();
  return (
    <>
      <p>Story content</p>
      <output data-testid="location">{location.href}</output>
      {children}
    </>
  );
}

function NavigateButton({
  to,
  search,
}: {
  to: string;
  search?: { page: number };
}): React.JSX.Element {
  const navigate = useNavigate();
  const [settled, setSettled] = React.useState(false);
  return (
    <StoryContent>
      <button
        onClick={async () => {
          await navigate<AnyRouter, string>({ to, search });
          setSettled(true);
        }}
      >
        Navigate
      </button>
      <p>{settled ? 'settled' : 'waiting'}</p>
    </StoryContent>
  );
}

function UserNavigation(): React.JSX.Element {
  const navigate = useNavigate();
  const params = useParams<AnyRouter, string, false>({ strict: false });
  return (
    <StoryContent>
      <output data-testid="user-id">{params.userId}</output>
      <button
        onClick={() =>
          navigate<AnyRouter, string>({ to: '/users/$userId', params: { userId: '2' } })
        }
      >
        User 2
      </button>
    </StoryContent>
  );
}
