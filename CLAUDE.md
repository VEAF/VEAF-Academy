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
- `src/library`: the exercises published by the instructors, read from the accounts service (`server/accounts/library.py`).
- `src/exam`: the official exams. The service draws the flight and keeps the results (`server/accounts/exams.py`); the mark is the count of the report (`markOf` in `src/report.ts`).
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

## Wiki des projets (project wiki)

Wiki rules, version 2026-12-29.
The maintainer follows all their projects in a wiki: private repository `davidp57/wiki-projets`, usually cloned in `D:\dev\wiki-projets`.
The full rules are in its `CLAUDE.md`, section « Règles de gestion imposées aux sessions de projet ». The wiki is in French.
**This repository is public: copy nothing from the wiki here, neither in a file, a commit, a pull request nor an issue.**

- **Find the pages**: `grep -rl "VEAF/VEAF-Academy" wiki/projets` in the wiki, then keep each page with this repository in its `depots:` header. There may be several.
  If there is none, say so at the start of the session and offer to create one from `wiki/projets/_modele/index.md`, with `depots:` filled in. Create it only once the maintainer agrees.
- **At the start**: `git pull` the wiki. If its rules are newer than the version above, say so and offer the update. Read the pages of the project; read a doc or a page of `wiki/sujets/` only if its `resume:` is about today's work. Remind the maintainer of what is late, blocked or linked to the request in « À faire ».
- **At the end**, only if a decision was made, something reusable was learnt (trap, procedure, DCS rule) or « À faire » changed: update the page, a doc or a rule of `sujets/`, add a line to `log.md`, `git pull --rebase`, push to `main`. Otherwise, write nothing.
- **Kept here**: the design and its decisions in `docs/CONCEPTION.md`; what is done, next and dropped in `docs/FEUILLE-DE-ROUTE.md`; what has no source in `npm run to-validate`; deployment in `docs/DEPLOIEMENT.md`; bugs and ideas to keep in the GitHub issues.
- **Kept in the wiki**: what the maintainer must do (publish, proofread, try, decide, give access), and the decisions about the project that do not belong in a public repository. What is already followed here gets one line there, with a link.
- **Form**: `type:` and `resume:` (one sentence) on every page; about 100 lines for the entry page, details in `docs/`; « À faire » without numbers or dates; « État » without version, count of issues or release date. The root `index.md` is generated: do not edit it.
  Before committing the removal of a line of « À faire », say why (done, issue, obsolete), and open the missing issue if the idea is worth keeping.
- **Content**: the code, the README and the issues are the reference, and the wiki copies none of it. No secret, no raw session log. A DCS rule that is not obvious has a status (`etabli`, `suppose` or `contredit`), how it was checked, the version of DCS and the date.
- **Pull requests**: unless the maintainer says otherwise, the session merges its own pull requests, once the CI is green and there is no conflict.
