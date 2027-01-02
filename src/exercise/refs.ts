import { aircraft, callsigns, radio, sources } from '../data'
import { questionKinds, type Aircraft, type Ref } from '../data/schema'
import { anywhere } from './direction'
import { intentsOf, reachable } from './route'
import { breakBankDeg, flapsName, othersOf, sentence, type Scenario, wingmenOf } from './scenario'

export interface NamedRef {
  /** What the reference is about, in words a pilot understands. */
  about: string
  ref: Ref
}

const phaseLabels = {
  takeoff: 'décollage', climb: 'montée', arrival: 'arrivée', downwind: 'vent arrière', approach: 'travers du seuil', base: 'base', final: 'finale',
} as const

const decimal = (x: number) => String(x).replace('.', ',')

/** Every value and every sentence of the exercise, with where it comes from. */
export const allRefs = (s: Scenario): NamedRef[] => refsOf(s).map(fitted(s.aircraft))

/** The values of one aircraft: the same in every exercise. */
export const aircraftRefs = (a: Aircraft): NamedRef[] => valuesOf(a).map(fitted(a))

const fitted = (a: Aircraft) => (x: NamedRef): NamedRef => ({ ...x, ref: forAircraft(a, x.ref) })

/** What a source says of one aircraft proves nothing for another one. */
function forAircraft({ id, name }: Aircraft, ref: Ref): Ref {
  if (!('source' in ref)) return ref
  const about = sources[ref.source]?.aircraft
  return !about || about === id ? ref : { toValidate: `Écrit pour un autre avion, ${aircraft[about]?.name ?? about}, et repris pour cet avion (${name}). Source : ${sources[ref.source]!.title}, ${ref.where}.` }
}

function valuesOf(a: Aircraft): NamedRef[] {
  return [
    { about: `${a.name} : vitesse de rotation, ${a.rotateKt.value} kt`, ref: a.rotateKt.ref },
    { about: `${a.name} : montée, ${a.climbFpm.value} ft/min`, ref: a.climbFpm.ref },
    { about: `${a.name} : décrochage volets rentrés, ${a.stallCleanKt.value} kt`, ref: a.stallCleanKt.ref },
    { about: `${a.name} : décrochage volets sortis, ${a.stallLandingKt.value} kt`, ref: a.stallLandingKt.ref },
    ...(a.flapLimits ? [{ about: `${a.name} : vitesses maximales des volets`, ref: a.flapLimits.ref }] : []),
    ...(a.automaticFlaps ? [{ about: `${a.name} : volets automatiques`, ref: a.automaticFlaps.ref }] : []),
    ...(a.wingSweep ? [{ about: `${a.name} : flèche des ailes, selon la vitesse`, ref: a.wingSweep.ref }] : []),
    { about: `${a.name} : variation de vitesse en vol, ${decimal(a.airKtS.value)} kt par seconde`, ref: a.airKtS.ref },
    { about: `${a.name} : accélération au décollage, ${decimal(a.takeoffKtS.value)} kt par seconde`, ref: a.takeoffKtS.ref },
    { about: `${a.name} : train d'atterrissage`, ref: a.gear.ref },
    { about: `${a.name} : inclinaison en virage de base et de finale, ${a.bankDeg.value}°`, ref: a.bankDeg.ref },
    { about: `${a.name} : inclinaison dans les virages rapides du circuit, ${a.circuitBankDeg.value}°`, ref: a.circuitBankDeg.ref },
    ...Object.entries(a.phases).map(([name, phase]) => ({
      about: `${a.name} : ${phaseLabels[name as keyof typeof phaseLabels]}, ${phase.value.speedKt} kt${a.flapLimits ? `, volets ${flapsName(a, phase.value.flapsDeg) ?? `${phase.value.flapsDeg}°`}` : ''}`,
      ref: phase.ref,
    })),
    ...(a.breakTurn ? [{ about: `${a.name} : break, ${Math.round(breakBankDeg(a))}° d'inclinaison (calculée), vent arrière à ${(a.breakTurn.value.spacingM / 1852).toFixed(1).replace('.', ',')} NM`, ref: a.breakTurn.ref }] : []),
    ...(a.initialHeightFt ? [{ about: `${a.name} : hauteur de l'initial, ${a.initialHeightFt.value} ft au-dessus du sol`, ref: a.initialHeightFt.ref }] : []),
    ...(a.speedBrakes
      ? [
          { about: `${a.name} : aérofreins ouverts à ${a.speedBrakes.final.value * 100} % en finale`, ref: a.speedBrakes.final.ref },
          { about: `${a.name} : aérofreins ouverts à ${a.speedBrakes.rollOut.value * 100} % au roulage à l'atterrissage`, ref: a.speedBrakes.rollOut.ref },
        ]
      : []),
    ...(a.runUp ? [{ about: `${a.name} : run-up sur la piste, en patrouille, avant de décoller`, ref: a.runUp.ref }] : []),
    ...(a.afterburner ? [{ about: `${a.name} : moteur avec postcombustion`, ref: a.afterburner.ref }] : []),
    ...(a.noAirfieldIls ? [{ about: `${a.name} : pas de réception de l'ILS d'un terrain dans DCS`, ref: a.noAirfieldIls.ref }] : []),
    ...(a.landingGapFt ? [{ about: `${a.name} : ${a.landingGapFt.value} ft au moins entre deux avions au toucher`, ref: a.landingGapFt.ref }] : []),
    ...(a.radioName ? [{ about: `${a.name} : « ${a.radioName.value.short} » à la radio`, ref: a.radioName.ref }] : []),
  ]
}

function refsOf(s: Scenario): NamedRef[] {
  const { aircraft: a, airfield: f, exercise: e } = s
  const list: NamedRef[] = [
    ...valuesOf(a),
    { about: `${f.name} : altitude du terrain, ${f.elevationFt.value} ft`, ref: f.elevationFt.ref },
    ...(f.stationHint ? [{ about: `${f.name} : « ${f.station} » se dit « ${f.stationHint.value} »`, ref: f.stationHint.ref }] : []),
    { about: `${f.name} : piste`, ref: f.runway.ref },
    ...(f.runwaysSpoken ? [{ about: `${f.name} : piste dite ${Object.entries(f.runwaysSpoken.value).map(([name, said]) => `« ${said} » (${name})`).join(', ')}`, ref: f.runwaysSpoken.ref }] : []),
    { about: `${f.name} : déclinaison magnétique, ${f.magneticVariationDeg.value}°`, ref: f.magneticVariationDeg.ref },
    { about: `${f.name} : fréquence de la tour, ${f.towerMhz.value.toFixed(3).replace('.', ',')}`, ref: f.towerMhz.ref },
    { about: `Radio à régler : de ${radio.bandsMhz.value.map(([min, max]) => `${decimal(min)} à ${decimal(max)}`).join(' et de ')} MHz`, ref: radio.bandsMhz.ref },
    { about: `Radio à régler : ${decimal(radio.startMhz.value)} MHz au début du vol`, ref: radio.startMhz.ref },
    { about: `${f.name} : côté du parking`, ref: f.apron.ref },
    { about: `${f.name} : place de la manche à air`, ref: f.windsock.ref },
    { about: `${f.name} : hauteur du circuit, ${f.patternHeightFt.value} ft`, ref: f.patternHeightFt.ref },
    ...(f.initialHeightFt ? [{ about: `${f.name} : hauteur du break, ${f.initialHeightFt.value} ft`, ref: f.initialHeightFt.ref }] : []),
    { about: `${f.name} : écartement du vent arrière, ${f.downwindSpacingM.value} m`, ref: f.downwindSpacingM.ref },
    ...(e.arrival && f.zone ? [{ about: `${f.name} : limite de la zone de contrôle`, ref: f.zone.ref }] : []),
    ...(e.arrival && f.zoneCeilingFt ? [{ about: `${f.name} : plafond de la zone de contrôle, ${f.zoneCeilingFt.value} ft`, ref: f.zoneCeilingFt.ref }] : []),
    ...(e.arrival && f.transitMaxFt ? [{ about: `${f.name} : arrivées et départs à ${f.transitMaxFt.value} ft au plus`, ref: f.transitMaxFt.ref }] : []),
    ...(e.arrival && f.visualRoutes
      ? [
          { about: `${f.name} : points ${f.visualRoutes.initials.value.map((x) => x.name).join(' et ')}`, ref: f.visualRoutes.initials.ref },
          { about: `${f.name} : trajets d'arrivée de la carte VAC`, ref: f.visualRoutes.entries.ref },
          { about: `${f.name} : trajets de départ de la carte VAC`, ref: f.visualRoutes.exits.ref },
        ]
      : []),
    ...(e.arrival && f.reportingPoints
      ? [{ about: `${f.name} : points de report ${f.reportingPoints.value.map((x) => (x.radio ? `${x.radio} (${x.name})` : x.name)).join(', ')}`, ref: f.reportingPoints.ref }]
      : []),
    ...(e.ils && f.ils ? [{ about: `${f.name} : ILS de la piste ${f.ils.value.runway}, ${decimal(f.ils.value.mhz)} MHz, axe ${f.ils.value.courseDeg}°, pente ${f.ils.value.slopeDeg}°`, ref: f.ils.ref }] : []),
    ...(e.tacan && f.tacan ? [{ about: `${f.name} : TACAN ${f.tacan.value.channel} ${f.tacan.value.ident}, axe ${f.tacan.value.courseDeg}°`, ref: f.tacan.ref }] : []),
    e.callsign === 'chosen'
      ? { about: `Indicatifs : ${callsigns.value.names.map((x) => x.short).join(', ')}`, ref: callsigns.ref }
      : { about: `Indicatif ${e.callsign.value.short}`, ref: e.callsign.ref },
  ]
  if (e.station) list.push({ about: `« ${e.station.value} » : un contrôleur en service`, ref: e.station.ref })
  if (e.wind && 'stepDeg' in e.wind.value) {
    const { windKt, offRunwayDeg } = e.wind.value
    list.push({ about: `Vent tiré au hasard : ${windKt.join(' à ')} kt, à ${offRunwayDeg}° au plus de l'axe de la piste`, ref: e.wind.ref })
  } else if (e.wind) list.push({ about: `Vent de l'exercice, ${s.interpolate('{wind}')}`, ref: e.wind.ref })
  if (e.qnhHpa) list.push({ about: `QNH de l'exercice, de ${e.qnhHpa.value.drawn.join(' à ')}, et moment où la météo s'affiche`, ref: e.qnhHpa.ref })
  if (e.weather) {
    const { windKt, offRunwayDeg } = e.weather.value
    list.push({ about: `Météo tirée au hasard : vent de ${windKt.join(' à ')} kt, à ${offRunwayDeg}° au plus de l'axe de la piste`, ref: e.weather.ref })
  }
  if (e.breakEveryS && f.initialNm) list.push({ about: `${f.name} : initial à ${f.initialNm.value} NM du seuil`, ref: f.initialNm.ref })
  if (e.arrival?.value.points?.tower) {
    list.push({ about: `Arrivée : premier appel à ${e.arrival.value.points.startNm} NM, par ${e.arrival.value.points.tower.gates.map((x) => `${x.point} (${x.by})`).join(', ')}`, ref: e.arrival.ref })
  } else if (e.arrival) {
    const { startNm, nearNm, aboveZoneFt, overheadFt, descentFpm, besideM } = e.arrival.value
    list.push({ about: `Arrivée : premier message entre ${startNm} et ${nearNm} NM, à ${aboveZoneFt} ft au-dessus du plafond de la zone. Verticale ${overheadFt} ft au-dessus du circuit, à ${besideM} m à droite du milieu de la piste. Descente vers l'initial à ${descentFpm} ft/min`, ref: e.arrival.ref })
  }
  if (e.ils) {
    const { startNm, besideNm, altitudeFt, meetsNm, interceptDeg, ceilingAglFt } = e.ils.value
    list.push({ about: `Approche ILS : début à ${startNm} NM du seuil, à ${besideNm} NM de l'axe et à ${altitudeFt} ft, axe rejoint vers ${meetsNm} NM sous ${interceptDeg}° environ, plafond à ${ceilingAglFt} ft au-dessus du sol`, ref: e.ils.ref })
  }
  if (e.tacan) {
    const { startRadialDeg, arcNm, altitudeFt, finalFt, stepDownDme, minimaFt, ceilingAglFt } = e.tacan.value
    list.push({ about: `Approche TACAN : arc DME de ${arcNm} NM, depuis la radiale ${startRadialDeg}, à ${altitudeFt} ft${stepDownDme ? `, puis ${finalFt} ft à ${decimal(stepDownDme)} NM DME` : ''}, minima à ${minimaFt} ft, plafond à ${ceilingAglFt} ft au-dessus du sol`, ref: e.tacan.ref })
  }
  const byPoints = e.arrival?.value.points
  if (e.arrival && byPoints && !byPoints.tower && f.transitMaxFt) list.push({ about: `Par les points de report : début à ${byPoints.startNm} NM, ${f.transitMaxFt.value} ft au plus dès l'entrée dans la zone, vitesse de vent arrière dès le point, verticale ${byPoints.overZoneFt} ft au-dessus de la zone`, ref: e.arrival.ref })
  if (e.flights) list.push({ about: `Patrouille : la taille au choix, et les règles du vol avec des ailiers`, ref: e.flights.ref })
  if (e.formationTakeoff) list.push({ about: `Patrouille : ${e.formationTakeoff.value.everyS} secondes entre deux décollages, ${e.formationTakeoff.value.gapM} m entre deux avions alignés, ${e.formationTakeoff.value.queueDeg}° au point d'attente, ${e.formationTakeoff.value.answerS} secondes entre deux réponses au premier contact ou au run-up`, ref: e.formationTakeoff.ref })
  if (e.breakEveryS) list.push({ about: `Patrouille : ${e.breakEveryS.value} secondes entre deux breaks`, ref: e.breakEveryS.ref })
  if (s.texts.stationRule) list.push({ about: s.texts.stationRule.value, ref: s.texts.stationRule.ref })
  if (s.texts.noRunway) list.push({ about: s.texts.noRunway.value, ref: s.texts.noRunway.ref })
  if (s.texts.runwayClue) list.push({ about: s.fill(s.texts.runwayClue.value, { who: '…', what: '…' }), ref: s.texts.runwayClue.ref })
  if (s.texts.closerPoint) list.push({ about: s.fill(s.texts.closerPoint.value, { point: '…' }), ref: s.texts.closerPoint.ref })
  if (s.texts.wingmen) {
    const { names, ...calls } = s.texts.wingmen
    const said = ['break', 'lastTurn', 'lateTurn', 'goAround', 'clear', 'checkIn', 'linedUp', 'runUp', 'airborne'] as const
    for (const { value, ref } of said.flatMap((x) => calls[x] ?? [])) list.push({ about: `Ailier : « ${s.fill(value, { callsign: '…', number: '…' })} »`, ref })
    for (const { value, ref } of Object.values(names)) list.push({ about: s.fill(value, { callsign: 'Archer', self: 'Archer leader' }), ref })
  }
  if (s.texts.briefing) for (const [who, { value, ref }] of Object.entries(s.texts.briefing)) list.push({ about: `${who === 'leader' ? 'Leader' : 'Ailier'}, au briefing : « ${s.fill(value, { number: who === 'first' ? '2' : '3' })} »`, ref })
  if (e.landsFirst) list.push({ about: `Départ avec la tour : un autre avion qui se pose avant vous`, ref: e.landsFirst.ref })
  if (e.traffic) list.push({ about: `Trafic : un autre avion, qui fait des touchers, et parfois un avion de passage`, ref: e.traffic.ref })
  if (e.helicopter) list.push({ about: `Hélicoptère de passage : ${e.helicopter.value.speedKt} kt, ${e.helicopter.value.heightFt} ft, droit vers le parking`, ref: e.helicopter.ref })
  if (s.texts.helicopter) for (const { value, ref } of Object.values(s.texts.helicopter)) list.push({ about: `Hélicoptère : « ${s.fill(value, { callsign: '…', from: 'au sud' })} »`, ref })
  if (s.texts.turn) list.push({ about: `« ${s.fill(s.texts.turn.text, { number: '2', ahead: '…' })} »`, ref: s.texts.turn.ref })
  const { replies, corrections, questions } = s.texts
  if (questions) {
    const said = { callsign: '…', other: '…' }
    for (const { value, ref } of questionKinds.flatMap((x) => questions[x] ?? [])) list.push({ about: `Question après un message incomplet : « ${s.fill(value, said)} »`, ref })
    if (questions.wrongReadBack) list.push({ about: `Après un mauvais collationnement, en examen : « ${s.fill(questions.wrongReadBack.value, { said: '…' })} »`, ref: questions.wrongReadBack.ref })
    if (questions.callBack) list.push({ about: `Après un appel trop tôt, en examen : « ${s.fill(questions.callBack.value, { callsign: '…', place: '…' })} »`, ref: questions.callBack.ref })
  }
  if (corrections) {
    const said = { callsign: '…', said: '…' }
    for (const { value, ref } of Object.values(corrections)) list.push({ about: `Erreur d'un autre avion avec la tour : « ${s.fill(value, said)} »`, ref })
  }
  if (replies) {
    list.push({ about: `Avion de passage, de loin : « ${s.fill(replies.fromFar.value, { callsign: '…', type: '…', from: '…' })} »`, ref: replies.fromFar.ref })
    const other = { other: '…', leg: 'base', said: '…' }
    for (const { text, ref } of Object.values(replies.right)) list.push({ about: `Réponse à l'erreur d'un autre avion : « ${s.fill(text, other)} »`, ref })
    for (const { value, ref } of [replies.goAround, replies.hold, replies.correction]) list.push({ about: `Autre avion, après son erreur : « ${s.fill(value, other)} »`, ref })
  }
  if (e.ground) list.push({ about: `${f.name} : roulage, taxiway et parking`, ref: e.ground.ref })
  for (const [runway, circuit] of Object.entries(f.circuits)) {
    if (e.runway && e.runway !== runway) continue
    list.push({ about: `${f.name} : circuit de la piste ${runway}, main ${circuit.value.side === 'right' ? 'droite' : 'gauche'}`, ref: circuit.ref })
  }
  const flown = [...reachable(s, false), ...(wingmenOf(e, a).length ? reachable(s, true) : [])]
  for (const step of e.steps.filter((x) => flown.includes(x.id))) {
    const texts = s.texts.steps[step.id]
    if (!texts) continue
    list.push({ about: `Étape « ${texts.title} » : quoi faire`, ref: texts.ref })
    if (step.needsClearance) list.push({ about: `Étape « ${texts.title} » : arrêt sans autorisation`, ref: step.needsClearance.ref })
    let calls = 0
    for (const line of texts.radio ?? []) {
      const intents = line.who === 'pilot' ? intentsOf(line) : []
      const said = line.who !== 'pilot' ? [line.text] : (intents.length ? intents : [undefined]).filter((x) => x === null || !line.elements.some((e) => 'choices' in e && e.ref)).map((x) => sentence(line, x))
      const words = said.map((x) => s.interpolate(anywhere(x))).join(' » ou « ')
      list.push({ about: `${({ tower: 'Tour', pilot: 'Pilote', other: 'Autre avion' })[line.who]} : « ${words} »`, ref: line.ref })
      for (const e of line.who === 'pilot' ? line.elements : []) {
        const own = 'choices' in e ? [{ ref: e.ref, texts: e.choices.map((c) => [c.text, ...(c.then ? [c.then.text] : [])].join(', ')) }] : othersOf(e).map((x) => ({ ref: x.ref, texts: [x.text] }))
        for (const { ref, texts } of own) if (ref) list.push({ about: `Pilote, s'il le veut : « ${texts.map(s.interpolate).join(' » ou « ')} »`, ref })
      }
      for (const x of line.who === 'pilot' ? (line.extra ?? []) : []) if ('ref' in x && x.ref) list.push({ about: `Pilote, s'il le veut : « ${s.interpolate(x.text)} »`, ref: x.ref })
      if (line.who === 'pilot' && line.waiting) list.push({ about: `Pilote, s'il attend : « ${line.waiting.elements.map((x) => x.text).join(', ')} »`, ref: line.waiting.ref })
      const call = line.who === 'pilot' ? step.calls?.[calls++] : undefined
      if (call) list.push({ about: `Temps réel, quand dire « ${words} »`, ref: call.ref })
    }
  }
  return list
}
