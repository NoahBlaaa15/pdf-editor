import { tryOnScopeDispose } from '@vueuse/core'
import { useGettext } from 'vue3-gettext'
import { AnnotationMode, type AnnotationEditorUIManager, type PDFDocumentProxy } from 'pdfjs-dist'
import { DownloadManager } from 'pdfjs-dist/web/pdf_viewer.mjs'
import {
  triggerDownloadWithFilename,
  useMessages,
  useModals,
  type Action,
  type Message
} from '@opencloud-eu/web-pkg'

const PRINT_DPI = 150
const PRINT_CONTAINER_ID = 'pdf-editor-print-container'
const UNDO_TIMEOUT_SECONDS = 7

export class PdfDownloadManager extends DownloadManager {
  override downloadData(data: Uint8Array, filename: string) {
    const blob = new Blob([data as Uint8Array<ArrayBuffer>], { type: 'application/octet-stream' })
    const blobUrl = URL.createObjectURL(blob)
    triggerDownloadWithFilename(blobUrl, filename)
    URL.revokeObjectURL(blobUrl)
  }

  override openOrDownloadData(data: Uint8Array, filename: string) {
    this.downloadData(data, filename)
    return false
  }
}

export async function downloadPdf(
  doc: PDFDocumentProxy,
  fileName: string,
  downloadManager: PdfDownloadManager,
  beforeDownload: () => void
) {
  beforeDownload()
  const data = doc.annotationStorage.size > 0 ? await doc.saveDocument() : await doc.getData()
  downloadManager.downloadData(data, fileName)
}

export async function printPdf(doc: PDFDocumentProxy, beforePrint: () => void) {
  beforePrint()
  document.getElementById(PRINT_CONTAINER_ID)?.remove()

  const container = document.createElement('div')
  container.id = PRINT_CONTAINER_ID
  container.className = 'pdf-editor'
  const pageStyle = document.createElement('style')

  const cleanup = () => {
    container.querySelectorAll('img').forEach((img) => URL.revokeObjectURL(img.src))
    container.remove()
    pageStyle.remove()
  }

  const canvas = document.createElement('canvas')
  try {
    const storage = doc.annotationStorage.print
    const firstViewport = (await doc.getPage(1)).getViewport({ scale: 1 })
    const isPortrait = firstViewport.width <= firstViewport.height
    pageStyle.textContent = `@page { size: ${firstViewport.width}pt ${firstViewport.height}pt; margin: 0; }`

    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum)
      const { width, height } = page.getViewport({ scale: 1 })
      const rotation = width <= height === isPortrait ? page.rotate : page.rotate - 90
      const viewport = page.getViewport({ scale: PRINT_DPI / 72, rotation })
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)

      await page.render({
        canvas,
        viewport,
        intent: 'print',
        annotationMode: AnnotationMode.ENABLE_STORAGE,
        printAnnotationStorage: storage
      }).promise

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Rendering page failed'))))
      })
      const img = document.createElement('img')
      img.src = URL.createObjectURL(blob)
      await new Promise((resolve, reject) => {
        img.onload = resolve
        img.onerror = reject
      })
      const pageDiv = document.createElement('div')
      pageDiv.className = 'pdf-print-page'
      pageDiv.appendChild(img)
      container.appendChild(pageDiv)
      page.cleanup()
    }

    canvas.width = 0
    canvas.height = 0
    document.head.append(pageStyle)
    document.body.append(container)
    window.addEventListener('afterprint', cleanup, { once: true })
    window.print()
  } catch (e) {
    canvas.width = 0
    canvas.height = 0
    cleanup()
    throw e
  }
}

export function createAltTextManager(onChange: () => void) {
  const { $gettext } = useGettext()
  const { dispatchModal } = useModals()

  return {
    editAltText(
      uiManager: AnnotationEditorUIManager,
      editor: { altTextData?: { altText?: string; decorative?: boolean }; altTextFinish(): void }
    ) {
      uiManager.removeEditListeners()
      let resumed = false
      const resume = () => {
        if (resumed) return
        resumed = true
        uiManager.addEditListeners()
        editor.altTextFinish()
      }

      const current = editor.altTextData?.altText ?? ''
      dispatchModal({
        title: $gettext('Image description'),
        confirmText: $gettext('Save'),
        hasInput: true,
        inputValue: current,
        inputLabel: $gettext('Description (alt text)'),
        onConfirm: (value: string) => {
          const text = value.trim()
          editor.altTextData = { altText: text, decorative: text === '' }
          resume()
          onChange()
        },
        onCancel: resume
      })
    },
    destroy() {}
  }
}

export function createUndoBar(onChange: () => void) {
  const { $gettext, $ngettext } = useGettext()
  const messageStore = useMessages()
  let activeMessage: Message | undefined

  function hide() {
    if (!activeMessage) return
    messageStore.removeMessage(activeMessage)
    activeMessage = undefined
  }

  function show(undo: () => void, data: string | number) {
    hide()
    const count = typeof data === 'number' ? data : 1
    const title =
      count > 1
        ? $ngettext('Annotation removed', '%{count} annotations removed', count, {
            count: String(count)
          })
        : $gettext('Annotation removed')

    const undoAction: Action = {
      name: 'pdf-editor-undo-remove',
      icon: 'arrow-go-back',
      label: () => $gettext('Undo'),
      isVisible: () => true,
      handler: () => {
        undo()
        hide()
        onChange()
      }
    }

    activeMessage = messageStore.showMessage({
      title,
      timeout: UNDO_TIMEOUT_SECONDS,
      actions: [undoAction]
    })
  }

  tryOnScopeDispose(hide)

  return { show, hide, destroy: hide }
}
