# VEAF-Academy

Web app to practise flight procedures and radio calls for DCS World.
The design and its decisions are in `docs/CONCEPTION.md`: read it before adding a feature.
What is done, next and dropped is in `docs/FEUILLE-DE-ROUTE.md`: a pull request that starts, finishes or drops one of its items updates it. The maintainer sets the priorities.

## Commands

- `npm run dev`: local server.
- `npm run check`: lint, types, tests and build. CI runs the same four, plus the Docker image.
- `npx vitest run tests/session.test.ts`: one test file.
- `npm run to-validate`: Markdown list of what has no published source, then of what has one.
- `uv run tools/audio/make_audio.py`: makes the sounds again (needs uv, ffmpeg, Node.js, an NVIDIA GPU).

## Architecture

- `src/sim`: flight model. `step(state, orders, world)` moves the aircraft by 0.1 s.
- `src/exercise`: exercise engine. A state machine turns the pilot's choices into orders, and rewinds after a mistake. `history.ts` keeps the film of the exercise for the time bar.
- `src/exercise/route.ts`: the steps gone through. What the pilot announces decides the next one, so a step may come back: `stepIndex` is a place in the route, not in the file.
- `src/exercise/conditions.ts`: the weather of a flight, drawn with numbers given by the interface.
- `src/exercise/live.ts`: real-time mode. The aircraft flies alone; the pilot's messages have windows, described by `calls` in the exercise data.
- `src/audio/lines.ts`: which sentence goes with which sound file. `player.ts` plays them, `parts.ts` joins the labels of a composed sentence.
- `src/components`: Vue interface, SVG charts.
- `src/data`: aircraft, airfields, maps, exercises, French texts, sources. `schema.ts` describes them.
- `tools`: scripts that are not part of the app.

## Rules

- `src/sim` and `src/exercise` stay pure TypeScript: no Vue, no clock, no `Math.random`. Same input, same flight.
- The aircraft only follows orders. The circuit on the map is a picture: no aircraft follows it.
- A new aircraft, airfield or exercise is a new data file. If it needs code, the model is missing something general.
- Never invent a radio call or a value. Each one has a `ref`: a source, or `toValidate` with the reason.
- Instruction documents of the VEAF are not public: never commit them, nor their paths, nor a person's name.
- Changing a radio line changes the closed list: run `npm run audio:lines`, or a test fails. A new word must be listened to first.
- `tools/audio/gateway_bridge.py` and the `voice/` folder are the only GPL-3.0 code. Do not import them, Piper or VEAF-SRS-Gateway from anywhere else.
- Never ship the two clicks of SRS. Check the licence of a voice's corpus before using it.
- The real-time interface never hints when to call, nor which message is due. In a mock exam it explains nothing before the end.
- Texts for pilots are in French, in `src/data`. Code, comments and commits are in English (Conventional Commits).
