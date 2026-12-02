<template>
  <oc-bubble-menu
    class="pdf-editor-find-bar ext:gap-1 ext:py-1 ext:text-sm"
    @keydown.esc.prevent="emit('close', true)"
    @keydown.stop
  >
    <div
      class="ext:relative ext:w-52 ext:min-w-40 ext:shrink"
      @keydown.esc.capture.stop.prevent="emit('close', true)"
    >
      <oc-search-bar
        ref="searchBar"
        v-model="query"
        class="pdf-editor-find-input [&_input]:ext:pr-14 [&_.oc-search-button-wrapper]:ext:hidden!"
        :class="{ '[&_input]:ext:border-role-error!': findResult.notFound }"
        :label="$gettext('Find in document')"
        :placeholder="$gettext('Find in document…')"
        icon=""
        small
        button-hidden
        @keydown.enter.prevent="search('again', $event.shiftKey)"
      />
      <span
        v-if="query"
        class="ext:pointer-events-none ext:absolute ext:top-1/2 ext:right-2.5 ext:-translate-y-1/2 ext:text-xs ext:tabular-nums"
        :class="findResult.notFound ? 'ext:text-role-error' : 'ext:text-role-on-surface-variant'"
        aria-hidden="true"
        v-text="countText"
      />
    </div>

    <oc-button
      v-oc-tooltip="$gettext('Previous match')"
      :aria-label="$gettext('Previous match')"
      appearance="raw"
      size="small"
      :disabled="!query"
      @click="search('again', true)"
    >
      <oc-icon name="arrow-up-s" fill-type="line" size-class="size-4" />
    </oc-button>

    <oc-button
      v-oc-tooltip="$gettext('Next match')"
      :aria-label="$gettext('Next match')"
      appearance="raw"
      size="small"
      :disabled="!query"
      @click="search('again')"
    >
      <oc-icon name="arrow-down-s" fill-type="line" size-class="size-4" />
    </oc-button>

    <oc-button
      id="pdf-editor-find-options-toggle"
      v-oc-tooltip="$gettext('Search options')"
      :aria-label="$gettext('Search options')"
      appearance="raw"
      size="small"
    >
      <oc-icon name="settings-3" fill-type="line" size-class="size-4" />
    </oc-button>
    <oc-drop
      drop-id="pdf-editor-find-options"
      toggle="#pdf-editor-find-options-toggle"
      mode="click"
      padding-size="medium"
      :close-on-click="false"
      :is-menu="false"
    >
      <div class="ext:flex ext:flex-col ext:gap-2 ext:text-sm">
        <oc-checkbox
          :model-value="options.highlightAll"
          :label="$gettext('Highlight all')"
          @update:model-value="setOption('highlightAll', Boolean($event), 'highlightallchange')"
        />
        <oc-checkbox
          :model-value="options.caseSensitive"
          :label="$gettext('Match case')"
          @update:model-value="setOption('caseSensitive', Boolean($event), 'casesensitivitychange')"
        />
      </div>
    </oc-drop>

    <oc-button
      v-oc-tooltip="$gettext('Close')"
      :aria-label="$gettext('Close')"
      appearance="raw"
      size="small"
      @click="emit('close', false)"
    >
      <oc-icon name="close" fill-type="line" size-class="size-4" />
    </oc-button>
  </oc-bubble-menu>
</template>

<script setup lang="ts">
import { computed, onMounted, unref, useTemplateRef, watch } from 'vue'
import { useGettext } from 'vue3-gettext'

export type FindOptions = {
  highlightAll: boolean
  caseSensitive: boolean
}

export type FindResult = {
  current: number
  total: number
  notFound: boolean
}

export type FindType = '' | 'again' | 'highlightallchange' | 'casesensitivitychange'

const { findResult } = defineProps<{
  findResult: FindResult
}>()

const emit = defineEmits<{
  find: [params: { type: FindType; findPrevious: boolean }]
  close: [isEscape: boolean]
}>()

const { $gettext } = useGettext()

const searchBar = useTemplateRef<{ $el: HTMLElement }>('searchBar')
const query = defineModel<string>('query', { default: '' })
const options = defineModel<FindOptions>('options', { required: true })

const countText = computed(() => {
  if (findResult.notFound) return '0/0'
  return findResult.total ? `${findResult.current}/${findResult.total}` : ''
})

function search(type: FindType, findPrevious = false) {
  emit('find', { type, findPrevious })
}

function setOption(name: keyof FindOptions, value: boolean, type: FindType) {
  options.value = { ...unref(options), [name]: value }
  search(type)
}

watch(query, () => search(''))

function focus() {
  const input = unref(searchBar)?.$el.querySelector('input')
  input?.focus()
  input?.select()
}

onMounted(() => {
  focus()
  if (unref(query)) {
    search('highlightallchange')
  }
})

defineExpose({ focus })
</script>
