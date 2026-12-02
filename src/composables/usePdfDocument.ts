import { nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import { useGettext } from 'vue3-gettext'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import { useModals } from '@opencloud-eu/web-pkg'
import { loadPdfDocument, type PasswordRequest } from '../helpers/pdfjs'

export function usePdfDocument({
  onLoaded,
  onPasswordCancelled
}: {
  onLoaded: (doc: PDFDocumentProxy) => void
  onPasswordCancelled: () => void
}) {
  const { $gettext } = useGettext()
  const { dispatchModal, removeModal, updateModal } = useModals()

  const pdfDocument = shallowRef<PDFDocumentProxy>()
  const isLoading = ref(false)
  const loadError = ref<Error>()

  let currentTask: PDFDocumentLoadingTask | undefined
  let pendingTask: PDFDocumentLoadingTask | undefined
  let password: string | undefined
  let submittedPassword: string | undefined
  let passwordModalId: string | undefined
  let passwordRequest: Pick<PasswordRequest, 'submit' | 'cancel'> | undefined
  let passwordAttempt: { resolve: () => void; reject: () => void } | undefined
  let isUnmounted = false

  function settlePasswordAttempt(isCorrect: boolean) {
    const attempt = passwordAttempt
    passwordAttempt = undefined
    if (isCorrect) {
      attempt?.resolve()
      passwordModalId = undefined
    } else {
      attempt?.reject()
    }
  }

  function askForPassword({ isRetry, submit, cancel }: PasswordRequest) {
    passwordRequest = { submit, cancel }
    if (isRetry && passwordModalId) {
      settlePasswordAttempt(false)
      updateModal(passwordModalId, 'inputError', $gettext('Invalid password. Please try again.'))
      return
    }
    passwordModalId = dispatchModal({
      elementClass: 'pdf-editor-password-modal',
      title: $gettext('Password required'),
      message: $gettext('This PDF file is protected. Enter the password to open it.'),
      confirmText: $gettext('Open'),
      hasInput: true,
      inputType: 'password',
      inputLabel: $gettext('Password'),
      confirmDisabled: true,
      onInput: (value: string) => {
        if (!passwordModalId) return
        updateModal(passwordModalId, 'inputError', undefined)
        updateModal(passwordModalId, 'confirmDisabled', !value)
      },
      onConfirm: (value: string) => {
        submittedPassword = value
        passwordRequest?.submit(value)
        return new Promise<void>((resolve, reject) => {
          passwordAttempt = { resolve, reject }
        })
      },
      onCancel: () => {
        passwordModalId = undefined
        passwordRequest?.cancel()
        onPasswordCancelled()
      }
    }).id

    if (isRetry && passwordModalId) {
      const id = passwordModalId
      nextTick(() => updateModal(id, 'inputError', $gettext('Invalid password. Please try again.')))
    }
  }

  async function load(data: ArrayBuffer) {
    if (isUnmounted) {
      return
    }
    pendingTask?.destroy()
    submittedPassword = undefined

    // Pass a copy because PDF.js transfers the buffer to its worker.
    const task = loadPdfDocument(data.slice(0), {
      password,
      onPasswordRequest: askForPassword
    })
    pendingTask = task
    isLoading.value = true
    loadError.value = undefined

    try {
      const doc = await task.promise
      settlePasswordAttempt(true)
      if (task !== pendingTask) {
        return
      }
      const previousTask = currentTask
      currentTask = task
      password = submittedPassword ?? password
      pdfDocument.value = doc
      onLoaded(doc)
      previousTask?.destroy()
    } catch (e) {
      settlePasswordAttempt(true)
      if (task === pendingTask && !task.destroyed) {
        const error = e as Error
        console.error(`${error.name}: ${error.message}`)
        loadError.value = error
      }
    } finally {
      if (task === pendingTask) {
        pendingTask = undefined
        isLoading.value = false
      }
    }
  }

  onBeforeUnmount(() => {
    isUnmounted = true
    if (passwordModalId) {
      removeModal(passwordModalId)
    }
    settlePasswordAttempt(true)
    pendingTask?.destroy()
    currentTask?.destroy()
  })

  return {
    pdfDocument,
    isLoading,
    loadError,
    load
  }
}
