<template>
  <div
    ref="root"
    class="pdf-editor ext:flex ext:size-full ext:flex-col"
    :class="{ 'pdf-editor-pencil-only': pencilOnly }"
  >
    <pdf-toolbar
      v-if="pdfDocument"
      :page-number="pageNumber"
      :pages-count="pagesCount"
      :scale-value="scaleValue"
      :scale="scale"
      :editor-mode="editorMode"
      :editing-states="editingStates"
      :editor-params="editorParams"
      :can-annotate="canAnnotate"
      :are-tools-disabled="!uiManager"
      :is-read-only="isReadOnly"
      :is-dirty="isDirty"
      :is-saving="isSaving"
      :just-saved="justSaved"
      :is-printing="isPrinting"
      :is-find-bar-open="isFindBarOpen"
      :pencil-only="pencilOnly"
      @previous-page="previousPage"
      @next-page="nextPage"
      @go-to-page="goToPage"
      @zoom-in="zoomIn"
      @zoom-out="zoomOut"
      @set-scale="setScale"
      @rotate="rotate"
      @toggle-find-bar="toggleFindBar"
      @undo="undo"
      @redo="redo"
      @select-tool="selectTool"
      @open-tool-settings="finishDrawings"
      @update-param="updateEditorSetting"
      @add-image="addImage"
      @print="handlePrint"
      @download="handleDownload"
      @save="saveToCloud"
      @update:pencil-only="pencilOnly = $event"
    />

    <div class="ext:relative ext:min-h-0 ext:flex-1 ext:bg-role-surface-container">
      <div
        ref="viewerContainer"
        tabindex="-1"
        class="pdf-editor-viewer-container ext:absolute ext:inset-0 ext:isolate ext:overflow-auto ext:overscroll-contain"
      >
        <div class="pdfViewer ext:text-black" />
        <div ref="viewerAlert" class="ext:sr-only" role="alert" aria-live="assertive" />
      </div>

      <pdf-find-bar
        v-if="isFindBarOpen"
        ref="findBar"
        v-model:query="findQuery"
        v-model:options="findOptions"
        class="ext:absolute ext:top-2 ext:left-4 ext:z-30 ext:max-w-[calc(100%-2rem)]"
        :find-result="findResult"
        @find="find"
        @close="closeFindBar"
      />

      <div
        v-if="isLoading"
        class="ext:absolute ext:inset-0 ext:z-20 ext:flex ext:items-center ext:justify-center ext:bg-role-surface/80"
      >
        <oc-loader :aria-label="$gettext('Loading PDF…')" />
      </div>

      <no-content-message
        v-else-if="loadError"
        class="ext:absolute ext:inset-0 ext:p-4"
        icon="file-damage"
        icon-fill-type="line"
        role="alert"
      >
        <template #message>
          <span v-text="$gettext('The PDF file could not be opened')" />
        </template>
      </no-content-message>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  toRef,
  unref,
  useTemplateRef
} from 'vue'
import { until, useEventListener, useResizeObserver, useStyleTag, useTimeoutFn } from '@vueuse/core'
import { useGettext } from 'vue3-gettext'
import type { Resource } from '@opencloud-eu/web-client'
import {
  NoContentMessage,
  useAppNavigation,
  useMessages,
  useRouter,
  type FileContext
} from '@opencloud-eu/web-pkg'
import {
  AnnotationEditorParamsType,
  AnnotationEditorType,
  AnnotationMode,
  type AnnotationEditorUIManager
} from 'pdfjs-dist'
import {
  EventBus,
  FindState,
  LinkTarget,
  PDFFindController,
  PDFLinkService,
  PDFViewer
} from 'pdfjs-dist/web/pdf_viewer.mjs'
import pdfViewerCss from 'pdfjs-dist/web/pdf_viewer.css?inline'
import pdfjsIntegrationCss from '../styles/pdfjs-integration.css?inline'
import '../styles/print.css'
import { highlightColorsOption, MAX_SCALE, MIN_SCALE, pdfjsAssetUrls } from '../helpers/pdfjs'
import {
  createAltTextManager,
  createUndoBar,
  downloadPdf,
  PdfDownloadManager,
  printPdf
} from '../helpers/pdfActions'
import { usePdfDocument } from '../composables/usePdfDocument'
import { usePdfChangeTracking } from '../composables/usePdfChangeTracking'
import PdfToolbar from './PdfToolbar.vue'
import PdfFindBar, { type FindOptions, type FindResult, type FindType } from './PdfFindBar.vue'

const PRESET_SCALE_VALUES = ['auto', 'page-fit', 'page-width']

const { resource, currentContent, isReadOnly, isDirty, currentFileContext, onSaveAction } =
  defineProps<{
    resource: Resource
    currentContent: ArrayBuffer
    isReadOnly: boolean
    isDirty: boolean
    currentFileContext: FileContext
    onSaveAction: () => Promise<void>
  }>()

const emit = defineEmits<{
  'update:currentContent': [content: ArrayBuffer]
  'register:onSaveCallback': [callback: (savedContent?: unknown) => Promise<void>]
  'register:onFlushContentCallback': [callback: () => Promise<void>]
}>()

const { $gettext } = useGettext()
const { showErrorMessage } = useMessages()

useStyleTag(`${pdfViewerCss}\n${pdfjsIntegrationCss}`, { id: 'pdf-editor-pdfjs-styles' })

const root = useTemplateRef<HTMLDivElement>('root')
const viewerContainer = useTemplateRef<HTMLDivElement>('viewerContainer')
const viewerAlert = useTemplateRef<HTMLDivElement>('viewerAlert')
const findBar = useTemplateRef<InstanceType<typeof PdfFindBar>>('findBar')

const eventBus = new EventBus()
const downloadManager = new PdfDownloadManager()
const linkService = new PDFLinkService({ eventBus, externalLinkTarget: LinkTarget.BLANK })
const findController = new PDFFindController({ eventBus, linkService })

const viewer = shallowRef<PDFViewer>()
const uiManager = shallowRef<AnnotationEditorUIManager>()
const editorMode = ref<number>(AnnotationEditorType.NONE)
const editingStates = ref({ hasSomethingToUndo: false, hasSomethingToRedo: false })
const editorParams = shallowRef<Map<number, unknown>>(new Map())

const pagesCount = ref(0)
const pageNumber = ref(1)
const scaleValue = ref('auto')
const scale = ref(1)

const isSaving = ref(false)
const justSaved = ref(false)
const isPrinting = ref(false)
const pencilOnly = ref(false)

const isFindBarOpen = ref(false)
const findQuery = ref('')
const findOptions = ref<FindOptions>({ highlightAll: false, caseSensitive: false })
const findResult = ref<FindResult>({ current: 0, total: 0, notFound: false })
let isClosingFind = false

const { start: startJustSavedTimer, stop: stopJustSavedTimer } = useTimeoutFn(
  () => {
    justSaved.value = false
  },
  2500,
  { immediate: false }
)

const { closeApp } = useAppNavigation({
  router: useRouter(),
  currentFileContext: toRef(() => currentFileContext)
})

const altTextManager = createAltTextManager(() => scheduleCheck())
const editorUndoBar = createUndoBar(() => scheduleCheck())

eventBus.on('annotationeditoruimanager', (evt: { uiManager: AnnotationEditorUIManager }) => {
  uiManager.value = evt.uiManager
})
eventBus.on('switchannotationeditormode', (opts: { mode: number }) => {
  if (unref(uiManager) && unref(viewer)) {
    unref(viewer)!.annotationEditorMode = opts
  }
})
eventBus.on('showannotationeditorui', ({ mode }: { mode: number }) => {
  if (unref(uiManager) && unref(viewer)) {
    unref(viewer)!.annotationEditorMode = { mode }
  }
})
eventBus.on('annotationeditormodechanged', ({ mode }: { mode: number }) => {
  editorMode.value = mode
})
eventBus.on(
  'editingstateschanged',
  ({ details }: { details: Partial<typeof editingStates.value> }) => {
    editingStates.value = { ...unref(editingStates), ...details }
  }
)
eventBus.on('annotationeditorparamschanged', ({ details }: { details: [number, unknown][] }) => {
  editorParams.value = new Map([...unref(editorParams), ...details])
})

eventBus.on('pagesinit', () => {
  const pdfViewer = unref(viewer)
  if (!pdfViewer) return
  pagesCount.value = pdfViewer.pagesCount
  pdfViewer.currentScaleValue = unref(scaleValue)
  pageNumber.value = pdfViewer.currentPageNumber
})
eventBus.on('pagesloaded', () => {
  const value = unref(scaleValue)
  if (PRESET_SCALE_VALUES.includes(value) && unref(viewer)) {
    unref(viewer)!.currentScaleValue = value
  }
})
eventBus.on('pagechanging', ({ pageNumber: page }: { pageNumber: number }) => {
  pageNumber.value = page
})
eventBus.on('scalechanging', (evt: { scale: number; presetValue?: string }) => {
  scaleValue.value = evt.presetValue || String(evt.scale)
  scale.value = evt.scale
})

eventBus.on(
  'updatefindmatchescount',
  ({ matchesCount }: { matchesCount: { current: number; total: number } }) => {
    findResult.value = { ...unref(findResult), ...matchesCount }
  }
)
eventBus.on(
  'updatefindcontrolstate',
  ({
    state,
    matchesCount
  }: {
    state: number
    matchesCount: { current: number; total: number }
  }) => {
    if (isClosingFind) {
      isClosingFind = false
      return
    }
    findResult.value = { ...matchesCount, notFound: state === FindState.NOT_FOUND }
  }
)
eventBus.on('namedaction', ({ action }: { action: string }) => {
  if (action === 'Print') void handlePrint()
  if (action === 'SaveAs') void handleDownload()
  if (action === 'Find') openFindBar()
})

function finishDrawings() {
  const manager = unref(uiManager)
  const pdfViewer = unref(viewer)
  for (let i = 0; i < (pdfViewer?.pagesCount ?? 0); i++) {
    manager?.getLayer(i)?.commitOrRemove()
  }
}

function commitEditing() {
  unref(uiManager)?.commitOrRemove()
  finishDrawings()
}

function isDrawing() {
  const pdfViewer = unref(viewer)
  return !!pdfViewer?.viewer.classList.contains('noUserSelect') && !unref(uiManager)?.hasSelection
}

function hasUnfinishedEdits() {
  return isDrawing() || !!unref(uiManager)?.getActive()
}

function createViewer() {
  const container = unref(viewerContainer)
  if (!container) return
  const extraOptions: object = {
    viewerAlert: unref(viewerAlert),
    altTextManager,
    editorUndoBar,
    enableHighlightFloatingButton: !isReadOnly
  }
  const pdfViewer = new PDFViewer({
    container,
    eventBus,
    linkService,
    findController,
    downloadManager,
    imageResourcesPath: pdfjsAssetUrls.images,
    annotationEditorHighlightColors: highlightColorsOption,
    imagesRightClickMinSize: 16,
    annotationMode: AnnotationMode.ENABLE_FORMS,
    annotationEditorMode: isReadOnly ? AnnotationEditorType.DISABLE : AnnotationEditorType.NONE,
    ...extraOptions
  })
  linkService.setViewer(pdfViewer)
  viewer.value = pdfViewer
}

const { pdfDocument, isLoading, loadError, load } = usePdfDocument({
  onLoaded(doc) {
    resetChangeTracking()
    if (!unref(viewer)) {
      createViewer()
    }
    uiManager.value = undefined
    editorMode.value = AnnotationEditorType.NONE
    editingStates.value = { hasSomethingToUndo: false, hasSomethingToRedo: false }
    editorParams.value = new Map()
    pagesCount.value = 0
    unref(viewer)?.setDocument(doc)
    linkService.setDocument(doc, null)
  },
  onPasswordCancelled: () => {
    if (!unref(pdfDocument)) {
      closeApp()
    }
  }
})

const canAnnotate = computed(() => !isReadOnly && !unref(pdfDocument)?.isPureXfa)

const {
  scheduleCheck,
  reset: resetChangeTracking,
  flushContent,
  afterSave
} = usePdfChangeTracking({
  pdfDocument,
  root,
  isReadOnly: () => isReadOnly,
  isDirty: () => isDirty,
  content: () => currentContent,
  editing: {
    editorMode,
    editingStates,
    isDrawing,
    hasUnfinishedEdits,
    commitEditing
  },
  onChange: (content) => {
    stopJustSavedTimer()
    justSaved.value = false
    emit('update:currentContent', content)
  }
})

emit('register:onFlushContentCallback', flushContent)
emit('register:onSaveCallback', afterSave)

async function saveToCloud() {
  if (isReadOnly || unref(isSaving)) return
  stopJustSavedTimer()
  justSaved.value = false
  isSaving.value = true
  try {
    await flushContent()
    await nextTick()
    if (!isDirty) {
      justSaved.value = true
      startJustSavedTimer()
      return
    }
    await onSaveAction()
    if (!isDirty) {
      justSaved.value = true
      startJustSavedTimer()
    }
  } catch (e) {
    console.error(e)
  } finally {
    isSaving.value = false
  }
}

async function ensureEditorMode(mode: number) {
  if (!unref(uiManager) || !unref(viewer) || unref(editorMode) === mode) return
  unref(viewer)!.annotationEditorMode = { mode }
  await until(editorMode).toBe(mode, { timeout: 1000 })
}

function selectTool(mode: number) {
  if (!unref(uiManager) || !unref(viewer)) return
  unref(viewer)!.annotationEditorMode = {
    mode: unref(editorMode) === mode ? AnnotationEditorType.NONE : mode
  }
}

async function updateEditorSetting(mode: number, type: number, value: unknown) {
  await ensureEditorMode(mode)
  if (unref(editorMode) !== mode) return
  finishDrawings()
  editorParams.value = new Map([...unref(editorParams), [type, value]])
  eventBus.dispatch('switchannotationeditorparams', { source: null, type, value })
}

async function addImage() {
  await ensureEditorMode(AnnotationEditorType.STAMP)
  if (unref(editorMode) === AnnotationEditorType.STAMP) {
    eventBus.dispatch('switchannotationeditorparams', {
      source: null,
      type: AnnotationEditorParamsType.CREATE,
      value: null
    })
  }
}

function undo() {
  finishDrawings()
  eventBus.dispatch('editingaction', { source: null, name: 'undo' })
}

function redo() {
  eventBus.dispatch('editingaction', { source: null, name: 'redo' })
}

function previousPage() {
  unref(viewer)?.previousPage()
}

function nextPage() {
  unref(viewer)?.nextPage()
}

function goToPage(page: number) {
  if (unref(viewer) && page >= 1 && page <= unref(pagesCount)) {
    unref(viewer)!.currentPageNumber = page
  }
}

function setScale(value: string) {
  if (unref(viewer)) {
    unref(viewer)!.currentScaleValue = value
  }
}

function zoomIn() {
  if (unref(scale) < MAX_SCALE) {
    unref(viewer)?.increaseScale()
  }
}

function zoomOut() {
  if (unref(scale) > MIN_SCALE) {
    unref(viewer)?.decreaseScale()
  }
}

function rotate(delta: 90 | -90) {
  const pdfViewer = unref(viewer)
  if (!pdfViewer) return
  pdfViewer.pagesRotation = (pdfViewer.pagesRotation + delta + 360) % 360
}

function find({
  type = '',
  findPrevious = false
}: { type?: FindType; findPrevious?: boolean } = {}) {
  isClosingFind = false
  eventBus.dispatch('find', {
    source: null,
    type,
    query: unref(findQuery),
    findPrevious,
    highlightAll: unref(findOptions).highlightAll,
    caseSensitive: unref(findOptions).caseSensitive,
    entireWord: false,
    matchDiacritics: false
  })
}

function openFindBar() {
  if (unref(isFindBarOpen)) {
    unref(findBar)?.focus()
    return
  }
  isFindBarOpen.value = true
}

function closeFindBar(isEscape = false) {
  isFindBarOpen.value = false
  isClosingFind = true
  eventBus.dispatch('findbarclose', { source: null })
  if (isEscape) {
    unref(viewerContainer)?.focus({ preventScroll: true })
  }
}

function toggleFindBar() {
  if (unref(isFindBarOpen)) closeFindBar()
  else openFindBar()
}

async function handleDownload() {
  const doc = unref(pdfDocument)
  if (!doc) return
  try {
    await downloadPdf(doc, resource.name, downloadManager, commitEditing)
  } catch (e) {
    console.error(e)
    showErrorMessage({ title: $gettext('Download failed'), errors: [e as Error] })
  }
}

async function handlePrint() {
  const doc = unref(pdfDocument)
  if (!doc || unref(isPrinting)) return
  isPrinting.value = true
  try {
    await printPdf(doc, commitEditing)
  } catch (e) {
    console.error(e)
    showErrorMessage({ title: $gettext('Printing failed'), errors: [e as Error] })
  } finally {
    isPrinting.value = false
  }
}

useResizeObserver(viewerContainer, () => {
  const value = unref(scaleValue)
  if (unref(pagesCount) && PRESET_SCALE_VALUES.includes(value) && unref(viewer)) {
    unref(viewer)!.currentScaleValue = value
  }
})

useEventListener(
  viewerContainer,
  'wheel',
  (event: WheelEvent) => {
    if (!(event.ctrlKey || event.metaKey)) return
    event.preventDefault()
    const pdfViewer = unref(viewer)
    if (!pdfViewer) return
    const delta = event.deltaY < 0 ? 1 : -1
    pdfViewer.updateScale({
      steps: delta,
      origin: [event.clientX, event.clientY]
    })
  },
  { passive: false }
)

useEventListener(
  viewerContainer,
  'pointerdown',
  (event: PointerEvent) => {
    const target = event.target
    if (!(target instanceof Element)) return

    const page = target.closest('.page')
    if (!page) return

    if (
      event.pointerType === 'pen' &&
      canAnnotate.value &&
      !target.closest('input, textarea, select, button, a[href], .editToolbar') &&
      unref(editorMode) !== AnnotationEditorType.INK
    ) {
      unref(viewer)!.annotationEditorMode = { mode: AnnotationEditorType.INK }
    }

    if (
      pencilOnly.value &&
      event.pointerType === 'touch' &&
      unref(editorMode) === AnnotationEditorType.INK &&
      target.closest('.inkEditorCanvas')
    ) {
      event.stopImmediatePropagation()
    }
  },
  { capture: true }
)

useEventListener(
  window,
  'keydown',
  (event: KeyboardEvent) => {
    if ((event.target as Element | null)?.closest?.('.oc-modal')) return
    const mod = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()

    if (mod && key === 's') {
      event.preventDefault()
      event.stopImmediatePropagation()
      void saveToCloud()
      return
    }
    if (mod && key === 'f') {
      event.preventDefault()
      event.stopImmediatePropagation()
      openFindBar()
      return
    }
    if (mod && key === 'p') {
      event.preventDefault()
      event.stopImmediatePropagation()
      void handlePrint()
      return
    }
    if (event.key === 'F3') {
      event.preventDefault()
      if (unref(findQuery)) find({ type: 'again', findPrevious: event.shiftKey })
    }
  },
  { capture: true }
)

useEventListener(root, 'keydown', (event: KeyboardEvent) => {
  if (event.key !== 'Escape') return
  if (unref(isFindBarOpen)) {
    event.stopPropagation()
    closeFindBar(true)
    return
  }
  if (
    !isReadOnly &&
    (unref(editorMode) !== AnnotationEditorType.NONE || unref(uiManager)?.hasSelection)
  ) {
    event.stopPropagation()
    unref(uiManager)?.keydown(event)
  }
})

onMounted(async () => {
  load(await until(() => currentContent).toBeTruthy())
})

onBeforeUnmount(() => {
  unref(viewer)?.setDocument(null as unknown as Parameters<PDFViewer['setDocument']>[0])
  linkService.setDocument(null, null)
})
</script>
