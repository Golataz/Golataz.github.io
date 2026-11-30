import { mirrorData, normalizeData } from './tactics.js'

// Vorgefertigte Vorlagen. Sie liegen nur im Code (nicht in Supabase) und können deshalb nicht überschrieben werden.
// Das Angriffstor ist oben (y = 0), das eigene Tor unten (y = 1). x = 0 ist links.
// Alle Werte sind Anteile 0..1 des Spielfelds. Die Positionen sind Ausgangspunkte zum Anpassen.
const o = (label, x, y) => ({ kind: 'own', label, x, y })
const g = (label, x, y) => ({ kind: 'opp', label, x, y })
const ball = (x, y) => ({ kind: 'ball', label: '', x, y })
const run = (x1, y1, x2, y2) => ({ type: 'run', x1, y1, x2, y2 })
const pass = (x1, y1, x2, y2) => ({ type: 'pass', x1, y1, x2, y2 })
const shot = (x1, y1, x2, y2) => ({ type: 'shot', x1, y1, x2, y2 })
const shift = (x1, y1, x2, y2) => ({ type: 'shift', x1, y1, x2, y2 })

// ---------- Ecken ----------
const cornerBoxOwn = [
  o('ST', 0.43, 0.08), o('IV', 0.58, 0.065), o('ZM', 0.5, 0.13), o('LF', 0.37, 0.16), o('RF', 0.64, 0.17),
  o('ZDM', 0.5, 0.3), o('IV', 0.35, 0.42), o('IV', 0.65, 0.42),
]
const cornerBoxOpp = [
  g('TW', 0.5, 0.014), g('V', 0.42, 0.04), g('V', 0.58, 0.04), g('V', 0.5, 0.085), g('V', 0.36, 0.115), g('V', 0.64, 0.115),
]

const cornerLeft = {
  view: 'attack',
  players: [ball(0.02, 0.018), o('E', 0.065, 0.045), ...cornerBoxOwn, ...cornerBoxOpp],
  arrows: [
    pass(0.065, 0.045, 0.52, 0.1),
    run(0.43, 0.08, 0.45, 0.05),
    run(0.5, 0.13, 0.55, 0.095),
    run(0.64, 0.17, 0.6, 0.115),
  ],
}

const cornerRuns = {
  view: 'attack',
  players: [ball(0.02, 0.018), o('E', 0.065, 0.045), ...cornerBoxOwn, ...cornerBoxOpp],
  arrows: [
    pass(0.065, 0.045, 0.6, 0.07),
    run(0.43, 0.08, 0.45, 0.05),
    run(0.58, 0.065, 0.66, 0.04),
    run(0.5, 0.13, 0.52, 0.09),
    run(0.37, 0.16, 0.47, 0.105),
    run(0.64, 0.17, 0.58, 0.12),
    run(0.5, 0.3, 0.5, 0.2),
  ],
}

const cornerShort = {
  view: 'attack',
  players: [
    ball(0.02, 0.018), o('E', 0.065, 0.045), o('ZM', 0.17, 0.085), o('LF', 0.3, 0.14),
    o('ST', 0.46, 0.08), o('IV', 0.58, 0.07), o('RF', 0.62, 0.17), o('ZDM', 0.5, 0.3), o('IV', 0.4, 0.42),
    g('TW', 0.5, 0.014), g('V', 0.42, 0.045), g('V', 0.58, 0.045), g('V', 0.5, 0.09), g('V', 0.14, 0.06), g('V', 0.37, 0.12),
  ],
  arrows: [
    pass(0.065, 0.045, 0.17, 0.085),
    pass(0.17, 0.085, 0.5, 0.1),
    run(0.065, 0.045, 0.22, 0.03),
    run(0.46, 0.08, 0.46, 0.05),
  ],
}

// ---------- Freistöße ----------
const freeKickDirect = {
  view: 'attack',
  players: [
    ball(0.5, 0.215), o('S', 0.46, 0.235), o('S2', 0.54, 0.235), o('ST', 0.38, 0.075), o('ST', 0.62, 0.085), o('ZM', 0.5, 0.31),
    g('TW', 0.5, 0.014), g('M', 0.4, 0.145), g('M', 0.465, 0.145), g('M', 0.535, 0.145), g('M', 0.6, 0.145),
  ],
  arrows: [shot(0.5, 0.215, 0.66, 0.005)],
}

const freeKickIndirect = {
  view: 'attack',
  players: [
    ball(0.62, 0.135), o('A', 0.6, 0.155), o('B', 0.7, 0.15), o('ST', 0.42, 0.09), o('RF', 0.55, 0.12),
    g('TW', 0.5, 0.014), g('V', 0.44, 0.04), g('V', 0.5, 0.055), g('V', 0.56, 0.04), g('V', 0.62, 0.075),
  ],
  arrows: [pass(0.6, 0.155, 0.69, 0.145), shot(0.7, 0.15, 0.46, 0.005)],
}

const freeKickOptions = {
  view: 'attack',
  players: [
    ball(0.3, 0.3), o('P', 0.32, 0.325), o('A', 0.5, 0.12), o('B', 0.62, 0.1), o('C', 0.3, 0.16), o('D', 0.14, 0.3), o('ZDM', 0.5, 0.4),
    g('TW', 0.5, 0.014), g('M', 0.25, 0.19), g('M', 0.32, 0.21), g('M', 0.387, 0.23), g('M', 0.454, 0.249), g('V', 0.4, 0.07), g('V', 0.55, 0.09),
  ],
  arrows: [
    pass(0.32, 0.325, 0.5, 0.12),
    pass(0.32, 0.325, 0.14, 0.3),
    run(0.62, 0.1, 0.55, 0.06),
    run(0.5, 0.12, 0.46, 0.09),
    run(0.3, 0.16, 0.38, 0.1),
  ],
}

// ---------- Weitere Situationen ----------
const throwIn = {
  view: 'attack',
  players: [
    ball(0.975, 0.45), o('E', 0.955, 0.45), o('A', 0.8, 0.4), o('B', 0.82, 0.52), o('C', 0.66, 0.46),
    g('V', 0.86, 0.43), g('V', 0.88, 0.52), g('V', 0.7, 0.4),
  ],
  arrows: [pass(0.955, 0.45, 0.82, 0.52), run(0.8, 0.4, 0.78, 0.28), run(0.66, 0.46, 0.72, 0.38)],
}

const goalKick = {
  view: 'full',
  players: [
    ball(0.5, 0.935), o('TW', 0.5, 0.97), o('LV', 0.14, 0.82), o('IV', 0.34, 0.86), o('IV', 0.66, 0.86), o('RV', 0.86, 0.82),
    o('ZDM', 0.5, 0.7), o('ZM', 0.3, 0.6), o('ZM', 0.7, 0.6), o('LF', 0.18, 0.4), o('ST', 0.5, 0.34), o('RF', 0.82, 0.4),
    g('S', 0.5, 0.46), g('S', 0.35, 0.4), g('S', 0.65, 0.4),
  ],
  arrows: [
    pass(0.5, 0.935, 0.34, 0.86),
    pass(0.34, 0.86, 0.5, 0.7),
    pass(0.5, 0.7, 0.7, 0.6),
    run(0.14, 0.82, 0.14, 0.7),
    run(0.5, 0.34, 0.5, 0.25),
  ],
}

const kickOff = {
  view: 'full',
  players: [
    ball(0.5, 0.5), o('A', 0.5, 0.525), o('B', 0.56, 0.5), o('TW', 0.5, 0.96), o('LV', 0.12, 0.78), o('IV', 0.37, 0.8), o('IV', 0.63, 0.8),
    o('RV', 0.88, 0.78), o('ZM', 0.3, 0.66), o('ZDM', 0.5, 0.68), o('ZM', 0.7, 0.66), o('RF', 0.8, 0.56),
    g('TW', 0.5, 0.04), g('V', 0.12, 0.15), g('V', 0.37, 0.15), g('V', 0.63, 0.15), g('V', 0.88, 0.15),
    g('M', 0.12, 0.3), g('M', 0.37, 0.3), g('M', 0.63, 0.3), g('M', 0.88, 0.3), g('S', 0.42, 0.44), g('S', 0.58, 0.44),
  ],
  arrows: [pass(0.5, 0.525, 0.5, 0.68), pass(0.5, 0.68, 0.3, 0.66), run(0.56, 0.5, 0.64, 0.4)],
}

const counter = {
  view: 'full',
  players: [
    ball(0.5, 0.62), o('ZDM', 0.5, 0.66), o('ZM', 0.35, 0.62), o('LF', 0.2, 0.56), o('RF', 0.8, 0.56), o('ST', 0.5, 0.5),
    o('IV', 0.42, 0.82), o('IV', 0.58, 0.82), o('TW', 0.5, 0.96),
    g('TW', 0.5, 0.03), g('V', 0.2, 0.22), g('V', 0.8, 0.22), g('V', 0.35, 0.3), g('V', 0.5, 0.28), g('V', 0.65, 0.3),
  ],
  arrows: [
    pass(0.5, 0.66, 0.5, 0.5),
    run(0.5, 0.5, 0.5, 0.18),
    run(0.2, 0.56, 0.2, 0.14),
    run(0.8, 0.56, 0.78, 0.14),
    run(0.35, 0.62, 0.38, 0.4),
  ],
}

const pressing = {
  view: 'attack',
  players: [
    ball(0.4, 0.115), g('TW', 0.5, 0.03), g('IV', 0.36, 0.1), g('IV', 0.64, 0.1), g('LV', 0.1, 0.17), g('RV', 0.9, 0.17), g('ZDM', 0.5, 0.2),
    o('ST', 0.45, 0.21), o('LF', 0.18, 0.27), o('RF', 0.82, 0.27), o('ZM', 0.35, 0.33), o('ZM', 0.65, 0.33), o('ZDM', 0.5, 0.4),
  ],
  arrows: [
    run(0.45, 0.21, 0.41, 0.14),
    run(0.18, 0.27, 0.13, 0.2),
    run(0.82, 0.27, 0.86, 0.2),
    shift(0.35, 0.33, 0.35, 0.25),
    shift(0.65, 0.33, 0.65, 0.25),
    shift(0.5, 0.4, 0.5, 0.31),
  ],
}

const make = (id, name, category, description, data) => ({ id, name, category, description, data: normalizeData(data) })

export const TEMPLATES = [
  make('ecke-links', 'Ecke von links', 'corner', 'Flanke von der linken Eckfahne in den Strafraum, drei Spieler laufen ein.', cornerLeft),
  make('ecke-rechts', 'Ecke von rechts', 'corner', 'Spiegelbild der Ecke von links, ausgeführt von der rechten Eckfahne.', mirrorData(normalizeData(cornerLeft))),
  make('ecke-kurz', 'Kurze Ecke', 'corner', 'Kurzer Pass auf einen Mitspieler, danach Flanke in den Strafraum.', cornerShort),
  make('ecke-laufwege', 'Ecke mit mehreren Laufwegen', 'corner', 'Mehrere Spieler laufen zeitversetzt in den Strafraum, einer sichert an der Strafraumgrenze.', cornerRuns),
  make('freistoss-direkt', 'Direkter Freistoß', 'free_kick', 'Zentraler Freistoß aus etwa 20 Metern, die Mauer steht vor dem Ball.', freeKickDirect),
  make('freistoss-indirekt', 'Indirekter Freistoß', 'free_kick', 'Kurzer Pass zu einem Mitspieler, der direkt abschließt.', freeKickIndirect),
  make('freistoss-optionen', 'Freistoß mit Passoptionen und Laufwegen', 'free_kick', 'Freistoß von der Seite mit zwei Passoptionen und Laufwegen in den Strafraum.', freeKickOptions),
  make('einwurf', 'Einwurf', 'throw_in', 'Einwurf an der rechten Seitenlinie mit mehreren Anspielstationen.', throwIn),
  make('abstoss', 'Abstoß', 'goal_kick', 'Spielaufbau vom Torwart über die Innenverteidiger ins Mittelfeld.', goalKick),
  make('anstoss', 'Anstoß', 'kick_off', 'Anstoß mit Rückpass auf den defensiven Mittelfeldspieler.', kickOff),
  make('konter', 'Konter', 'counter', 'Ballgewinn im Mittelfeld, Sturm und beide Flügel laufen in die Tiefe.', counter),
  make('pressing', 'Pressing', 'pressing', 'Hohes Pressing auf den Spielaufbau des Gegners, die Mannschaft rückt nach.', pressing),
]

export const getTemplate = (id) => TEMPLATES.find((t) => t.id === id) ?? null
