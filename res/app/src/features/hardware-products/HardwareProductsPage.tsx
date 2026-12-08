import {Anchor, Group, Text, ThemeIcon, Title} from '@mantine/core'
import {IconArrowLeft, IconCpu} from '@tabler/icons-react'
import {useTranslation} from '@/core/i18n'
import {Page} from '@/ui/Page'
import {usePageTitle} from '@/ui/page-title'
import {HardwareProductsPanel} from './HardwareProductsPanel'

// 乐牛：顶部导航里的「硬件产品」页面，维护设备列表「硬件产品」下拉的名单
export default function HardwareProductsPage() {
  const {t} = useTranslation()
  usePageTitle(t('Hardware Products'))
  return (
    <Page className='leniu-hardware-products' maxWidth={1100}>
      <Group justify='space-between' align='flex-start' mb='lg' wrap='nowrap'>
        <Group gap='md' wrap='nowrap'>
          <ThemeIcon size={44} radius='md' variant='light'>
            <IconCpu size={26} />
          </ThemeIcon>
          <div>
            <Title order={2}>{t('Hardware Products')}</Title>
            <Text size='sm' c='dimmed'>
              {t('Devices are labeled with one of these. Renaming also updates the devices already labeled.')}
            </Text>
          </div>
        </Group>
        <Anchor href='#/devices' size='sm'>
          <Group gap={4} wrap='nowrap'>
            <IconArrowLeft size={16} />
            {t('Back to devices')}
          </Group>
        </Anchor>
      </Group>
      <HardwareProductsPanel />
    </Page>
  )
}
