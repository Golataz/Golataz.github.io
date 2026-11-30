import Logo from '../components/Logo.jsx'

export default function Home() {
  return (
    <>
      <section className="hero">
        <Logo size={96} />
        <h1>Alle Lieben Tom</h1>
        <p>EA FC 27 Pro Clubs</p>
      </section>

      <section className="card">
        <h2>Willkommen</h2>
        <p>
          Das ist die neue Vereinsseite. Aktuell sind Registrierung, Login und die Rollenverwaltung fertig.
          Kader, Ergebnisse, Aufstellung, Taktikfeld und die „Tägliche Tröte“ kommen in den nächsten Ausbaustufen.
        </p>
      </section>
    </>
  )
}
