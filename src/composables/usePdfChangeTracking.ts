import { nextTick, ref, toValue, unref, watch, type MaybeRefOrGetter } from 'vue'
import { until, useEventListener, useMutationObserver, useTimeoutFn } from '@vueuse/core'
import { AnnotationEditorType, type PDFDocumentProxy } from 'pdfjs-dist'

const FLUSH_DEBOUNCE_MS = 350
const IMAGE_LOAD_TIMEOUT_MS = 30_000

function hashString(value: string) {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < value.length; i++) {
    const char = value.charCodeAt(i)
    h1 = Math.imul(h1 ^ char, 2654435761)
    h2 = Math.imul(h2 ^ char, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

function withoutBitmap(value: unknown) {
  if (!value || typeof value !== 'object' || !('bitmap' in value)) {
    return value
  }
  return { ...value, bitmap: undefined }
}

function getStorageHash(map: Map<string, unknown> | null | undefined) {
  if (!map?.size) {
    return ''
  }
  return [...map]
    .map(([key, value]) => `${key}:${hashString(JSON.stringify(withoutBitmap(value)))}`)
    .sort()
    .join(',')
}

/**
 * Tracks edits in PDF.js annotation storage (annotations and filled form fields)
 * and keeps AppWrapper's `currentContent` and `isDirty` up to date.
 */
export function usePdfChangeTracking({
  pdfDocument,
  root,
  isReadOnly,
  content,
  isDirty,
  editing,
  onChange
}: {
  pdfDocument: MaybeRefOrGetter<PDFDocumentProxy | undefined>
  root: MaybeRefOrGetter<HTMLElement | null>
  isReadOnly: MaybeRefOrGetter<boolean>
  content: MaybeRefOrGetter<ArrayBuffer>
  isDirty: MaybeRefOrGetter<boolean>
  editing: {
    editorMode: MaybeRefOrGetter<number>
    editingStates: MaybeRefOrGetter<{ hasSomethingToUndo: boolean; hasSomethingToRedo: boolean }>
    isDrawing: () => boolean
    hasUnfinishedEdits: () => boolean
    commitEditing: () => void
  }
  onChange: (content: ArrayBuffer) => void
}) {
  const { isDrawing, hasUnfinishedEdits, commitEditing } = editing

  let emittedHash = ''
  let isTracking = false
  let runningFlush: Promise<boolean> | undefined
  let hasChangeMarker = false
  let latestContent: ArrayBuffer | undefined
  let hashedContent: ArrayBuffer | undefined
  let saved: { hash: string; content: ArrayBuffer } | undefined
  const isImageDecoding = ref(false)

  function canTrack() {
    return !toValue(isReadOnly)
  }

  function reset() {
    cancelFlushTimer()
    emittedHash = ''
    isTracking = false
    hasChangeMarker = false
    latestContent = undefined
    hashedContent = undefined
    saved = undefined
  }

  function emit(newContent: ArrayBuffer) {
    latestContent = newContent
    onChange(newContent)
  }

  function markChanged() {
    hasChangeMarker = true
    if (!toValue(isDirty)) {
      emit((latestContent ?? toValue(content)).slice(0))
    }
  }

  function startTracking() {
    const doc = toValue(pdfDocument)
    if (isTracking || !doc) {
      return
    }
    const { hash } = readStorage(doc)
    if (hash === undefined) {
      return
    }
    emittedHash = hash
    isTracking = true
    saved = { hash, content: toValue(content) }
    hashedContent = saved.content
  }

  function readStorage(doc: PDFDocumentProxy): {
    hash?: string
    isImageLoading: boolean
    error?: Error
  } {
    try {
      const { map, transfer } = doc.annotationStorage.serializable
      for (const bitmap of transfer ?? []) {
        ;(bitmap as ImageBitmap).close?.()
      }
      const isImageLoading = [...(map?.values() ?? [])].some((value) => {
        const { annotationType, bitmapId, id } = value as Record<string, unknown>
        return annotationType === AnnotationEditorType.STAMP && !id && !bitmapId
      })
      return { hash: isImageLoading ? undefined : getStorageHash(map), isImageLoading }
    } catch (error) {
      if (hasUnfinishedEdits()) {
        return { isImageLoading: false }
      }
      return { isImageLoading: false, error: new Error(String(error), { cause: error }) }
    }
  }

  function getChanges(): {
    hash?: string
    isImageLoading: boolean
    error?: Error
  } {
    const doc = toValue(pdfDocument)
    if (!doc || !isTracking) {
      return { isImageLoading: false }
    }
    const { hash, ...state } = readStorage(doc)
    return { hash: hash === emittedHash ? undefined : hash, ...state }
  }

  function hasPendingChanges() {
    const { hash, error, isImageLoading } = getChanges()
    return hash !== undefined || !!error || isImageLoading
  }

  function takeBackCopy() {
    if (!latestContent || latestContent === hashedContent || hasUnfinishedEdits()) {
      return false
    }
    if (hashedContent) {
      emit(hashedContent)
    }
    return true
  }

  function emitSaved() {
    if (!saved) return
    emittedHash = saved.hash
    hashedContent = saved.content
    emit(saved.content)
  }

  async function waitForImage(doc: PDFDocumentProxy) {
    await until(isImageDecoding).toBe(false, { timeout: IMAGE_LOAD_TIMEOUT_MS })
    return !unref(isImageDecoding) && doc === toValue(pdfDocument)
  }

  async function writeChanges(): Promise<boolean> {
    const doc = toValue(pdfDocument)
    if (!doc) return false

    const { hash, isImageLoading, error } = getChanges()
    if (error) {
      markChanged()
      throw error
    }
    if (isImageLoading) {
      if (!unref(isImageDecoding) || !(await waitForImage(doc))) {
        startFlushTimer()
        return false
      }
      return writeChanges()
    }
    if (hash === undefined) {
      return takeBackCopy()
    }
    if (hash === saved?.hash) {
      emitSaved()
      return true
    }

    const bytes = hash ? await doc.saveDocument() : await doc.getData()
    if (doc !== toValue(pdfDocument)) {
      return false
    }
    emittedHash = hash
    const isWholeBuffer = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    hashedContent = isWholeBuffer ? (bytes.buffer as ArrayBuffer) : bytes.slice().buffer
    emit(hashedContent)

    if (readStorage(doc).hash !== emittedHash) {
      hasChangeMarker = true
    }
    return true
  }

  async function flush(): Promise<boolean> {
    cancelFlushTimer()
    while (runningFlush) {
      await runningFlush.catch(() => {})
    }
    runningFlush = writeChanges().finally(() => {
      runningFlush = undefined
    })
    return runningFlush
  }

  const { start: startFlushTimer, stop: cancelFlushTimer } = useTimeoutFn(
    () => {
      if (!canTrack() || !isTracking || runningFlush) {
        if (runningFlush) startFlushTimer()
        return
      }
      if (!hasUnfinishedEdits()) {
        void flush().catch(() => {})
      }
    },
    FLUSH_DEBOUNCE_MS,
    { immediate: false }
  )

  function scheduleCheck() {
    if (!canTrack()) return
    startTracking()
    if (!toValue(isDirty) && hasPendingChanges()) {
      markChanged()
    }
    startFlushTimer()
  }

  useEventListener(root, ['pointerdown', 'keydown', 'beforeinput', 'drop'], () => startTracking(), {
    capture: true
  })
  useEventListener(
    root,
    'focusin',
    (event: FocusEvent) => {
      if ((event.target as Element).matches?.('input, textarea, select, [contenteditable]')) {
        startTracking()
      }
    },
    { capture: true }
  )
  useEventListener(root, ['pointerup', 'keyup', 'change'], () => scheduleCheck())
  useEventListener(root, 'input', () => {
    scheduleCheck()
    if (canTrack() && isTracking && hasUnfinishedEdits()) {
      markChanged()
    }
  })

  useMutationObserver(
    root,
    (mutations) => {
      if (!mutations.some(({ target }) => (target as Element).matches('.annotationEditorLayer'))) {
        return
      }
      const isDecoding = !!toValue(root)?.querySelector('.annotationEditorLayer.waiting')
      if (isDecoding !== unref(isImageDecoding)) {
        isImageDecoding.value = isDecoding
        scheduleCheck()
      }
    },
    { subtree: true, attributes: true, attributeFilter: ['class'] }
  )

  const { start: checkDrawing } = useTimeoutFn(
    () => {
      if (canTrack() && isTracking && isDrawing()) {
        markChanged()
      }
    },
    0,
    { immediate: false }
  )
  useEventListener(root, ['pointerdown', 'pointerup'], () => checkDrawing())

  watch(() => [toValue(editing.editorMode), toValue(editing.editingStates)], scheduleCheck)

  async function flushContent() {
    if (toValue(isReadOnly)) return
    startTracking()
    commitEditing()
    hasChangeMarker = false
    await flush()
  }

  async function afterSave(savedContent?: unknown) {
    await nextTick()
    if (!isTracking) return

    const changes = getChanges()
    const hasNewerChanges =
      hasChangeMarker || changes.hash !== undefined || changes.isImageLoading || !!changes.error

    if (
      !hasNewerChanges &&
      savedContent instanceof ArrayBuffer &&
      savedContent !== toValue(content)
    ) {
      latestContent = savedContent
      hashedContent = savedContent
      emit(savedContent)
      await nextTick()
    }

    if (toValue(isDirty)) {
      return
    }
    saved = { hash: emittedHash, content: toValue(content) }
    hashedContent = saved.content
    if (hasChangeMarker) {
      markChanged()
    }
  }

  return {
    scheduleCheck,
    flush,
    reset,
    flushContent,
    afterSave
  }
}
