import '@opencloud-eu/extension-sdk/tailwind.css'
import { useGettext } from 'vue3-gettext'
import {
  AppWrapperRoute,
  defineWebApplication,
  type ApplicationInformation
} from '@opencloud-eu/web-pkg'
import App from './App.vue'
import translations from '../l10n/translations.json'

export const applicationId = 'pdf-editor'

export default defineWebApplication({
  setup({ applicationConfig }) {
    const { $gettext } = useGettext()
    const hasPriority = applicationConfig?.hasPriority ?? true

    const routes = [
      {
        name: applicationId,
        path: '/:driveAliasAndItem(.*)?',
        component: AppWrapperRoute(App, {
          applicationId,
          fileContentOptions: { responseType: 'arraybuffer' },
          // Forms may be filled in purely to print without changing the stored file.
          disableAutoSave: true
        }),
        meta: {
          authContext: 'hybrid',
          title: $gettext('PDF Editor'),
          patchCleanPath: true
        }
      }
    ]

    const appInfo: ApplicationInformation = {
      name: $gettext('PDF Editor'),
      id: applicationId,
      icon: 'resource-type-pdf',
      extensions: [
        {
          extension: 'pdf',
          mimeType: 'application/pdf',
          routeName: applicationId,
          hasPriority,
          icon: { name: 'resource-type-pdf', fillType: 'fill' }
        }
      ]
    }

    return {
      appInfo,
      routes,
      translations
    }
  }
})
