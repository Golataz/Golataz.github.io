// Alle Positionen, die ein Spieler haben kann.
// Die Kürzel (key) müssen genau zur Prüfregel in der Datenbank passen (02_phase2_players.sql).
export const POSITIONS = [
  { key: 'TW', label: 'Torwart', group: 'Tor' },
  { key: 'LV', label: 'Linker Verteidiger', group: 'Abwehr' },
  { key: 'IV', label: 'Innenverteidiger', group: 'Abwehr' },
  { key: 'RV', label: 'Rechter Verteidiger', group: 'Abwehr' },
  { key: 'ZDM', label: 'Defensives Mittelfeld', group: 'Mittelfeld' },
  { key: 'ZM', label: 'Zentrales Mittelfeld', group: 'Mittelfeld' },
  { key: 'ZOM', label: 'Offensives Mittelfeld', group: 'Mittelfeld' },
  { key: 'LM', label: 'Linkes Mittelfeld', group: 'Mittelfeld' },
  { key: 'RM', label: 'Rechtes Mittelfeld', group: 'Mittelfeld' },
  { key: 'LF', label: 'Linker Flügel', group: 'Angriff' },
  { key: 'RF', label: 'Rechter Flügel', group: 'Angriff' },
  { key: 'ST', label: 'Stürmer', group: 'Angriff' },
]

// Reihenfolge der Abschnitte auf der Kaderseite
export const GROUPS = ['Tor', 'Abwehr', 'Mittelfeld', 'Angriff']

export const positionInfo = (key) => POSITIONS.find((p) => p.key === key)
export const positionIndex = (key) => POSITIONS.findIndex((p) => p.key === key)
