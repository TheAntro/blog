import astro from 'eslint-plugin-astro'

export default [
  { ignores: ['dist/**', 'node_modules/**'] },

  // Astro recommended flat config (includes astro parser and TS-in-script support)
  ...astro.configs['flat/recommended']
]
