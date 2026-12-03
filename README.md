# Krunked Minishoot Adventures

A hand-painted twin-stick bullet-hell adventure built in strict TypeScript and WebGL2. Explore a seamless handcrafted diorama overworld, caves, temples, towers, dungeons, and a 10-stage combat arena while upgrading your starship, unlocking traversal skills and arcane powers, rescuing townsfolk, and mastering crisp 50 Hz bullet-weaving combat.

## Features

- **50 Hz Deterministic Simulation + Decoupled High-FPS Rendering**: Fixed 20 ms physics/combat ticks with smooth 30/60/120 FPS interpolation or optional Classic 50 Hz Snap mode.
- **WebGL2 Multi-Pass Gouache Diorama Renderer**: Crisp `#270804` ink outlines, 4-band terraced cliffs, soft angled shadows, 5-tint water reflections, 3-layer glowing projectiles, 2D radial lighting, and 26 biome post-processing profiles.
- **Responsive Multi-Device Controls**:
  - Keyboard + Mouse (WASD/Arrows move, mouse aim, left-click fire, right-click supershot, Space/Shift dash & boost, 1/2/3 powers).
  - Plug-and-play Gamepad support (Xbox, PlayStation, Switch, and browser controllers) with dynamic button glyphs, automatic axis-baseline calibration, stick/D-Pad menu navigation, and rumble.
  - Strictly touch-activated translucent mobile twin-stick HUD (completely hidden on desktop and auto-hidden on keyboard/mouse/gamepad input).
- **Procedural WebAudio Synthesizer & Adaptive Soundtrack**: Zero-dependency procedural SFX and dynamic biome music crossfading, with optional local decoded audio overrides when running locally.
- **Full Campaign & Post-Game Content**:
  - 8 interconnected world regions across 16 scenes (Overworld, Caves, Tower, 5 Dungeons, 3 Temples, Snow Peak, and Combat Arena).
  - 4 traversal/combat skills (Boost, Dash, Supershot, Hover), 3 arcane powers (Bomb, Slow, Ally), 17 equippable modules, and 11 spendable upgrade stats (136 total skill points).
  - 20 enemy families, 21 boss & hardcore boss encounters, 5 timed checkpoint races, 10-stage Arena with Hitless Medals, 20 rescuable NPCs, 22 shop items, and 34 achievements.
  - Three difficulty presets (Explorer, Original, Advanced) plus accessibility toggles and three persistent save slots.

## Quick Start

### Prerequisites

- Node.js 22+ and npm 10+

### Install & Run

```bash
npm install
npm run dev
```

Or launch on `http://127.0.0.1:4173`:

```bash
npm run play
```

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run play` | Serve locally on `127.0.0.1:4173` |
| `npm run build` | Production static bundle in `dist/` |
| `npm run typecheck` | Run strict TypeScript checking (`tsc --noEmit`) |
| `npm run test` | Execute unit and simulation tests via Vitest |
| `npm run verify:assets` | Verify zero bundled third-party assets and valid procedural/local asset paths |
| `npm run verify:sim` | Run headless deterministic simulation smoke checks |
| `npm run verify` | Run full verification suite (`typecheck`, `test`, `verify:assets`, `verify:sim`) |
| `npm run extract` | Optional local asset pack preparation (stored in gitignored `.minishoot-assets/`) |
| `npm run oracle` | Optional local mechanics verification dump |

## Project Layout

```text
src/
  contracts/   Shared simulation, rendering, input, audio, and save contracts
  sim/         Deterministic 50 Hz physics, combat, AI, progression, and saves
  world/       16-scene topology, regions, encounters, shops, races, and arena data
  render/      WebGL2 multi-pass gouache diorama renderer and UI HUD
  input/       Keyboard/mouse, calibrated gamepad, and touch-activated virtual controls
  audio/       Procedural WebAudio SFX and dynamic biome music engine
tests/         Vitest deterministic sim, combat, and progression test suite
scripts/verify Verification gates used locally and in CI
```

## Controls Reference

| Action | Keyboard / Mouse | Gamepad | Touch (auto-enabled on tap) |
| --- | --- | --- | --- |
| Move | `W A S D` / Arrow Keys | Left Stick | Left virtual joystick |
| Aim | Mouse Cursor | Right Stick | Right virtual joystick |
| Primary Fire | Left Click / `J` | Right Trigger / `RB` | Right joystick outer ring / Fire button |
| Supershot | Right Click / `K` | Left Trigger / `LB` | Super button |
| Dash / Boost | `Space` / `Shift` | `A` / `B` / `L1` | Dash / Boost hold button |
| Powers (Bomb / Slow / Ally) | `1` `2` `3` / `Q` `E` `R` | Face buttons / D-Pad | Compact radial power buttons |
| Map / Pause / Upgrades | `M` / `Esc` / `Tab` | `Select` / `Start` | Corner HUD buttons |

## License

Private / local build workspace. All runtime procedural graphics, audio synthesis, shaders, and TypeScript simulation code in this repository are original works for Krunked Minishoot Adventures.
