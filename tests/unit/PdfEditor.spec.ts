import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mock } from 'vitest-mock-extended'
import { AnnotationEditorType } from 'pdfjs-dist'
import { OcSwitch } from '@opencloud-eu/design-system/components'
import type { Resource } from '@opencloud-eu/web-client'
import type { FileContext } from '@opencloud-eu/web-pkg'
import { defaultPlugins, mount } from '@opencloud-eu/web-test-helpers'
import PdfEditor from '../../src/components/PdfEditor.vue'

const { saveDocumentMock, mockDoc, storageMap, listeners, viewerInstances } = vi.hoisted(() => {
  const saveDocumentMock = vi.fn().mockResolvedValue(new Uint8Array([37, 80, 68, 70]))
  const listeners = new Map<string, Array<(payload?: unknown) => void>>()
  const storageMap = new Map<string, unknown>()
  const viewerInstances: unknown[] = []

  const mockDoc = {
    numPages: 2,
    isPureXfa: false,
    annotationStorage: {
      get size() {
        return storageMap.size
      },
      get serializable() {
        return { map: storageMap, transfer: [] as unknown[] }
      }
    },
    saveDocument: saveDocumentMock,
    getData: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]))
  }

  return { saveDocumentMock, mockDoc, storageMap, listeners, viewerInstances }
})

vi.mock('pdfjs-dist/web/pdf_viewer.css?inline', () => ({ default: '' }))
vi.mock('../../src/styles/pdfjs-integration.css?inline', () => ({ default: '' }))
vi.mock('../../src/helpers/pdfjs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/helpers/pdfjs')>()),
  loadPdfDocument: vi.fn(() => ({
    promise: Promise.resolve(mockDoc),
    destroy: vi.fn(),
    onPassword: null
  }))
}))
vi.mock('pdfjs-dist/web/pdf_viewer.mjs', () => {
  class EventBus {
    on(name: string, fn: (payload?: unknown) => void) {
      const list = listeners.get(name) ?? []
      list.push(fn)
      listeners.set(name, list)
    }
    dispatch(name: string, payload?: unknown) {
      for (const fn of listeners.get(name) ?? []) fn(payload)
    }
  }
  class PDFViewer {
    pagesCount = 2
    currentPageNumber = 1
    currentScaleValue = 'auto'
    pagesRotation = 0
    viewer = document.createElement('div')
    setDocument = vi.fn()

    constructor() {
      viewerInstances.push(this)
    }
  }
  return {
    EventBus,
    FindState: { NOT_FOUND: 1 },
    LinkTarget: { BLANK: 2 },
    PDFLinkService: class {
      setViewer = vi.fn()
      setDocument = vi.fn()
    },
    PDFFindController: class {},
    PDFViewer,
    DownloadManager: class {}
  }
})

describe('PdfEditor', () => {
  beforeEach(() => {
    listeners.clear()
    storageMap.clear()
    viewerInstances.length = 0
    saveDocumentMock.mockClear()
  })

  it('commits edits, emits updated PDF bytes, and invokes onSaveAction when clicking Save or pressing Ctrl+S', async () => {
    const onSaveAction = vi.fn().mockResolvedValue(undefined)
    const initial = new Uint8Array([1, 2, 3]).buffer

    const wrapper = mount(PdfEditor, {
      props: {
        resource: mock<Resource>({ id: 'pdf-1', name: 'doc.pdf' }),
        currentContent: initial,
        isReadOnly: false,
        isDirty: false,
        currentFileContext: mock<FileContext>(),
        onSaveAction
      },
      global: {
        plugins: [...defaultPlugins()],
        stubs: {
          OcDrop: { template: '<div><slot /></div>' },
          OcIcon: true,
          OcLoader: true,
          NoContentMessage: true
        }
      }
    })

    await flushPromises()
    await nextTick()

    const saveBtn = wrapper.find('#pdf-editor-save')
    expect(saveBtn.exists()).toBe(true)
    expect(saveBtn.attributes('disabled')).toBeDefined()

    wrapper.element.dispatchEvent(new Event('pointerdown'))
    storageMap.set('ann-1', { value: 'edited' })
    wrapper.element.dispatchEvent(new Event('pointerup'))
    await wrapper.setProps({ isDirty: true })

    expect(saveBtn.attributes('disabled')).toBeUndefined()

    await saveBtn.trigger('click')
    await flushPromises()

    expect(saveDocumentMock).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('update:currentContent')).toBeTruthy()
    expect(onSaveAction).toHaveBeenCalledTimes(1)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }))
    await flushPromises()
    expect(onSaveAction).toHaveBeenCalledTimes(2)
  })

  it('switches to Draw for pen input and ignores touch strokes in Pencil-only mode', async () => {
    const wrapper = mount(PdfEditor, {
      props: {
        resource: mock<Resource>({ id: 'pdf-1', name: 'doc.pdf' }),
        currentContent: new Uint8Array([1, 2, 3]).buffer,
        isReadOnly: false,
        isDirty: false,
        currentFileContext: mock<FileContext>(),
        onSaveAction: vi.fn()
      },
      global: {
        plugins: [...defaultPlugins()],
        stubs: {
          OcDrop: { template: '<div><slot /></div>' },
          OcIcon: true,
          OcLoader: true,
          NoContentMessage: true
        }
      }
    })
    await flushPromises()

    const page = document.createElement('div')
    page.className = 'page'
    const inkCanvas = document.createElement('div')
    inkCanvas.className = 'inkEditorCanvas'
    page.append(inkCanvas)
    wrapper.find('.pdf-editor-viewer-container').element.append(page)

    const penDown = new Event('pointerdown', { bubbles: true })
    Object.defineProperty(penDown, 'pointerType', { value: 'pen' })
    page.dispatchEvent(penDown)
    expect(
      (viewerInstances[0] as { annotationEditorMode?: unknown }).annotationEditorMode
    ).toEqual({ mode: AnnotationEditorType.INK })

    for (const listener of listeners.get('annotationeditormodechanged') ?? []) {
      listener({ mode: AnnotationEditorType.INK })
    }
    await nextTick()

    let touchEvents = 0
    inkCanvas.addEventListener('pointerdown', () => {
      touchEvents++
    })
    const touchDown = new Event('pointerdown', { bubbles: true })
    Object.defineProperty(touchDown, 'pointerType', { value: 'touch' })
    inkCanvas.dispatchEvent(touchDown)
    expect(touchEvents).toBe(1)

    const pencilOnly = wrapper.findAllComponents(OcSwitch).at(-1)!
    await pencilOnly.vm.$emit('update:checked', true)
    expect(wrapper.find('.pdf-editor').classes()).toContain('pdf-editor-pencil-only')

    const ignoredTouchDown = new Event('pointerdown', { bubbles: true })
    Object.defineProperty(ignoredTouchDown, 'pointerType', { value: 'touch' })
    inkCanvas.dispatchEvent(ignoredTouchDown)

    expect(touchEvents).toBe(1)
  })
})
