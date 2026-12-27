import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function renameAdminHtmlPlugin() {
  return {
    name: 'rename-admin-html',
    closeBundle() {
      const outDir = path.resolve(__dirname, 'dist-admin')
      const srcHtml = path.join(outDir, 'admin.html')
      const destHtml = path.join(outDir, 'index.html')
      if (fs.existsSync(srcHtml)) {
        fs.renameSync(srcHtml, destHtml)
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), renameAdminHtmlPlugin()],
  build: {
    outDir: 'dist-admin',
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(__dirname, 'admin.html'),
    },
  },
})
