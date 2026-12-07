import Button from './components/Button';
import Tag from './components/Tag';

type Mode = 'light' | 'dark';

function toggleMode() {
  const html = document.documentElement;
  const next: Mode = html.dataset.mode === 'dark' ? 'light' : 'dark';
  html.dataset.mode = next;
}

export default function App() {
  return (
    <main className="app" style={{ padding: 32 }}>
      <h1>Team notes</h1>
      <p>
        A tiny app for sharing short notes with your team. <Tag label="beta" tone="notice" />
      </p>
      <Button label="New note" onClick={() => alert('Not implemented yet')} />{' '}
      <Button label="Toggle dark mode" variant="secondary" onClick={toggleMode} />
    </main>
  );
}
