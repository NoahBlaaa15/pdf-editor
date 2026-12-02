import { mock } from 'vitest-mock-extended'
import { AnnotationEditorType } from 'pdfjs-dist'
import { defaultPlugins, mount } from '@opencloud-eu/web-test-helpers'
import PdfToolbar from '../../src/components/PdfToolbar.vue'

function createWrapper(overrides: Record<string, unknown> = {}) {
  return mount(PdfToolbar, {
    props: {
      pageNumber: 1,
      pagesCount: 3,
      scaleValue: 'auto',
      scale: 1,
      editorMode: AnnotationEditorType.NONE,
      editingStates: { hasSomethingToUndo: false, hasSomethingToRedo: false },
      editorParams: new Map(),
      canAnnotate: true,
      areToolsDisabled: false,
      isReadOnly: false,
      isDirty: false,
      isSaving: false,
      justSaved: false,
      isPrinting: false,
      isFindBarOpen: false,
      pencilOnly: false,
      ...overrides
    },
    global: {
      plugins: [...defaultPlugins()],
      stubs: { OcDrop: { template: '<div><slot /></div>' }, OcIcon: true }
    }
  })
}

describe('PdfToolbar', () => {
  it('disables the Save button when clean and enables it when dirty', async () => {
    const wrapper = createWrapper({ isDirty: false })
    const saveBtn = wrapper.find('#pdf-editor-save')
    expect(saveBtn.exists()).toBe(true)
    expect(saveBtn.attributes('disabled')).toBeDefined()

    await wrapper.setProps({ isDirty: true })
    expect(saveBtn.attributes('disabled')).toBeUndefined()

    await saveBtn.trigger('click')
    expect(wrapper.emitted('save')).toHaveLength(1)
  })

  it('shows Saving… while saving and Saved briefly after saving', async () => {
    const wrapper = createWrapper({ isDirty: true, isSaving: true })
    expect(wrapper.find('#pdf-editor-save').text()).toContain('Saving…')

    await wrapper.setProps({ isDirty: false, isSaving: false, justSaved: true })
    expect(wrapper.find('#pdf-editor-save').text()).toContain('Saved')
  })

  it('hides the Save button and annotation tools in read-only mode', () => {
    const wrapper = createWrapper({ isReadOnly: true, canAnnotate: false })
    expect(wrapper.find('#pdf-editor-save').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Highlight text"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Download"]').exists()).toBe(true)
  })

  it('emits tool selection and undo/redo actions', async () => {
    const wrapper = createWrapper({
      editingStates: mock({ hasSomethingToUndo: true, hasSomethingToRedo: true })
    })
    await wrapper.find('[aria-label="Highlight text"]').trigger('click')
    expect(wrapper.emitted('selectTool')).toEqual([[AnnotationEditorType.HIGHLIGHT]])

    await wrapper.find('[aria-label="Undo"]').trigger('click')
    await wrapper.find('[aria-label="Redo"]').trigger('click')
    expect(wrapper.emitted('undo')).toHaveLength(1)
    expect(wrapper.emitted('redo')).toHaveLength(1)
  })

  it('exposes Pencil only as a binary setting', async () => {
    const wrapper = createWrapper()
    const pencilOnly = wrapper.find('.pdf-editor-pencil-only')
    const handIcon = pencilOnly.find('oc-icon-stub[name="hand"]')

    expect(pencilOnly.attributes('aria-label')).toBe('Pencil only')
    expect(pencilOnly.attributes('aria-pressed')).toBe('false')
    expect(handIcon.exists()).toBe(true)
    expect(wrapper.find('.pdf-editor-pencil-only-separator').exists()).toBe(true)
    await pencilOnly.trigger('click')
    expect(wrapper.emitted('update:pencilOnly')).toEqual([[true]])

    await wrapper.setProps({ pencilOnly: true })
    expect(pencilOnly.attributes('aria-pressed')).toBe('true')
    expect(pencilOnly.find('oc-icon-stub[name="hand"]').exists()).toBe(false)
    const pencilRulerIcon = pencilOnly.find('oc-icon-stub[name="pencil-ruler"]')
    expect(pencilRulerIcon.exists()).toBe(true)
  })
})
