import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import wasm from "vite-plugin-wasm";
import topLevelAwait from "vite-plugin-top-level-await";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    wasm(),
    topLevelAwait()
  ],
  optimizeDeps: {
    // This prevents Vite from trying to pre-bundle the WASM-heavy SDK
    // which can sometimes lead to initialization race conditions.
    exclude: ['@zama-fhe/relayer-sdk']
  },
  build: {
    target: 'esnext' // Required for Top-Level Await
  },
  server: {
    headers: {
      "Cross-Origin-Opener-Policy":   "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
  }
})