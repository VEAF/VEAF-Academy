import { expect, it } from 'vitest'
import { aircraft } from '../../src/data'
import { lineNow, lineOver, rightMessage, SENTENCE_S, speak, startLive, tickLive } from '../../src/exercise/live'
import { choicesOf } from '../../src/exercise/route'
import { everyFlight } from '../../src/exercise/scenario'
import { silentWords } from './checks'

/** What the tower and the pilot say, by every way in and out: early or late, with a tower that makes them wait or not. */
it.each(['tour-de-piste', 'tour-kobuleti'].flatMap((id) => Object.keys(aircraft).flatMap((plane) => ['circuit', 'point', 'by'].map((says) => [id, plane, says] as const))))('has the sound of every sentence really said with a tower: %s, %s, %s', (id, plane, says) => {
  // Those with somebody in front of them are what they are: that aircraft is the reason why the tower makes them wait, or fly around.
  const flights = everyFlight(id).filter((x) => x.aircraft.id === plane).flatMap((s) => (s.first ? [s] : [s, { ...s, waits: true }]))
  for (const s of flights) {
    let x = startLive(s)
    while (x.phase === 'flying') {
      if (x.onAir) x = x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
      else if (x.openSinceT !== undefined && !x.late) {
        const line = lineNow(s, x)
        x = speak(s, x, x.lineIndex, rightMessage(s, line, choicesOf(line).find((c) => c.intent === says)?.intent ?? x.intent))
      } else x = tickLive(s, x)
    }
    expect(silentWords(s, x)).toEqual([])
  }
})
