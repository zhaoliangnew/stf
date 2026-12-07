import {Group, Text} from '@mantine/core'
import type {Device} from '@/core/devices/types'
import {useTranslation} from '@/core/i18n'
import {CopyCell} from '@/features/device-list/CopyCell'

// 乐牛：设备控制页顶部显示硬件产品、主板、SN、KEY、IP；SN、KEY、IP 点一下就复制
export function LeniuDeviceInfo({device}: {device: Device}) {
  const {t} = useTranslation()
  const leniu = device.leniu || {}
  const board = [leniu.boardVendor, leniu.boardModel].filter(Boolean).join(' ')
  const ip = leniu.ip || device.serial.split(':')[0] || ''
  const items: Array<{label: string, value: string, copy?: boolean}> = [
    {label: t('Hardware Product'), value: leniu.hardware || ''}
    , {label: t('Board'), value: board}
    , {label: 'SN', value: leniu.sn || '', copy: true}
    , {label: 'KEY', value: leniu.deviceKey || '', copy: true}
    , {label: 'IP', value: ip, copy: true}
  ]
  return (
    <Group gap='lg' wrap='wrap' className='leniu-device-info' style={{rowGap: 4}}>
      {items.filter((item) => item.value).map((item) => (
        <Group key={item.label} gap={4} wrap='nowrap'>
          <Text size='xs' c='dimmed' style={{whiteSpace: 'nowrap'}}>{item.label}</Text>
          {item.copy ?
            <CopyCell value={item.value} /> :
            <Text size='sm' style={{whiteSpace: 'nowrap'}}>{item.value}</Text>}
        </Group>
      ))}
    </Group>
  )
}
