import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/moysklad': {
        target: 'https://api.moysklad.ru/api/remap/1.2',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/api\/moysklad/, ''),
        secure: true,
      },
      '/api/bot': {
        target: 'https://api-ct-shopbot.oymoysklad.com',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/api\/bot/, '/api'),
        secure: true,
      }
    }
  }
})
