import { ref } from 'vue'
import { AnnotationEditorType, type PDFDocumentProxy } from 'pdfjs-dist'
import { getComposableWrapper } from '@opencloud-eu/web-test-helpers'
import { usePdfChangeTracking } from '../../src/composables/usePdfChangeTracking'

function setupTracking() {
  const initialBuffer = new Uint8Array([1, 2, 3]).buffer
  const savedBytes = new Uint8Array([9, 8, 7, 6])
  const storageMap = new Map<string, unknown>()
  const content = ref<ArrayBuffer>(initialBuffer)
  const persistedContent = ref<ArrayBuffer>(initialBuffer)
  const isDirty = ref(false)
  const root = document.createElement('div')
  const commitEditing = vi.fn()
  const saveDocument = vi.fn().mockResolvedValue(savedBytes)
  const getData = vi.fn().mockResolvedValue(new Uint8Array(initialBuffer))

  const doc = {
    annotationStorage: {
      get serializable() {
        return { map: storageMap, transfer: [] as unknown[] }
      }
    },
    saveDocument,
    getData
  } as unknown as PDFDocumentProxy

  let tracking!: ReturnType<typeof usePdfChangeTracking>
  getComposableWrapper(() => {
    tracking = usePdfChangeTracking({
      pdfDocument: doc,
      root,
      isReadOnly: false,
      content,
      isDirty,
      editing: {
        editorMode: AnnotationEditorType.NONE,
        editingStates: { hasSomethingToUndo: false, hasSomethingToRedo: false },
        isDrawing: () => false,
        hasUnfinishedEdits: () => false,
        commitEditing
      },
      onChange: (next) => {
        content.value = next
        isDirty.value = next !== persistedContent.value
      }
    })
  })

  return {
    root,
    storageMap,
    content,
    persistedContent,
    isDirty,
    commitEditing,
    saveDocument,
    tracking,
    initialBuffer
  }
}

describe('usePdfChangeTracking', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('marks dirty on edit, flushes serialized bytes, and restores original buffer when undone', async () => {
    vi.useFakeTimers()
    const { root, storageMap, content, isDirty, saveDocument, tracking, initialBuffer } =
      setupTracking()

    root.dispatchEvent(new Event('pointerdown'))
    storageMap.set('ann-1', { value: 'hello' })
    root.dispatchEvent(new Event('pointerup'))

    expect(isDirty.value).toBe(true)
    expect(saveDocument).not.toHaveBeenCalled()

    await vi.runAllTimersAsync()
    expect(saveDocument).toHaveBeenCalledTimes(1)
    expect(new Uint8Array(content.value)).toEqual(new Uint8Array([9, 8, 7, 6]))

    storageMap.clear()
    root.dispatchEvent(new Event('pointerup'))
    await vi.runAllTimersAsync()

    expect(content.value).toBe(initialBuffer)
    expect(isDirty.value).toBe(false)
    tracking.reset()
  })

  it('commits active edits on flushContent and records new baseline on afterSave', async () => {
    const {
      root,
      storageMap,
      content,
      persistedContent,
      isDirty,
      commitEditing,
      saveDocument,
      tracking
    } = setupTracking()

    root.dispatchEvent(new Event('pointerdown'))
    storageMap.set('ann-1', { value: 'note' })

    await tracking.flushContent()
    expect(commitEditing).toHaveBeenCalledOnce()
    expect(saveDocument).toHaveBeenCalledOnce()
    expect(isDirty.value).toBe(true)

    const savedBuffer = content.value.slice(0)
    persistedContent.value = savedBuffer
    await tracking.afterSave(savedBuffer)

    const savedRef = content.value
    expect(content.value).toBe(savedBuffer)
    expect(isDirty.value).toBe(false)
    await tracking.flushContent()
    expect(content.value).toBe(savedRef)
    expect(saveDocument).toHaveBeenCalledTimes(1)
  })
})
