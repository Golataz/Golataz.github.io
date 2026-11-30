// Platzhalter-Logo. Sobald ihr ein echtes Logo habt, ersetzen wir diese Datei.
export default function Logo({ size = 44 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Platzhalter-Logo Alle Lieben Tom">
      <path d="M32 3 56 11v20c0 14-10 24-24 30C18 55 8 45 8 31V11z" fill="#22e08a" stroke="#06140e" strokeWidth="2" />
      <text x="32" y="38" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="18" fill="#06140e">
        ALT
      </text>
    </svg>
  )
}
