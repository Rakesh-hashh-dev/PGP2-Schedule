import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores([
    'dist',
    'dist-admin',
    'dev-dist',
    '**/dev-dist',
    'backups',
    '.local',
    '.tmp-v2-navigation-build',
  ]),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: {
        ...globals.browser,
        __APP_VERSION__: 'readonly', // injected by Vite `define`
      },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      // Empty catch = intentional "best effort" (localStorage, cache, etc.)
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['error', {
        caughtErrors: 'none',
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        destructuredArrayIgnorePattern: '^_',
      }],
      // Advisory for the React Compiler, which this project does not enable —
      // manual useMemo is our only memoization, so keeping it is correct.
      'react-hooks/preserve-manual-memoization': 'off',
      // Also React Compiler advisories. The legacy "reset state when X changes"
      // effects in App.jsx / the sync hooks are intentional and working; they
      // only surfaced once App.jsx became analyzable. Kept visible as warnings
      // so new code avoids them; refactor alongside the App.jsx hook split.
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/refs': 'warn',
    },
  },
  {
    // Entry point — has no exports by design; fast refresh never applies here
    files: ['src/main.jsx', 'src/admin/main.jsx', 'admin-site/main.jsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  {
    // Build config runs under Node, not the browser
    files: ['vite.config.js', 'vite.admin.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
])
