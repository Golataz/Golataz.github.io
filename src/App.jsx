import { Routes, Route } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import RequireRole from './auth/RequireRole.jsx'
import Home from './pages/Home.jsx'
import Login from './pages/Login.jsx'
import Account from './pages/Account.jsx'
import Admin from './pages/Admin.jsx'
import Squad from './pages/Squad.jsx'
import Lineup from './pages/Lineup.jsx'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/kader" element={<Squad />} />
        <Route path="/aufstellung" element={<Lineup />} />
        <Route path="/login" element={<Login />} />
        <Route path="/konto" element={<Account />} />
        <Route
          path="/admin"
          element={
            <RequireRole roles={['admin']}>
              <Admin />
            </RequireRole>
          }
        />
        <Route path="*" element={<p className="card">Diese Seite gibt es nicht.</p>} />
      </Route>
    </Routes>
  )
}
