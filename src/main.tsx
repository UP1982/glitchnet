import { createRoot } from 'react-dom/client';
import { game } from './core/Game';
import { ui } from './ui/store';
import { App } from './ui/App';
import './ui/style.css';

createRoot(document.getElementById('ui')!).render(<App />);

game.boot(document.getElementById('view') as HTMLCanvasElement).catch((e: unknown) => {
  console.error(e);
  const box = document.createElement('div');
  box.className = 'fatal';
  box.textContent = 'GLITCHNET could not start. It needs a browser with WebGL 2 turned on.';
  document.body.append(box);
});

/** Read-only handle used by the automated playtests and for bug reports. */
(window as unknown as { __glitch: unknown }).__glitch = { game, ui };
