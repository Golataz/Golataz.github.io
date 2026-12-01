-- =====================================================================
-- Alle Lieben Tom – Phase 8: Zeitplan für die automatische EA-Synchronisation (alle 20 Minuten)
-- NICHT einfach ausführen: Erst die zwei Platzhalter unten ersetzen (siehe Anleitung).
-- Voraussetzung: Die Edge Function (bei uns mit der Adresse .../functions/v1/dynamic-task) ist deployt und das Secret CRON_SECRET ist gesetzt.
-- Im Dashboard: Database -> Extensions -> "pg_cron" und "pg_net" einschalten.
-- =====================================================================

-- ersetze  DEIN-PROJEKT  durch deine Projekt-Referenz (steht in der Supabase-URL: https://DEIN-PROJEKT.supabase.co)
-- ersetze  DEIN-GEHEIMES-PASSWORT  durch dasselbe Wert, den du als Secret CRON_SECRET gesetzt hast
select cron.schedule(
  'ea-sync-alle-20-minuten',
  '*/20 * * * *',
  $$
  select net.http_post(
    url     := 'https://DEIN-PROJEKT.supabase.co/functions/v1/dynamic-task',
    headers := '{"Content-Type": "application/json", "x-cron-secret": "DEIN-GEHEIMES-PASSWORT"}'::jsonb,
    body    := '{"action": "sync"}'::jsonb
  );
  $$
);

-- Zeitplan wieder entfernen (falls nötig):
-- select cron.unschedule('ea-sync-alle-20-minuten');
