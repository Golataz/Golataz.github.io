import { Link } from 'react-router-dom'
import { OwnLogo } from '../components/Crest.jsx'

export default function Home() {
  return (
    <>
      <section className="hero">
        <OwnLogo size={96} />
        <h1>Alle Lieben Tom</h1>
        <p>EA FC 27 Pro Clubs</p>
      </section>

      <section className="card">
        <h2>Willkommen</h2>
        <p>
          Das ist die Vereinsseite von Alle Lieben Tom: Kader, Aufstellung, Ergebnisse, Statistiken, Taktikboard
          und unser Magazin, die „Tägliche Tröte“.
        </p>
        <Link className="btn" to="/troete">Zur Täglichen Tröte</Link>{' '}
        <Link className="btn secondary" to="/kader">Zum Kader</Link>
      </section>
    </>
  )
}
