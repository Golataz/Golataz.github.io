import { createClient } from '@supabase/supabase-js'

// Diese beiden Werte kommen beim Bauen der Seite aus GitHub (Secrets) bzw. aus der lokalen .env-Datei.
// Der "publishable key" ist dafür gedacht, im Browser sichtbar zu sein.
// Geschützt sind die Daten durch die Sicherheitsregeln (RLS) in der Datenbank.
// Der Secret Key / service_role Key darf NIEMALS hier verwendet werden.
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_KEY

export const supabaseConfigured = Boolean(url && key)
export const supabase = supabaseConfigured ? createClient(url, key) : null
