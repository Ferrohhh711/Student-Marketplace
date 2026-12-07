import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In development the React app runs on :5173 and forwards API calls, photos and the
// live connection to the Express server on :5050. To the browser it's all one site,
// so the secure session cookie just works.
const API = 'http://localhost:5050'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': API,
      '/uploads': API,
      '/socket.io': { target: API, ws: true },
    },
  },
})
