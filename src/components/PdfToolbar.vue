<template>
  <div
    class="pdf-editor-toolbar ext:flex ext:flex-wrap ext:items-center ext:justify-between ext:gap-2 ext:border-b ext:border-role-outline-variant ext:bg-role-surface ext:px-3 ext:py-1.5"
  >
    <div class="ext:flex ext:flex-wrap ext:items-center ext:gap-1">
      <oc-button
        v-oc-tooltip="$gettext('Previous page')"
        :aria-label="$gettext('Previous page')"
        appearance="raw"
        size="small"
        :disabled="pageNumber <= 1"
        @click="emit('previousPage')"
      >
        <oc-icon name="arrow-up-s" fill-type="line" size-class="size-4" />
      </oc-button>

      <label class="ext:inline-flex ext:items-center ext:gap-1 ext:text-sm ext:tabular-nums">
        <input
          ref="pageInput"
          type="number"
          min="1"
          :max="pagesCount"
          :value="pageNumber"
          :aria-label="$gettext('Page number')"
          class="pdf-editor-page-input ext:w-14 ext:rounded ext:border ext:border-role-outline-variant ext:bg-role-surface-container ext:px-1.5 ext:py-0.5 ext:text-center ext:text-sm ext:text-role-on-surface"
          @change="onPageInputChange"
          @keydown.enter.prevent="onPageInputEnter"
        />
        <span
          class="ext:text-role-on-surface-variant"
          v-text="$gettext('of %{count}', { count: String(pagesCount) })"
        />
      </label>

      <oc-button
        v-oc-tooltip="$gettext('Next page')"
        :aria-label="$gettext('Next page')"
        appearance="raw"
        size="small"
        :disabled="pageNumber >= pagesCount"
        @click="emit('nextPage')"
      >
        <oc-icon name="arrow-down-s" fill-type="line" size-class="size-4" />
      </oc-button>

      <span class="ext:mx-1 ext:h-5 ext:w-px ext:bg-role-outline-variant" aria-hidden="true" />

      <oc-button
        v-oc-tooltip="$gettext('Zoom out')"
        :aria-label="$gettext('Zoom out')"
        appearance="raw"
        size="small"
        :disabled="scale <= MIN_SCALE"
        @click="emit('zoomOut')"
      >
        <oc-icon name="subtract" fill-type="line" size-class="size-4" />
      </oc-button>

      <oc-button
        id="pdf-editor-zoom-toggle"
        v-oc-tooltip="$gettext('Zoom')"
        :aria-label="$gettext('Zoom')"
        appearance="raw"
        size="small"
        gap-size="small"
      >
        <span class="ext:min-w-11 ext:text-sm ext:tabular-nums" v-text="zoomLabel" />
        <oc-icon name="arrow-down-s" fill-type="line" size-class="size-4" />
      </oc-button>
      <oc-drop
        drop-id="pdf-editor-zoom-drop"
        toggle="#pdf-editor-zoom-toggle"
        mode="click"
        padding-size="small"
        close-on-click
      >
        <oc-list raw class="ext:flex ext:min-w-40 ext:flex-col ext:gap-0.5">
          <li v-for="option in scaleOptions" :key="option.value">
            <oc-button
              appearance="raw"
              justify-content="left"
              class="ext:w-full ext:px-2 ext:py-1.5 ext:text-sm"
              :class="{
                'ext:bg-role-secondary-container ext:font-semibold': option.value === scaleValue
              }"
              @click="emit('setScale', option.value)"
            >
              {{ option.label }}
            </oc-button>
          </li>
        </oc-list>
      </oc-drop>

      <oc-button
        v-oc-tooltip="$gettext('Zoom in')"
        :aria-label="$gettext('Zoom in')"
        appearance="raw"
        size="small"
        :disabled="scale >= MAX_SCALE"
        @click="emit('zoomIn')"
      >
        <oc-icon name="add" fill-type="line" size-class="size-4" />
      </oc-button>

      <span class="ext:mx-1 ext:h-5 ext:w-px ext:bg-role-outline-variant" aria-hidden="true" />

      <oc-button
        v-oc-tooltip="$gettext('Find in document')"
        :aria-label="$gettext('Find in document')"
        appearance="raw"
        size="small"
        :class="{ 'ext:bg-role-secondary-container': isFindBarOpen }"
        @click="emit('toggleFindBar')"
      >
        <oc-icon name="seo" fill-type="line" size-class="size-4" />
      </oc-button>

      <oc-button
        v-oc-tooltip="$gettext('Rotate counterclockwise')"
        :aria-label="$gettext('Rotate counterclockwise')"
        appearance="raw"
        size="small"
        @click="emit('rotate', -90)"
      >
        <oc-icon name="anticlockwise" fill-type="line" size-class="size-4" />
      </oc-button>

      <oc-button
        v-oc-tooltip="$gettext('Rotate clockwise')"
        :aria-label="$gettext('Rotate clockwise')"
        appearance="raw"
        size="small"
        @click="emit('rotate', 90)"
      >
        <oc-icon name="clockwise" fill-type="line" size-class="size-4" />
      </oc-button>
    </div>

    <!-- Annotation Tools (hidden when read-only or XFA) -->
    <div v-if="canAnnotate" class="ext:flex ext:flex-wrap ext:items-center ext:gap-1">
      <oc-button
        v-oc-tooltip="$gettext('Undo')"
        :aria-label="$gettext('Undo')"
        appearance="raw"
        size="small"
        :disabled="areToolsDisabled || !editingStates.hasSomethingToUndo"
        @click="emit('undo')"
      >
        <oc-icon name="arrow-go-back" fill-type="line" size-class="size-4" />
      </oc-button>
      <oc-button
        v-oc-tooltip="$gettext('Redo')"
        :aria-label="$gettext('Redo')"
        appearance="raw"
        size="small"
        :disabled="areToolsDisabled || !editingStates.hasSomethingToRedo"
        @click="emit('redo')"
      >
        <oc-icon name="arrow-go-forward" fill-type="line" size-class="size-4" />
      </oc-button>

      <span class="ext:mx-1 ext:h-5 ext:w-px ext:bg-role-outline-variant" aria-hidden="true" />

      <!-- Highlight -->
      <div class="ext:inline-flex ext:items-center">
        <oc-button
          v-oc-tooltip="$gettext('Highlight text')"
          :aria-label="$gettext('Highlight text')"
          :aria-pressed="editorMode === AnnotationEditorType.HIGHLIGHT"
          appearance="raw"
          size="small"
          :disabled="areToolsDisabled"
          :class="{
            'ext:bg-role-secondary-container': editorMode === AnnotationEditorType.HIGHLIGHT
          }"
          @click="emit('selectTool', AnnotationEditorType.HIGHLIGHT)"
        >
          <oc-icon name="mark-pen" fill-type="line" size-class="size-4" />
        </oc-button>
        <oc-button
          id="pdf-editor-highlight-settings-toggle"
          v-oc-tooltip="$gettext('Highlight settings')"
          :aria-label="$gettext('Highlight settings')"
          appearance="raw"
          size="small"
          gap-size="none"
          :disabled="areToolsDisabled"
          @pointerdown="emit('openToolSettings')"
        >
          <oc-icon name="arrow-down-s" fill-type="line" size-class="size-4" />
        </oc-button>
        <oc-drop
          drop-id="pdf-editor-highlight-settings"
          toggle="#pdf-editor-highlight-settings-toggle"
          mode="click"
          padding-size="medium"
          :close-on-click="false"
          :is-menu="false"
        >
          <div class="ext:flex ext:min-w-52 ext:flex-col ext:gap-3">
            <fieldset>
              <legend class="ext:mb-2 ext:text-sm" v-text="$gettext('Color')" />
              <div class="ext:flex ext:gap-2">
                <button
                  v-for="color in highlightColorOptions"
                  :key="color.value"
                  type="button"
                  :aria-label="color.label"
                  :aria-pressed="currentHighlightColor.toLowerCase() === color.value.toLowerCase()"
                  class="ext:size-7 ext:cursor-pointer ext:rounded-full ext:border-2"
                  :class="
                    currentHighlightColor.toLowerCase() === color.value.toLowerCase()
                      ? 'ext:border-role-on-surface'
                      : 'ext:border-role-outline'
                  "
                  :style="{ backgroundColor: color.value }"
                  @click="
                    emit(
                      'updateParam',
                      AnnotationEditorType.HIGHLIGHT,
                      AnnotationEditorParamsType.HIGHLIGHT_COLOR,
                      color.value
                    )
                  "
                />
              </div>
            </fieldset>
            <oc-range
              :label="$gettext('Thickness of free highlights')"
              :min="8"
              :max="24"
              :disabled="editorParams.get(AnnotationEditorParamsType.HIGHLIGHT_FREE) === false"
              :model-value="
                Number(editorParams.get(AnnotationEditorParamsType.HIGHLIGHT_THICKNESS) ?? 12)
              "
              @update:model-value="
                emit(
                  'updateParam',
                  AnnotationEditorType.HIGHLIGHT,
                  AnnotationEditorParamsType.HIGHLIGHT_THICKNESS,
                  $event
                )
              "
            />
            <oc-switch
              :label="$gettext('Show all')"
              :checked="
                Boolean(editorParams.get(AnnotationEditorParamsType.HIGHLIGHT_SHOW_ALL) ?? true)
              "
              @update:checked="
                emit(
                  'updateParam',
                  AnnotationEditorType.HIGHLIGHT,
                  AnnotationEditorParamsType.HIGHLIGHT_SHOW_ALL,
                  $event
                )
              "
            />
          </div>
        </oc-drop>
      </div>

      <!-- FreeText -->
      <div class="ext:inline-flex ext:items-center">
        <oc-button
          v-oc-tooltip="$gettext('Add text')"
          :aria-label="$gettext('Add text')"
          :aria-pressed="editorMode === AnnotationEditorType.FREETEXT"
          appearance="raw"
          size="small"
          :disabled="areToolsDisabled"
          :class="{
            'ext:bg-role-secondary-container': editorMode === AnnotationEditorType.FREETEXT
          }"
          @click="emit('selectTool', AnnotationEditorType.FREETEXT)"
        >
          <oc-icon name="font-size" fill-type="none" size-class="size-4" />
        </oc-button>
        <oc-button
          id="pdf-editor-freetext-settings-toggle"
          v-oc-tooltip="$gettext('Text settings')"
          :aria-label="$gettext('Text settings')"
          appearance="raw"
          size="small"
          gap-size="none"
          :disabled="areToolsDisabled"
          @pointerdown="emit('openToolSettings')"
        >
          <oc-icon name="arrow-down-s" fill-type="line" size-class="size-4" />
        </oc-button>
        <oc-drop
          drop-id="pdf-editor-freetext-settings"
          toggle="#pdf-editor-freetext-settings-toggle"
          mode="click"
          padding-size="medium"
          :close-on-click="false"
          :is-menu="false"
        >
          <div class="ext:flex ext:min-w-52 ext:flex-col ext:gap-3">
            <oc-color-input
              :label="$gettext('Color')"
              :clear-button-enabled="false"
              :model-value="
                String(editorParams.get(AnnotationEditorParamsType.FREETEXT_COLOR) ?? '#000000')
              "
              @update:model-value="
                emit(
                  'updateParam',
                  AnnotationEditorType.FREETEXT,
                  AnnotationEditorParamsType.FREETEXT_COLOR,
                  $event
                )
              "
            />
            <oc-range
              :label="$gettext('Size')"
              :min="5"
              :max="100"
              :model-value="
                Number(editorParams.get(AnnotationEditorParamsType.FREETEXT_SIZE) ?? 10)
              "
              @update:model-value="
                emit(
                  'updateParam',
                  AnnotationEditorType.FREETEXT,
                  AnnotationEditorParamsType.FREETEXT_SIZE,
                  $event
                )
              "
            />
          </div>
        </oc-drop>
      </div>

      <!-- Ink / Draw -->
      <div class="ext:inline-flex ext:items-center">
        <oc-button
          v-oc-tooltip="$gettext('Draw')"
          :aria-label="$gettext('Draw')"
          :aria-pressed="editorMode === AnnotationEditorType.INK"
          appearance="raw"
          size="small"
          :disabled="areToolsDisabled"
          :class="{ 'ext:bg-role-secondary-container': editorMode === AnnotationEditorType.INK }"
          @click="emit('selectTool', AnnotationEditorType.INK)"
        >
          <oc-icon name="pencil" fill-type="line" size-class="size-4" />
        </oc-button>
        <oc-button
          id="pdf-editor-ink-settings-toggle"
          v-oc-tooltip="$gettext('Drawing settings')"
          :aria-label="$gettext('Drawing settings')"
          appearance="raw"
          size="small"
          gap-size="none"
          :disabled="areToolsDisabled"
          @pointerdown="emit('openToolSettings')"
        >
          <oc-icon name="arrow-down-s" fill-type="line" size-class="size-4" />
        </oc-button>
        <oc-drop
          drop-id="pdf-editor-ink-settings"
          toggle="#pdf-editor-ink-settings-toggle"
          mode="click"
          padding-size="medium"
          :close-on-click="false"
          :is-menu="false"
        >
          <div class="ext:flex ext:min-w-52 ext:flex-col ext:gap-3">
            <oc-color-input
              :label="$gettext('Color')"
              :clear-button-enabled="false"
              :model-value="
                String(editorParams.get(AnnotationEditorParamsType.INK_COLOR) ?? '#000000')
              "
              @update:model-value="
                emit(
                  'updateParam',
                  AnnotationEditorType.INK,
                  AnnotationEditorParamsType.INK_COLOR,
                  $event
                )
              "
            />
            <oc-range
              :label="$gettext('Thickness')"
              :min="1"
              :max="20"
              :model-value="Number(editorParams.get(AnnotationEditorParamsType.INK_THICKNESS) ?? 1)"
              @update:model-value="
                emit(
                  'updateParam',
                  AnnotationEditorType.INK,
                  AnnotationEditorParamsType.INK_THICKNESS,
                  $event
                )
              "
            />
            <oc-range
              :label="$gettext('Opacity')"
              :min="0.05"
              :max="1"
              :step="0.05"
              :model-value="Number(editorParams.get(AnnotationEditorParamsType.INK_OPACITY) ?? 1)"
              @update:model-value="
                emit(
                  'updateParam',
                  AnnotationEditorType.INK,
                  AnnotationEditorParamsType.INK_OPACITY,
                  $event
                )
              "
            />
          </div>
        </oc-drop>
      </div>

      <!-- Image Stamp -->
      <oc-button
        v-oc-tooltip="$gettext('Add image')"
        :aria-label="$gettext('Add image')"
        appearance="raw"
        size="small"
        :disabled="areToolsDisabled"
        @click="emit('addImage')"
      >
        <oc-icon name="image" fill-type="line" size-class="size-4" />
      </oc-button>

      <span
        class="pdf-editor-pencil-only-separator ext:mx-1 ext:h-5 ext:w-px ext:bg-role-outline-variant"
        aria-hidden="true"
      />

      <oc-button
        v-oc-tooltip="$gettext('Pencil only')"
        :aria-label="$gettext('Pencil only')"
        :aria-pressed="pencilOnly"
        appearance="raw"
        size="small"
        class="pdf-editor-pencil-only"
        @click="emit('update:pencilOnly', !pencilOnly)"
      >
      <oc-icon v-if="pencilOnly" name="edit-2" fill-type="line" size-class="size-4" />
      <oc-icon v-else name="hand" fill-type="none" size-class="size-4" />
      </oc-button>
    </div>

    <!-- Print, Download & Save to OpenCloud -->
    <div class="ext:flex ext:items-center ext:gap-1.5">
      <oc-button
        v-oc-tooltip="$gettext('Print')"
        :aria-label="$gettext('Print')"
        appearance="raw"
        size="small"
        :disabled="isPrinting"
        :show-spinner="isPrinting"
        @click="emit('print')"
      >
        <oc-icon v-if="!isPrinting" name="printer" fill-type="line" size-class="size-4" />
      </oc-button>

      <oc-button
        v-oc-tooltip="$gettext('Download')"
        :aria-label="$gettext('Download')"
        appearance="raw"
        size="small"
        @click="emit('download')"
      >
        <oc-icon name="download-2" fill-type="line" size-class="size-4" />
      </oc-button>

      <oc-button
        v-if="!isReadOnly"
        id="pdf-editor-save"
        :appearance="isDirty || isSaving ? 'filled' : 'outline'"
        color-role="primary"
        size="small"
        gap-size="small"
        :disabled="!isDirty || isSaving"
        :show-spinner="isSaving"
        @click="emit('save')"
      >
        <oc-icon
          v-if="!isSaving"
          :name="justSaved && !isDirty ? 'check' : 'save'"
          fill-type="line"
          size-class="size-4"
        />
        <span v-text="saveLabel" />
      </oc-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { useGettext } from 'vue3-gettext'
import { AnnotationEditorParamsType, AnnotationEditorType } from 'pdfjs-dist'
import { highlightColors, MAX_SCALE, MIN_SCALE } from '../helpers/pdfjs'

const {
  pageNumber,
  pagesCount,
  scaleValue,
  scale,
  editorMode,
  editingStates,
  editorParams,
  canAnnotate,
  areToolsDisabled,
  isReadOnly,
  isDirty,
  isSaving,
  justSaved,
  isPrinting,
  isFindBarOpen,
  pencilOnly
} = defineProps<{
  pageNumber: number
  pagesCount: number
  scaleValue: string
  scale: number
  editorMode: number
  editingStates: { hasSomethingToUndo: boolean; hasSomethingToRedo: boolean }
  editorParams: Map<number, unknown>
  canAnnotate: boolean
  areToolsDisabled: boolean
  isReadOnly: boolean
  isDirty: boolean
  isSaving: boolean
  justSaved: boolean
  isPrinting: boolean
  isFindBarOpen: boolean
  pencilOnly: boolean
}>()

const emit = defineEmits<{
  previousPage: []
  nextPage: []
  goToPage: [page: number]
  zoomIn: []
  zoomOut: []
  setScale: [value: string]
  rotate: [delta: 90 | -90]
  toggleFindBar: []
  undo: []
  redo: []
  selectTool: [mode: number]
  openToolSettings: []
  updateParam: [mode: number, type: number, value: unknown]
  addImage: []
  print: []
  download: []
  save: []
  'update:pencilOnly': [value: boolean]
}>()

const language = useGettext()
const { $gettext } = language

const pageInput = useTemplateRef<HTMLInputElement>('pageInput')

function formatPercent(value: number) {
  return new Intl.NumberFormat(language.current.replace('_', '-'), {
    style: 'percent',
    maximumFractionDigits: 0
  }).format(value)
}

const zoomLabel = computed(() => formatPercent(scale))

const scaleOptions = computed(() => [
  { value: 'auto', label: $gettext('Automatic zoom') },
  { value: 'page-actual', label: $gettext('Actual size') },
  { value: 'page-fit', label: $gettext('Page fit') },
  { value: 'page-width', label: $gettext('Page width') },
  ...[0.5, 0.75, 1, 1.25, 1.5, 2, 3].map((v) => ({
    value: String(v),
    label: formatPercent(v)
  }))
])

const highlightColorOptions = computed(() => {
  const labels: Record<(typeof highlightColors)[number]['name'], string> = {
    yellow: $gettext('Yellow'),
    green: $gettext('Green'),
    blue: $gettext('Blue'),
    pink: $gettext('Pink'),
    red: $gettext('Red')
  }
  return highlightColors.map((c) => ({ value: c.value, label: labels[c.name] }))
})

const currentHighlightColor = computed(() =>
  String(editorParams.get(AnnotationEditorParamsType.HIGHLIGHT_COLOR) ?? highlightColors[0].value)
)

const saveLabel = computed(() => {
  if (isSaving) return $gettext('Saving…')
  if (justSaved && !isDirty) return $gettext('Saved')
  return $gettext('Save')
})

function onPageInputChange(event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isInteger(value) && value >= 1 && value <= pagesCount) {
    emit('goToPage', value)
  } else if (pageInput.value) {
    pageInput.value.value = String(pageNumber)
  }
}

function onPageInputEnter(event: KeyboardEvent) {
  onPageInputChange(event)
  ;(event.target as HTMLInputElement).blur()
}
</script>
