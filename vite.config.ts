import { defineConfig } from 'vite';

const fassung = Date.now().toString(36);

export default defineConfig({
  base: './',
  define: { __FASSUNG__: JSON.stringify(fassung) },
  plugins: [{
    // Daran erkennt eine alte Seite im Zwischenspeicher, dass es eine neue gibt (src/fassung.ts).
    name: 'fassung',
    apply: 'build',
    generateBundle() { this.emitFile({ type: 'asset', fileName: 'fassung.json', source: JSON.stringify({ fassung }) }); },
  }],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
