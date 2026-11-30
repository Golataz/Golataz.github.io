import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App.jsx'
import { AuthProvider } from './auth/AuthContext.jsx'
import './styles/global.css'

// HashRouter: Adressen sehen aus wie /#/login. Das funktioniert auf GitHub Pages
// auch nach dem Neuladen der Seite, ohne dass wir einen Server konfigurieren müssen.
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HashRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </HashRouter>
  </React.StrictMode>
)
