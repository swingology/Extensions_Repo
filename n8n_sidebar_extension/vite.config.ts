import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import { copyFileSync, mkdirSync } from 'fs'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'copy-manifest',
      writeBundle() {
        // Copy manifest.json to dist
        copyFileSync('manifest.json', 'dist/manifest.json')
        // Copy icons directory to dist
        mkdirSync('dist/icons', { recursive: true })
        copyFileSync('icons/icon-16.png', 'dist/icons/icon-16.png')
        copyFileSync('icons/icon-24.png', 'dist/icons/icon-24.png')
        copyFileSync('icons/icon-32.png', 'dist/icons/icon-32.png')
        copyFileSync('icons/icon-48.png', 'dist/icons/icon-48.png')
        copyFileSync('icons/icon-128.png', 'dist/icons/icon-128.png')
      }
    }
  ],
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      input: {
        sidepanel: resolve(__dirname, 'sidepanel.html'),
        sw: resolve(__dirname, 'src/sw.ts'),
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === 'sw') {
            return 'sw.js'
          }
          return 'assets/[name]-[hash].js'
        },
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]'
      }
    },
    outDir: 'dist',
    emptyOutDir: true
  },
  define: {
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'development')
  }
})