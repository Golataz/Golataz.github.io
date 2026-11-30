import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base: '/' ist richtig für ein Benutzer-Repository (Golataz.github.io):
// Die Seite liegt direkt unter https://golataz.github.io/ und nicht in einem Unterordner.
export default defineConfig({
  base: '/',
  plugins: [react()],
})
