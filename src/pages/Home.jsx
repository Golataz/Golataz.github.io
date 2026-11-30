import { Link } from 'react-router-dom'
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
          Das ist die neue Vereinsseite. Fertig sind Registrierung, Login, die Rollenverwaltung und der Spielerkader.
          Ergebnisse, Aufstellung, Taktikfeld und die „Tägliche Tröte“ kommen in den nächsten Ausbaustufen.
        </p>
        <Link className="btn" to="/kader">Zum Kader</Link>
      </section>
    </>
  )
}
