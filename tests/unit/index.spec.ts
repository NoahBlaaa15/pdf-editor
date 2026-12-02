import { AppWrapperRoute } from '@opencloud-eu/web-pkg'
import app, { applicationId } from '../../src/index'

vi.mock('vue3-gettext', () => ({ useGettext: () => ({ $gettext: (msg: string) => msg }) }))
vi.mock('@opencloud-eu/web-pkg', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opencloud-eu/web-pkg')>()),
  AppWrapperRoute: vi.fn(() => ({}))
}))

describe('pdf-editor application', () => {
  it('registers the pdf extension with priority by default and arraybuffer binary loading', () => {
    const { appInfo, routes, translations } = app.setup({ applicationConfig: {} })

    expect(appInfo.id).toBe(applicationId)
    expect(appInfo.extensions).toEqual([
      expect.objectContaining({
        extension: 'pdf',
        mimeType: 'application/pdf',
        routeName: applicationId,
        hasPriority: true
      })
    ])
    expect(routes).toHaveLength(1)
    expect(AppWrapperRoute).toHaveBeenCalledWith(expect.anything(), {
      applicationId,
      fileContentOptions: { responseType: 'arraybuffer' },
      disableAutoSave: true
    })
    expect(translations).toHaveProperty('de')
  })

  it('allows overriding hasPriority via applicationConfig', () => {
    const { appInfo } = app.setup({ applicationConfig: { hasPriority: false } })
    expect(appInfo.extensions?.[0]).toMatchObject({ extension: 'pdf', hasPriority: false })
  })
})
