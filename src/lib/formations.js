// Formationen mit den 11 Plätzen. x/y sind Prozent der Spielfeldgröße,
// y = 0 ist oben (Angriff), y = 100 unten (eigenes Tor).
// Die Plätze sind immer in derselben Reihenfolge: Torwart, Abwehr (links nach rechts), dann Mittelfeld, dann Angriff.
// Die Platznummer (0-10) wird in der Datenbank gespeichert und muss deshalb stabil bleiben.
const GK = { pos: 'TW', x: 50, y: 89 }
const BACK_FOUR = [
  { pos: 'LV', x: 14, y: 72 },
  { pos: 'IV', x: 38, y: 74 },
  { pos: 'IV', x: 62, y: 74 },
  { pos: 'RV', x: 86, y: 72 },
]

export const FORMATIONS = {
  '4-3-3': [
    GK, ...BACK_FOUR,
    { pos: 'ZM', x: 26, y: 50 }, { pos: 'ZM', x: 50, y: 46 }, { pos: 'ZM', x: 74, y: 50 },
    { pos: 'LF', x: 16, y: 22 }, { pos: 'ST', x: 50, y: 17 }, { pos: 'RF', x: 84, y: 22 },
  ],
  '4-2-3-1': [
    GK, ...BACK_FOUR,
    { pos: 'ZDM', x: 36, y: 56 }, { pos: 'ZDM', x: 64, y: 56 },
    { pos: 'LM', x: 16, y: 37 }, { pos: 'ZOM', x: 50, y: 35 }, { pos: 'RM', x: 84, y: 37 },
    { pos: 'ST', x: 50, y: 15 },
  ],
  '4-4-2': [
    GK, ...BACK_FOUR,
    { pos: 'LM', x: 13, y: 48 }, { pos: 'ZM', x: 38, y: 51 }, { pos: 'ZM', x: 62, y: 51 }, { pos: 'RM', x: 87, y: 48 },
    { pos: 'ST', x: 36, y: 20 }, { pos: 'ST', x: 64, y: 20 },
  ],
  '4-2-1-3': [
    GK, ...BACK_FOUR,
    { pos: 'ZDM', x: 36, y: 59 }, { pos: 'ZDM', x: 64, y: 59 },
    { pos: 'ZOM', x: 50, y: 41 },
    { pos: 'LF', x: 16, y: 21 }, { pos: 'ST', x: 50, y: 16 }, { pos: 'RF', x: 84, y: 21 },
  ],
}

export const FORMATION_KEYS = Object.keys(FORMATIONS)
export const DEFAULT_FORMATION = '4-3-3'
export const SLOT_COUNT = 11
