// Die vier Rollen und ihre deutschen Namen. Die Schlüssel müssen zum Datenbank-Typ "app_role" passen.
export const ROLES = [
  { key: 'admin', label: 'Admin', desc: 'Rollen vergeben, Vereinsdaten ändern, alles verwalten' },
  { key: 'trainer', label: 'Trainer', desc: 'Kader, Spiele, Statistiken, Aufstellung und Taktik bearbeiten' },
  { key: 'reporter', label: 'Reporter', desc: 'Artikel der „Täglichen Tröte“ schreiben und veröffentlichen' },
  { key: 'player', label: 'Spieler', desc: 'Eigenes Profil pflegen, Taktikpläne ansehen' },
]

export const roleLabel = (key) => ROLES.find((r) => r.key === key)?.label ?? key
