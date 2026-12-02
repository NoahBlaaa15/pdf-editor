import { getDocument, GlobalWorkerOptions, PasswordResponses } from 'pdfjs-dist'
import type { PDFDocumentLoadingTask } from 'pdfjs-dist'

function getPdfjsBaseUrl(): string {
  const url = new URL(import.meta.url)
  if (url.protocol === 'file:') {
    return new URL('pdfjs/', document.baseURI).href
  }
  if (import.meta.env.DEV && url.origin !== 'null') {
    return new URL('/pdfjs/', url.origin).href
  }
  return url.pathname.includes('/js/')
    ? new URL('../pdfjs/', url).href
    : new URL('./pdfjs/', url).href
}

const assetBaseUrl = getPdfjsBaseUrl()

export const MIN_SCALE = 0.1
export const MAX_SCALE = 10

export const pdfjsAssetUrls = {
  worker: `${assetBaseUrl}pdf.worker.min.mjs`,
  cMaps: `${assetBaseUrl}cmaps/`,
  standardFonts: `${assetBaseUrl}standard_fonts/`,
  wasm: `${assetBaseUrl}wasm/`,
  images: `${assetBaseUrl}images/`
}

export const highlightColors = [
  { name: 'yellow', value: '#FFFF98', highContrast: '#FFFFCC' },
  { name: 'green', value: '#53FFBC', highContrast: '#53FFBC' },
  { name: 'blue', value: '#80EBFF', highContrast: '#80EBFF' },
  { name: 'pink', value: '#FFCBE6', highContrast: '#F6B8FF' },
  { name: 'red', value: '#FF4F5F', highContrast: '#C50043' }
] as const

export const highlightColorsOption = [
  ...highlightColors.map(({ name, value }) => `${name}=${value}`),
  ...highlightColors.map(({ name, highContrast }) => `${name}_HCM=${highContrast}`)
].join(',')

export type PasswordRequest = {
  isRetry: boolean
  submit: (password: string) => void
  cancel: () => void
}

/** Loads a PDF ArrayBuffer into PDF.js without WebAssembly or form scripts (CSP-safe). */
export function loadPdfDocument(
  data: ArrayBuffer,
  {
    onPasswordRequest,
    password
  }: {
    onPasswordRequest?: (request: PasswordRequest) => void
    password?: string
  } = {}
): PDFDocumentLoadingTask {
  if (!GlobalWorkerOptions.workerSrc) {
    GlobalWorkerOptions.workerSrc = pdfjsAssetUrls.worker
  }

  const loadingTask = getDocument({
    data: new Uint8Array(data),
    password,
    cMapUrl: pdfjsAssetUrls.cMaps,
    cMapPacked: true,
    standardFontDataUrl: pdfjsAssetUrls.standardFonts,
    useWasm: false,
    wasmUrl: pdfjsAssetUrls.wasm,
    enableXfa: true
  })

  if (onPasswordRequest) {
    loadingTask.onPassword = (updatePassword: (pw: string) => void, reason: number) => {
      onPasswordRequest({
        isRetry: reason === PasswordResponses.INCORRECT_PASSWORD,
        submit: updatePassword,
        cancel: () => loadingTask.destroy()
      })
    }
  }

  return loadingTask
}
