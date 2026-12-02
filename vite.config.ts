import { defineConfig } from '@opencloud-eu/extension-sdk'
import type { Plugin } from 'vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'

function scopePdfjsCss(): Plugin {
  return {
    name: 'scope-pdfjs-css',
    enforce: 'pre',
    transform(code, id) {
      const normalized = id.replace(/\\/g, '/')
      if (
        !normalized.includes('pdfjs-dist/legacy/web/pdf_viewer.css') &&
        !normalized.includes('pdfjs-dist/web/pdf_viewer.css')
      ) {
        return
      }
      // PDF.js reads these from documentElement when placing FreeText editors and selection outlines.
      const rootVariables = ['--outline-width', '--freetext-padding']
        .map((name) => {
          const value = code.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]
          return value ? `${name}: ${value};` : ''
        })
        .filter(Boolean)
        .join(' ')

      return {
        code:
          code.replaceAll(':root', '.pdf-editor') +
          (rootVariables ? `\n:root { ${rootVariables} }\n` : ''),
        map: null
      }
    }
  }
}

export default defineConfig({
  name: 'pdf-editor',
  resolve: {
    alias: [
      { find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' },
      {
        find: /^pdfjs-dist\/web\/pdf_viewer\.mjs$/,
        replacement: 'pdfjs-dist/legacy/web/pdf_viewer.mjs'
      },
      {
        find: /^pdfjs-dist\/web\/pdf_viewer\.css$/,
        replacement: 'pdfjs-dist/legacy/web/pdf_viewer.css'
      }
    ]
  },
  plugins: [
    scopePdfjsCss(),
    ...(process.env.VITEST
      ? []
      : [
          viteStaticCopy({
            targets: [
              {
                src: 'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs',
                dest: 'pdfjs',
                rename: { stripBase: true }
              },
              {
                src: 'node_modules/pdfjs-dist/cmaps/*',
                dest: 'pdfjs/cmaps',
                rename: { stripBase: true }
              },
              {
                src: 'node_modules/pdfjs-dist/standard_fonts/*',
                dest: 'pdfjs/standard_fonts',
                rename: { stripBase: true }
              },
              {
                src: 'node_modules/pdfjs-dist/legacy/web/images/*',
                dest: 'pdfjs/images',
                rename: { stripBase: true }
              },
              {
                src: 'node_modules/pdfjs-dist/wasm/{*_nowasm_fallback.js,LICENSE_*JBIG2,LICENSE_*OPENJPEG}',
                dest: 'pdfjs/wasm',
                rename: { stripBase: true }
              }
            ]
          })
        ])
  ]
})
