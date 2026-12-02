import { defineComponent } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mock } from 'vitest-mock-extended'
import type { Resource } from '@opencloud-eu/web-client'
import { defaultPlugins, mount } from '@opencloud-eu/web-test-helpers'
import type { FileContext } from '@opencloud-eu/web-pkg'
import App from '../../src/App.vue'

vi.mock('../../src/components/PdfEditor.vue', () => ({
  __esModule: true,
  default: defineComponent({
    name: 'PdfEditor',
    props: {
      resource: { type: Object, required: true },
      currentContent: { type: ArrayBuffer, required: true },
      isReadOnly: { type: Boolean, required: true },
      isDirty: { type: Boolean, required: true },
      currentFileContext: { type: Object, required: true },
      onSaveAction: { type: Function, required: true }
    },
    emits: ['update:currentContent', 'register:onSaveCallback', 'register:onFlushContentCallback'],
    template: '<div class="pdf-editor-stub" />'
  })
}))

describe('App.vue', () => {
  it('declares synchronous props and emits expected by AppWrapper', () => {
    expect(Object.keys(App.props)).toEqual(
      expect.arrayContaining([
        'resource',
        'currentContent',
        'isReadOnly',
        'isDirty',
        'currentFileContext'
      ])
    )
    expect(App.emits).toEqual(
      expect.arrayContaining([
        'update:currentContent',
        'save',
        'register:onSaveCallback',
        'register:onFlushContentCallback'
      ])
    )
  })

  it('forwards updates and awaits save handler when triggered by PdfEditor', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined)
    const wrapper = mount(App, {
      props: {
        resource: mock<Resource>({ id: 'file-1' }),
        currentContent: new ArrayBuffer(4),
        isReadOnly: false,
        isDirty: true,
        currentFileContext: mock<FileContext>(),
        onSave
      },
      global: { plugins: [...defaultPlugins()] }
    })

    await flushPromises()
    const editor = wrapper.findComponent({ name: 'PdfEditor' })
    expect(editor.exists()).toBe(true)

    const updated = new ArrayBuffer(8)
    editor.vm.$emit('update:currentContent', updated)
    expect(wrapper.emitted('update:currentContent')).toEqual([[updated]])

    await (editor.props('onSaveAction') as () => Promise<void>)()
    expect(onSave).toHaveBeenCalledOnce()
  })
})
