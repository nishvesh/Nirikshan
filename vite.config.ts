import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const ngrokHost = process.env.NGROK_HOST?.trim()
const frontendOnlyPreview = process.env.NGROK_FRONTEND_ONLY === '1'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: ngrokHost ? [ngrokHost] : [],
    proxy: frontendOnlyPreview ? undefined : {
      '/api': 'http://127.0.0.1:3001',
    },
  },
})
