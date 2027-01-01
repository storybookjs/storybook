import Button from './components/Button';
import Tag from './components/Tag';

// The dark theme is the `dark` class on <html>; the light theme is its absence (see src/theme.css).
function toggleDarkMode() {
  document.documentElement.classList.toggle('dark');
}

export default function App() {
  return (
    <main className="app" style={{ padding: 32 }}>
      <h1>Team notes</h1>
      <div className="card">
        <p>
          A tiny app for sharing short notes with your team. <Tag label="beta" tone="notice" />
        </p>
        <Button label="New note" onClick={() => alert('Not implemented yet')} />{' '}
        <Button label="Toggle dark mode" variant="secondary" onClick={toggleDarkMode} />
      </div>
    </main>
  );
}
