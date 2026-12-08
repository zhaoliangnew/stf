import {useMemo} from 'react'
import {Chip, Group, ScrollArea, Switch} from '@mantine/core'
import type {Device} from '@/core/devices/types'

// 乐牛：设备列表上方的硬件产品分组和「只看空闲」开关
export const ALL_HARDWARE = '__all__'
export const NO_HARDWARE = '__none__'

export function isIdleDevice(device: Device): boolean {
  return Boolean(device.present && device.ready && !device.owner && !device.leniu?.presence?.inUse)
}

export function matchHardware(device: Device, hardware: string): boolean {
  if (hardware === ALL_HARDWARE) {
    return true
  }
  const name = device.leniu?.hardware || ''
  return hardware === NO_HARDWARE ? !name : name === hardware
}

export function LeniuFilterBar({devices, hardware, onHardware, idleOnly, onIdleOnly}: {
  devices: Device[]
  hardware: string
  onHardware: (value: string) => void
  idleOnly: boolean
  onIdleOnly: (value: boolean) => void
}) {
  const groups = useMemo(() => {
    const counts = new Map<string, number>()
    let none = 0
    for (const device of devices) {
      const name = device.leniu?.hardware
      if (name) {
        counts.set(name, (counts.get(name) || 0) + 1)
      }
      else {
        none += 1
      }
    }
    const list = [...counts.entries()].sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({value: name, label: name, count}))
    if (none) {
      list.push({value: NO_HARDWARE, label: '未标硬件', count: none})
    }
    return [{value: ALL_HARDWARE, label: '全部', count: devices.length}, ...list]
  }, [devices])

  const idleCount = useMemo(
    () => devices.filter((device) => matchHardware(device, hardware) && isIdleDevice(device)).length
    , [devices, hardware]
  )

  return (
    <Group gap='md' wrap='nowrap' className='leniu-filter-bar' style={{minWidth: 0, flex: '1 1 320px'}}>
      <ScrollArea type='never' style={{minWidth: 0, flex: 1}}>
        <Chip.Group multiple={false} value={hardware} onChange={(value) => onHardware(value || ALL_HARDWARE)}>
          <Group gap={6} wrap='nowrap'>
            {groups.map((group) => (
              <Chip key={group.value} value={group.value} size='xs' variant='light' radius='sm'>
                {group.label} {group.count}
              </Chip>
            ))}
          </Group>
        </Chip.Group>
      </ScrollArea>
      <Switch
        size='sm'
        checked={idleOnly}
        onChange={(event) => onIdleOnly(event.currentTarget.checked)}
        label={`只看空闲 ${idleCount}`}
        style={{flexShrink: 0}}
      />
    </Group>
  )
}
