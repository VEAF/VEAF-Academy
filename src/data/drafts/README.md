# Drafts

Content that the app does not load yet: `index.ts` only reads the folders beside this one.

## approche-ils

The ILS approach at Kutaisi, runway 07: a lesson in procedure and radio, with one controller on one frequency.
There is no ILS instrument and no side view: a decision of the VEAF.

- `exercise.json`: goes to `exercises/approche-ils.json`.
- `texts.json`: goes to `texts/fr/approche-ils.json`.
- `lesson.json`: goes to `lessons/approche-ils.json`.
- `kutaisi-ils.json`: its `ils` goes into `airfields/kutaisi.json`.

What the engine still needs:

- The `ils` block, in the schema of an airfield and in the schema of an exercise.
- The start of the flight, from the `ils` block of the exercise: `{cruise}` is then its altitude. The side of the runway line is drawn.
- One order: `interceptHeading`, the heading that the controller has given.
- Four events: `vectorPlace` (the controller gives the heading), `nearLocalizer` (time to turn), `onLocalizer` (on the runway line, wings level) and `nearGlide` (a little before `descentPoint`).
- Five values for the texts: `{vector}`, `{vectorSide}` (« à gauche »), `{otherVectorSide}`, `{ilsMhz}` and `{ilsCourse}`.
- One trait: `ils`, for an aircraft that receives the ILS of an airfield. In DCS, the F/A-18C does not. The other aircraft are still to be checked.
- The weather message always says CAVOK: not in this exercise.
- The places in the lists (`order`), to choose with the other new exercises and lessons.
- The sounds, once the sentences are approved.

`landing` and `taxi-back` are the steps of `tour-de-piste`, with « le contrôleur » in place of « la tour ».
