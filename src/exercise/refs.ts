import type { Ref } from '../data/schema'
import { sentence, type Scenario } from './scenario'

export interface NamedRef {
  /** What the reference is about, in words a pilot understands. */
  about: string
  ref: Ref
}

const phaseLabels = {
  takeoff: 'décollage', climb: 'montée', downwind: 'vent arrière', approach: 'travers du seuil', base: 'base', final: 'finale',
} as const

/** Every value and every sentence of the exercise, with where it comes from. */
export function allRefs(s: Scenario): NamedRef[] {
  const { aircraft: a, airfield: f, exercise: e } = s
  const circuit = f.circuits[e.runway]
  const list: NamedRef[] = [
    { about: `${a.name} : vitesse de rotation, ${a.rotateKt.value} kt`, ref: a.rotateKt.ref },
    { about: `${a.name} : montée, ${a.climbFpm.value} ft/min`, ref: a.climbFpm.ref },
    { about: `${a.name} : décrochage volets rentrés, ${a.stallCleanKt.value} kt`, ref: a.stallCleanKt.ref },
    { about: `${a.name} : décrochage volets sortis, ${a.stallLandingKt.value} kt`, ref: a.stallLandingKt.ref },
    { about: `${a.name} : vitesses maximales des volets`, ref: a.flapLimits.ref },
    { about: `${a.name} : train d'atterrissage`, ref: a.gear.ref },
    { about: `${a.name} : inclinaison en virage, ${a.bankDeg.value}°`, ref: a.bankDeg.ref },
    ...Object.entries(a.phases).map(([name, phase]) => ({
      about: `${a.name} : ${phaseLabels[name as keyof typeof phaseLabels]}, ${phase.value.speedKt} kt, volets ${phase.value.flapsDeg}°`,
      ref: phase.ref,
    })),
    { about: `${f.name} : altitude du terrain, ${f.elevationFt.value} ft`, ref: f.elevationFt.ref },
    { about: `${f.name} : piste`, ref: f.runway.ref },
    { about: `${f.name} : déclinaison magnétique, ${f.magneticVariationDeg.value}°`, ref: f.magneticVariationDeg.ref },
    { about: `${f.name} : fréquence de la tour, ${f.towerMhz.value.toFixed(3).replace('.', ',')}`, ref: f.towerMhz.ref },
    { about: `${f.name} : côté du parking`, ref: f.apron.ref },
    { about: `${f.name} : hauteur du circuit, ${f.patternHeightFt.value} ft`, ref: f.patternHeightFt.ref },
    { about: `${f.name} : écartement du vent arrière, ${f.downwindSpacingM.value} m`, ref: f.downwindSpacingM.ref },
    { about: `Indicatif ${e.callsign.value.short}`, ref: e.callsign.ref },
    { about: `Vent de l'exercice, ${s.interpolate('{wind}')}`, ref: e.wind.ref },
  ]
  if (circuit) list.push({ about: `${f.name} : circuit de la piste ${e.runway}, ${s.interpolate('main {side}')}`, ref: circuit.ref })
  for (const step of e.steps) {
    const texts = s.texts.steps[step.id]
    if (!texts) continue
    list.push({ about: `Étape « ${texts.title} » : quoi faire`, ref: texts.ref })
    if (step.needsClearance) list.push({ about: `Étape « ${texts.title} » : arrêt sans autorisation`, ref: step.needsClearance.ref })
    let calls = 0
    for (const line of texts.radio ?? []) {
      const words = s.interpolate(line.who === 'tower' ? line.text : sentence(line))
      list.push({ about: `${line.who === 'tower' ? 'Tour' : 'Pilote'} : « ${words} »`, ref: line.ref })
      const call = line.who === 'pilot' ? step.calls?.[calls++] : undefined
      if (call) list.push({ about: `Temps réel, quand dire « ${words} »`, ref: call.ref })
    }
  }
  return list
}
