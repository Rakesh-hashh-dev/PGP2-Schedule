// Builds the admin site (admin.termflow.tech) from the same code as the student
// app, into its own folder. There is no service worker, so admins always get the
// newest version and an admin release never prompts students to update.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const APP_DIR = fileURLToPath(new URL('.', import.meta.url));
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const sha = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7)
  || (() => { try { return execSync('git rev-parse --short HEAD').toString().trim(); } catch { return 'local'; } })();

export default defineConfig({
  root: resolve(APP_DIR, 'admin-site'),
  publicDir: resolve(APP_DIR, 'public'),
  envDir: APP_DIR,
  cacheDir: resolve(APP_DIR, 'node_modules/.vite-admin'),
  define: { __APP_VERSION__: JSON.stringify(`${version}+${sha}`) },
  plugins: [react()],
  server: { port: 5702, strictPort: true, fs: { allow: [APP_DIR] } },
  build: {
    outDir: resolve(APP_DIR, 'dist-admin'),
    emptyOutDir: true,
    target: 'esnext',
  },
});
