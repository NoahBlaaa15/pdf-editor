<template>
  <pdf-editor
    :key="resource.id"
    :resource="resource"
    :current-content="currentContent"
    :is-read-only="isReadOnly"
    :is-dirty="isDirty"
    :current-file-context="currentFileContext"
    :on-save-action="triggerSave"
    @update:current-content="emit('update:currentContent', $event)"
    @register:on-save-callback="emit('register:onSaveCallback', $event)"
    @register:on-flush-content-callback="emit('register:onFlushContentCallback', $event)"
  />
</template>

<script lang="ts">
import { defineAsyncComponent } from 'vue'
import { AppLoadingSpinner } from '@opencloud-eu/web-pkg'

// AppWrapper inspects props and emits synchronously to treat this app as an editor.
// PDF.js is lazy-loaded only when a PDF file is opened.
const PdfEditor = defineAsyncComponent({
  loader: () => import('./components/PdfEditor.vue'),
  loadingComponent: AppLoadingSpinner
})
</script>

<script setup lang="ts">
import { getCurrentInstance } from 'vue'
import type { Resource } from '@opencloud-eu/web-client'
import type { FileContext } from '@opencloud-eu/web-pkg'

const { resource, currentContent, isReadOnly, isDirty, currentFileContext } = defineProps<{
  resource: Resource
  currentContent: ArrayBuffer
  isReadOnly: boolean
  isDirty: boolean
  currentFileContext: FileContext
}>()

const emit = defineEmits<{
  'update:currentContent': [content: ArrayBuffer]
  save: []
  'register:onSaveCallback': [callback: (savedContent?: unknown) => Promise<void>]
  'register:onFlushContentCallback': [callback: () => Promise<void>]
}>()

const instance = getCurrentInstance()

async function triggerSave() {
  const onSave = instance?.vnode.props?.onSave as
    (() => Promise<void> | void) | Array<() => Promise<void> | void> | undefined
  if (typeof onSave === 'function') {
    await onSave()
    return
  }
  if (Array.isArray(onSave)) {
    await Promise.all(onSave.map((fn) => fn()))
    return
  }
  emit('save')
}
</script>
