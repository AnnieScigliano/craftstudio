# FilmCraft, projected with A2UI

A prototype that shows FilmCraft's own interface contract (the command registry and the
`sequence.inspect` state) projected as [A2UI 1.0](https://a2ui.org/specification/v1.0-a2ui/)
surfaces, and those surfaces rendered in a Three.js room with
[Proyección](https://github.com/AlterMundi/proyeccion). Nothing in FilmCraft is changed: the bridge
drives a released `filmcraft-cli mcp` over stdio. It is the evidence for our proposal to storytold
in [`../upstream/drafts/a2ui-rfc.md`](../upstream/drafts/a2ui-rfc.md).

![The room from the front](screenshots/01-room-front.png)

## Run it

Needs Node 20.19 or newer, npm and a FilmCraft CLI (tested with the 0.21.1 Linux release).

```sh
npm ci                     # or npm install
npm start                  # builds web/dist, starts the bridge on http://127.0.0.1:8790/
```

Open <http://127.0.0.1:8790/>. Drag empty space to orbit, scroll to zoom; every button is an A2UI
control that runs a FilmCraft command.

| Variable | Default | |
|---|---|---|
| `FILMCRAFT_CLI` | the pinned 0.21.1 release in `~/.local/opt/craft` | path to `filmcraft-cli` |
| `FILMCRAFT_PROJECT` | (the built-in demo project) | an absolute `.fcproj` to open instead |
| `PORT`, `HOST` | `8790`, `127.0.0.1` | where the bridge listens (keep it on loopback: there is no authentication) |
| `HUMAN_ACTOR` | `human` | the name the journal gives to actions from the page |

On a shared machine, cap it: `systemd-run --user --scope -p MemoryMax=2G -- npm start`. The engine
session used about 40 MB here.

Other commands:

```sh
npm run jsonl                          # the opening A2UI snapshot as JSON Lines, on stdout
node bridge/emit-jsonl.mjs --demo-actions > trace.jsonl   # plus six actions and their updates
npm test                               # projection unit tests (no FilmCraft needed)
npm run screenshots                    # with the bridge running: headless Chromium -> screenshots/
```

`samples/timeline-snapshot.jsonl` and `samples/timeline-demo.jsonl` are saved outputs of the two
JSONL commands against the demo project.

## Native mode: FilmCraft projects itself

`bridge/native.mjs` drives a FilmCraft built from our upstream branch
[`AnnieScigliano/filmcraft:a2ui-projection`](https://github.com/AnnieScigliano/filmcraft/tree/a2ui-projection),
whose MCP server serves the timeline and the palette itself (`a2ui://filmcraft/timeline`,
`a2ui://filmcraft/commands`) and runs their actions through its `a2ui_action` tool, which checks the
project revision. The relay only forwards: `projection.mjs` is not used, except for the Program
monitor surface, which FilmCraft does not serve yet.

```sh
# in the filmcraft checkout
cargo build -p filmcraft-cli --no-default-features --features filmcraft-automation/a2ui
# here
FILMCRAFT_CLI=/path/to/target/debug/filmcraft-cli npm run start:native
OUT=/abs/dir npm run demo:native     # screenshots, native-demo.mp4 (system ffmpeg) and a JSON summary
```

Same page, same endpoints. A daimon's `POST /api/command` is relayed as an `a2ui_action` from
`sourceComponentId: daimon_<name>`, so FilmCraft applies the same revision check (in FilmCraft
itself, agents use `command_run`; the relay is a prototype convenience).

## What it does

```text
 filmcraft-cli mcp --demo  <-- stdio MCP -->  bridge/server.mjs  <-- WS: A2UI envelopes ---  web page
   command_list                                 projection.mjs      POST: A2UI actions -->  (Proyección
   sequence_inspect                             (pure functions)    POST /api/command  <--   + Three.js)
   command_run, render_frame                                        (a daimon, same check)
```

- **Three surfaces.** `filmcraft.timeline` (header, transport, edit tools, a ruler with the
  playhead, one lane per track with clips weighted by their frame counts, a playhead slider, a status
  line and the change journal), `filmcraft.program` (the Program frame from `render_frame` at the
  playhead) and `filmcraft.commands` (a palette generated from `command_list` alone: the
  parameterless commands of Edit, Sequence, Markers and Clip, in tabs).
- **Labels, shortcuts and enablement come from the registry.** Each button's text is the command's
  `label` and `shortcut`. A command's enablement becomes an A2UI `ValidationResult` bound with
  `@checks`, so a disabled command is a disabled button, with the engine's reason when it gives one
  (EffectCraft's `why`, FilmCraft's `enabled_reason` from storytold/filmcraft#5612).
- **Actions map onto `command_run`.** `runCommand {command}` runs that id; `selectClip {clip}` is
  `timeline.select`; `toggleTrackLock {track, locked}` is `timeline.setTrack`; `setPlayhead
  {frame}` is `playhead.set`. Ripple Delete is sent with explicit `clips`, so it acts on what the
  person saw selected.
- **One revision, two actors.** Every action carries the `revision` its surface showed. The bridge
  refuses a stale one with HTTP 409 and pushes the latest state. A daimon writes through
  `POST /api/command {id, params, expectedRevision, actor}` with the same check; the journal and the
  status line say who did what (`r6 · Ripple Delete · daimon:Oliva`).
- **A 3D strip** under the panels draws the same tracks and clips as blocks (selected clips glow,
  locked tracks are translucent, the playhead is a red bar), from the same envelopes the panels
  receive.
- **Accessible by construction.** Every control has an accessible name and description from the
  registry (`V1 Neon_Loop.mov at 00:00:23:08`, `Add Edit (Cmd+K)`), the status line is a polite live
  region, and the screenshot script finds and presses buttons by role and name, as assistive
  technology would.

## Screenshots

| | |
|---|---|
| ![front](screenshots/01-room-front.png) | `01-room-front.png`: the room as it opens (demo project) |
| ![orbit](screenshots/02-room-orbit.png) | `02-room-orbit.png`: the same surfaces after an orbit |
| ![person](screenshots/03-person-razor-select.png) | `03-person-razor-select.png`: a person pressed Add Edit at 00:00:23:08, locked A2 and selected the new V1 clip |
| ![daimon](screenshots/04-daimon-ripple-delete-strip.png) | `04-daimon-ripple-delete-strip.png`: a daimon ripple-deleted it through `/api/command` (its first try, with a stale revision, got 409); the strip shows V1 and A1 shortened, A2 locked and unchanged |
| ![after](screenshots/05-after-ripple-front.png) | `05-after-ripple-front.png`: the journal records both actors |

Rendered by headless Chromium with SwiftShader (`npm run screenshots`).

## What it found out about A2UI and FilmCraft

- A2UI 1.0 component ids must be UAX #31 identifiers: `program.title` is refused, `program_title`
  is fine. FilmCraft's automation ids (`timeline.clip.<id>`, `tools.Razor`) need a mapping, which
  `toIdentifiers` does here.
- `weight` gives proportional clip widths with the Basic Catalog, but the Basic Catalog has no
  timeline, waveform or keyframe component. A real projection would add a small FilmCraft catalog
  (a `TimelineLane`, a `Monitor`) next to the Basic Catalog and keep the Basic one as the fallback.
- The headless engine has no playback command (`playback.*` are UI commands in `ui-egui`), so
  "Preview" here is the bridge stepping `playhead.set` and rendering frames six times a second.
- FilmCraft 0.21.1's `command_list` has no disabled reason; EffectCraft 0.26.0's has `why`; the open
  FilmCraft PR #5612 adds `enabled_reason`. The projection reads either.
- The demo project's music bed (A2) is sync-locked and spans the sequence, so Ripple Delete of any
  V1 clip is refused until A2 is locked. The bridge shows the engine's message in the status line;
  that refusal is a good example of why the engine, not the panel, must own validation.

## What remains

- **Inside FilmCraft.** The bridge owns the only engine session, so an agent must use the bridge to
  share it. The proposal is to emit the same envelopes from FilmCraft's own MCP server (A2UI's MCP
  binding: `a2ui://` layout resources and an `a2ui_action` tool), so the open window, headless
  sessions and agents share one session and one revision.
- **Revision from the engine.** The revision here is the bridge's own counter; the engine's
  project revision (`perf.stats` shows one in the window) would be the right source.
- **More surfaces.** Effect Controls (parameters with their typed ranges), the Project panel and the
  mixer map onto the same pattern; EffectCraft's ScriptUI panels already have automation ids.
- **XR.** The panels are CSS3D in a WebGL scene; the same surfaces in a headset need Proyección's
  spatial HUD catalog or a WebXR layer, which this prototype does not try.
- **Hardening.** No authentication (loopback only), one engine session per bridge, an in-memory
  journal.

## Files

| Path | What |
|---|---|
| `bridge/mcp-client.mjs` | minimal MCP stdio client for `filmcraft-cli mcp`, one ordered writer |
| `bridge/projection.mjs` | pure functions: registry + sequence -> A2UI envelopes; A2UI action -> `command_run` |
| `bridge/server.mjs` | HTTP + WebSocket bridge, revision check, actor journal, preview playback, frame cache |
| `bridge/emit-jsonl.mjs` | the projection as JSON Lines on stdout, with an optional scripted action trace |
| `web/` | the Three.js page (Proyección `createHttpLiveBinding`, OrbitControls, the 3D strip) |
| `tools/screenshots.mjs` | headless Chromium run that produces `screenshots/` |
| `test/projection.test.mjs` | unit tests of the projection |

License: MIT OR Apache-2.0, as FilmCraft. Proyección (MIT) and Three.js (MIT) are npm dependencies.
