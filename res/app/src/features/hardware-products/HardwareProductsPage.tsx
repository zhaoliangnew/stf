import {useTranslation} from '@/core/i18n'
import {Page} from '@/ui/Page'
import {usePageTitle} from '@/ui/page-title'
import {HardwareProductsPanel} from './HardwareProductsPanel'

// 乐牛：顶部导航里的「硬件产品」页面，维护设备列表「硬件产品」下拉的名单
export default function HardwareProductsPage() {
  const {t} = useTranslation()
  usePageTitle(t('Hardware Products'))
  return (
    <Page className='leniu-hardware-products' maxWidth={720}>
      <HardwareProductsPanel />
    </Page>
  )
}
