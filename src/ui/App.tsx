import { game } from '../core/Game';
import { useUI } from './store';
import { Hud, SurvivalHud, Shared } from './Hud';
import { BuildBar } from './Build';
import { Menu } from './Menu';
import { Overlays } from './Overlays';
import { Touch } from './Touch';
import { Logo } from './common';

export function App() {
  const screen = useUI((s) => s.screen), region = useUI((s) => s.region), build = useUI((s) => s.build.on), overlay = useUI((s) => s.overlay), touch = useUI((s) => s.touch), cut = useUI((s) => s.cutText);
  useUI((s) => s.settingsRev);
  if (screen === 'boot') return <div className="boot"><Logo /><p>Starting the laboratory</p></div>;
  return <>
    {screen === 'menu' && <Menu />}
    {screen === 'game' && !build && !overlay && (region ? <SurvivalHud /> : <Hud />)}
    {screen === 'game' && build && <BuildBar />}
    {screen === 'game' && touch && !overlay && <Touch />}
    <Shared />
    {screen === 'game' && <Overlays />}
    {cut && <div className={`cut ${cut.speaker.toLowerCase()}`} onClick={() => screen === 'cut' && game.nextShot()}>{cut.speaker === 'NEXUS' && <span>NEXUS</span>}<p key={cut.text}>{cut.text}</p>{screen === 'cut' && <small>Press Space or tap to continue</small>}</div>}
  </>;
}
