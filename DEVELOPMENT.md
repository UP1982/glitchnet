# Development notes

Last updated 2026-12-22.

## State

Single-player is complete from the first room to all five endings. Co-op covers running the company together, and nothing past the takeover.

### Done

- Company: 38 machine types with levels, power, heat, wear, cables, contracts, research, ten training categories, facility expansion, undo.
- NEXUS: seven stages, moods, memory of what the player did, conversations, corruption with thresholds.
- The takeover sequence and the crossing.
- Five regions, each with its own layout, music, hazards, checkpoints, secret, optional goal and main puzzle.
- Eight tools, five enemies, seven puzzle types with hints.
- Five endings with different consequences, New Game Plus, achievements, Reality Tiers.
- Story, Sandbox, Endless, Survival and Challenge modes.
- Saves with backups, checksums, migration, export and import.
- Keyboard, mouse, touch and controller input. Accessibility options.
- Co-op rooms: codes, roles, chat, reconnecting, and a server that owns the simulation.

### Not done

- Co-op survival, shared puzzles, revival and asymmetric information.
- A database for co-op. Rooms are held in memory. PostgreSQL was in the brief and is not included.
- A WebGPU renderer. The game uses WebGL2.
- Web Workers. The simulation is cheap enough on the main thread that none was needed.

### Not verified

- Safari, Firefox and Edge. Testing was done in Chrome and a Chromium view on one Mac.
- A real phone or tablet. Touch was tested with simulated touches at phone size.
- A physical controller. The code path exists and has not been tried with hardware.
- Sound by ear. It runs without errors, but nobody has judged the mix.
- Frame rate targets. The counter showed about 120 on the development Mac at the medium preset, in a hidden window, which is an indication and not a measurement. Low-end hardware has not been tried.
- A complete playthrough at normal pace by a person. See Balance.

## How it was tested

- `npm test`: 38 tests over the economy, power, heat, training, endings, puzzle solvability over many seeds, region reachability, saves, proposals, co-op rooms and command validation.
- `npm run e2e`: walking and placing in the lab, then every region and every ending. Puzzles are finished with the hint button, and the player is moved to each object rather than walked there. Reachability on foot is covered by the level tests.
- By hand in the browser: the full takeover on foot, enemies detecting and hitting the player, death and return to checkpoint, every management tab, save and load, phone layout, and two clients in one room.

## Balance

A simple bot in `sim.test.ts` reaches the takeover in about 58 minutes of game time. A person will differ. The costs and rates to adjust are in `src/config`.

## Known issues

- The JavaScript bundle is about 5.7 MB (2.1 MB compressed), mostly physics and 3D libraries. It has not been split.
- `window.__glitch` exposes the game object, also in production. The tests use it. It means single-player progress can be edited from the console. The co-op server does not trust it.
- The co-op server listens on this computer only by default and has no accounts or encryption. Put it behind an https proxy before exposing it to the internet.

## Decisions

- **The simulation is plain data.** `CampaignState` is JSON, and every change goes through `Simulation.run(command)` or `tick`. Saving, testing and the co-op server all use the same code.
- **One main material.** Most surfaces share a single shader with per-vertex properties, so a whole room draws in few calls.
- **A fixed pool of lights.** Lights move to the nearest useful spots. The count never changes, which avoids shader rebuilds.
- **Everything is generated.** No asset files, so nothing can fail to load and there is nothing to license.
- **Regions are text maps.** `layouts.ts` holds characters on a grid. Tests search the same grid to prove that every goal can be reached.
- **Effects stay inside the game.** Corruption never touches the clipboard, browser settings or files. The menu only quotes what is in the save.

## Where things are

| Folder | Contents |
| --- | --- |
| `src/core` | Game loop, simulation, input, physics, types |
| `src/config` | Machines, research, economy, dialogue, archives |
| `src/tycoon`, `src/intelligence` | Company rules, NEXUS |
| `src/survival`, `src/puzzles`, `src/story` | Regions, enemies, tools, puzzles, takeover, endings |
| `src/world`, `src/rendering`, `src/audio` | The lab, shaders, sound |
| `src/ui` | Menus and HUD in React |
| `src/multiplayer`, `server` | Co-op client, protocol and server |

## Next

1. Play the story at normal speed and adjust the pace.
2. Try Safari on a Mac and on a phone.
3. Split the bundle so the menu appears sooner.
4. Extend co-op past the takeover, starting with shared puzzles.
