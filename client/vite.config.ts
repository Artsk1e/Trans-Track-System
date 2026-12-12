import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, 'VITE_')
  if (mode === 'production' && !env.VITE_API_URL?.trim()) {
    console.warn(
      '\n[WARN] VITE_API_URL is not set for this production build. ' +
        'The app will refuse to fall back to localhost at runtime.\n' +
        'Set VITE_API_URL (e.g. https://api.example.com/api) before deploying.\n'
    )
  }

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
  }
})