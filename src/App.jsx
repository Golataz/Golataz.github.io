import { Routes, Route } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import RequireRole from './auth/RequireRole.jsx'
import Home from './pages/Home.jsx'
import Login from './pages/Login.jsx'
import Account from './pages/Account.jsx'
import Admin from './pages/Admin.jsx'
import Squad from './pages/Squad.jsx'
import Lineup from './pages/Lineup.jsx'
import Results from './pages/Results.jsx'
import MatchReport from './pages/MatchReport.jsx'
import MatchEdit from './pages/MatchEdit.jsx'
import Stats from './pages/Stats.jsx'
import PlayerStats from './pages/PlayerStats.jsx'
import TacticsList from './pages/TacticsList.jsx'
import TacticsEditor from './pages/TacticsEditor.jsx'
import Magazine from './pages/Magazine.jsx'
import ArticleView from './pages/ArticleView.jsx'
import ArticleEdit from './pages/ArticleEdit.jsx'
import StatsAdmin from './pages/StatsAdmin.jsx'
import LiveList from './pages/LiveList.jsx'
import LiveBoard from './pages/LiveBoard.jsx'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/kader" element={<Squad />} />
        <Route path="/aufstellung" element={<Lineup />} />
        <Route path="/ergebnisse" element={<Results />} />
        <Route path="/statistik" element={<Stats />} />
        <Route path="/statistik/spieler/:id" element={<PlayerStats />} />
        <Route
          path="/ergebnisse/neu"
          element={
            <RequireRole roles={['admin', 'trainer']}>
              <MatchEdit />
            </RequireRole>
          }
        />
        <Route path="/ergebnisse/:id" element={<MatchReport />} />
        <Route
          path="/ergebnisse/:id/bearbeiten"
          element={
            <RequireRole roles={['admin', 'trainer']}>
              <MatchEdit />
            </RequireRole>
          }
        />
        <Route path="/taktik" element={<TacticsList />} />
        <Route
          path="/taktik/neu"
          element={
            <RequireRole roles={['admin', 'trainer']}>
              <TacticsEditor />
            </RequireRole>
          }
        />
        <Route path="/taktik/vorlage/:tplId" element={<TacticsEditor />} />
        <Route path="/taktik/szenario/:id" element={<TacticsEditor />} />
        <Route
          path="/live"
          element={
            <RequireRole roles={['admin', 'trainer', 'reporter', 'player']}>
              <LiveList />
            </RequireRole>
          }
        />
        <Route
          path="/live/:id"
          element={
            <RequireRole roles={['admin', 'trainer', 'reporter', 'player']}>
              <LiveBoard />
            </RequireRole>
          }
        />
        <Route path="/troete" element={<Magazine />} />
        <Route
          path="/troete/neu"
          element={
            <RequireRole roles={['admin', 'trainer', 'reporter']}>
              <ArticleEdit />
            </RequireRole>
          }
        />
        <Route path="/troete/:id" element={<ArticleView />} />
        <Route
          path="/troete/:id/bearbeiten"
          element={
            <RequireRole roles={['admin', 'trainer', 'reporter']}>
              <ArticleEdit />
            </RequireRole>
          }
        />
        <Route path="/login" element={<Login />} />
        <Route path="/konto" element={<Account />} />
        <Route
          path="/admin/statistik"
          element={
            <RequireRole roles={['admin']}>
              <StatsAdmin />
            </RequireRole>
          }
        />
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
