import { supabase } from './supabase.js'
import { resizeImage } from './imageResize.js'

const BUCKET = 'player-photos'

// Öffentliche Adresse eines Profilbilds (oder null, wenn keins vorhanden ist)
export function photoUrl(path) {
  if (!path || !supabase) return null
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

// Übersetzt technische Datenbankfehler in verständliche Sätze
export function friendlyError(err) {
  const msg = err?.message ?? String(err)
  if (err?.code === '23505') return 'Diese Rückennummer ist schon an einen anderen Spieler vergeben.'
  if (err?.code === '42501' || /row-level security|permission denied|not authorized/i.test(msg)) {
    return 'Dafür fehlt dir die Berechtigung. Nur Admins und Trainer dürfen den Kader ändern.'
  }
  if (/exceeded the maximum allowed size|too large/i.test(msg)) return 'Das Bild ist zu groß.'
  return msg
}

function fail(error) {
  throw new Error(friendlyError(error))
}

// Alle Spieler laden. Das dürfen auch Besucher ohne Login.
export async function listPlayers() {
  const { data, error } = await supabase
    .from('players')
    .select('id, name, player_position, jersey_number, photo_path')
    .order('jersey_number', { ascending: true })
  if (error) fail(error)
  return data
}

// Spieler neu anlegen (existing = null) oder ändern.
// values: { name, player_position, jersey_number, file, removePhoto }
export async function savePlayer(existing, values) {
  const { name, player_position, jersey_number, file, removePhoto } = values
  const fields = { name: name.trim(), player_position, jersey_number }
  let id = existing?.id

  // 1) Textdaten speichern
  if (id) {
    // .select('id') liefert die geänderten Zeilen zurück. Ohne Berechtigung meldet die Datenbank
    // sonst keinen Fehler, ändert aber nichts. Deshalb prüfen wir, ob wirklich eine Zeile betroffen war.
    const { data, error } = await supabase.from('players').update(fields).eq('id', id).select('id')
    if (error) fail(error)
    if (!data || data.length === 0) {
      throw new Error('Speichern nicht möglich: Dir fehlt die Berechtigung, oder der Spieler existiert nicht mehr.')
    }
  } else {
    const { data, error } = await supabase.from('players').insert(fields).select('id').single()
    if (error) fail(error)
    id = data.id
  }

  // 2) Profilbild
  const oldPath = existing?.photo_path ?? null

  if (file) {
    try {
      const blob = await resizeImage(file)
      const newPath = `${id}-${Date.now()}.jpg`
      const up = await supabase.storage
        .from(BUCKET)
        .upload(newPath, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false })
      if (up.error) throw up.error

      const { data, error } = await supabase.from('players').update({ photo_path: newPath }).eq('id', id).select('id')
      if (error) throw error
      if (!data || data.length === 0) throw new Error('Das Foto konnte dem Spieler nicht zugeordnet werden.')

      // Altes Bild aufräumen (wenn das misslingt, ist es nicht schlimm)
      if (oldPath) await supabase.storage.from(BUCKET).remove([oldPath])
    } catch (e) {
      throw new Error('Der Spieler wurde gespeichert, aber das Foto nicht: ' + friendlyError(e))
    }
  } else if (removePhoto && oldPath) {
    const { error } = await supabase.from('players').update({ photo_path: null }).eq('id', id)
    if (error) fail(error)
    await supabase.storage.from(BUCKET).remove([oldPath])
  }

  return id
}

export async function deletePlayer(player) {
  const { data, error } = await supabase.from('players').delete().eq('id', player.id).select('id')
  if (error) fail(error)
  if (!data || data.length === 0) {
    throw new Error('Löschen nicht möglich: Dir fehlt die Berechtigung, oder der Spieler existiert nicht mehr.')
  }
  if (player.photo_path) await supabase.storage.from(BUCKET).remove([player.photo_path])
}
