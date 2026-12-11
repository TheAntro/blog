import astro from 'eslint-plugin-astro'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', '.astro/**'] },

  // Astro recommended flat config (includes astro parser and TS-in-script support)
  ...astro.configs['flat/recommended'],

  // Standalone TS files (plugin v3 only covers TS inside .astro script blocks)
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: ['**/*.ts']
  }))
)
