import {memo, useMemo, useState, type MouseEvent} from 'react'
import {Badge, Group, Loader, Stack, Text, Tooltip} from '@mantine/core'
import {IconUser} from '@tabler/icons-react'
import {createControl} from '@/core/control'
import type {Device} from '@/core/devices/types'
import {controlHref, type DeviceActions} from './device-actions'
import {StatusButton} from './cells'
import {devicePurpose, formatAgo, formatOccupiedFor, occupiedSince, ownerName} from './columns'
import {DeviceContextMenu} from './DeviceContextMenu'
import {DeviceImage} from '@/ui/DeviceImage'
import {IosHealthBadge} from '@/ui/IosDeviceHealth'
import classes from './DeviceList.module.css'

// 乐牛：卡片上显示硬件产品、主板 · IP、现在谁在用 / 现场使用、最近操作
function hardwareTitle(device: Device): string {
  const leniu = device.leniu
  if (!leniu?.hardware) {
    return device.present ? '未标硬件' : device.enhancedName
  }
  return leniu.hardwareSource === 'manual' ? leniu.hardware : `${leniu.hardware}?`
}

function boardText(device: Device): string {
  const leniu = device.leniu
  return [leniu?.boardVendor, leniu?.boardModel].filter(Boolean).join(' ') || device.enhancedModel
}

function ipText(device: Device): string {
  return device.leniu?.ip || device.serial.split(':')[0] || ''
}

// 状态小标签：空闲（绿）、现场使用（橙）、被占用（红）、离线（灰）；文字尽量短，完整原因放悬停提示
function tileStatus(device: Device): {label: string, color: string, detail: string} {
  if (!device.present) {
    return {label: '离线', color: 'gray', detail: '离线'}
  }
  const since = occupiedSince(device)
  const duration = since ? formatOccupiedFor(since) : ''
  if (device.owner) {
    const usage = device.usage === 'automation' ? 'AI 测试' : '远程使用'
    return {
      label: [ownerName(device), usage, duration].filter(Boolean).join(' · ')
      , color: 'red'
      , detail: devicePurpose(device)
    }
  }
  const presence = device.leniu?.presence
  if (presence?.inUse) {
    const reason = presence.reason?.includes('投屏') ? '投屏中' : '有人操作'
    return {
      label: ['现场', reason, duration].filter(Boolean).join(' · ')
      , color: 'orange'
      , detail: devicePurpose(device)
    }
  }
  return {label: '空闲', color: 'green', detail: '空闲，可以占用'}
}

function TileMeta({device}: {device: Device}) {
  const status = tileStatus(device)
  const lastTouch = formatAgo(device.leniu?.lastTouchAt)
  return (
    <Stack gap={4} align='center' className={classes.tileMeta}>
      <Tooltip label={status.detail} withArrow>
        <Badge size='sm' variant='light' color={status.color} maw='100%'
          styles={{label: {textTransform: 'none', overflow: 'hidden', textOverflow: 'ellipsis'}}}>
          {status.label}
        </Badge>
      </Tooltip>
      {lastTouch && <Text size='xs' c='dimmed'>最近操作 {lastTouch}</Text>}
    </Stack>
  )
}

const DeviceTile = memo(function DeviceTile({device, actions}: {
  device: Device
  actions: DeviceActions
}) {
  const [pending, setPending] = useState(false)
  const control = useMemo(() => (device.using ? createControl(device, device.channel) : null), [device])

  function open(event: MouseEvent) {
    const result = actions.open(event, device)
    if (result) {
      setPending(true)
      result.finally(() => setPending(false))
    }
  }

  const content = (
    <>
      <div className={`device-photo-small ${classes.photo}`}>
        <DeviceImage src={device.enhancedImage120} alt='' loading='lazy' />
      </div>
      <div className={`device-name ${device.state === 'available' ? 'state-available' : ''} ${classes.name}`}
        title={device.enhancedName}>
        {hardwareTitle(device)}
      </div>
      <Text size='xs' c='dimmed' truncate className={classes.model} title={boardText(device)}>
        {boardText(device)}
      </Text>
      <Text size='xs' c='dimmed' truncate className={classes.model}>
        {ipText(device)}
      </Text>
      <TileMeta device={device} />
    </>
  )

  const tileClasses = [
    classes.tile
    , (device.usable || device.state === 'automation') ? '' : `device-is-busy ${classes.unusable}`
    , device.using ? classes.using : ''
  ].join(' ')

  const tile = (
    <li className={tileClasses} title={device.provider?.name}>
      <div className={classes.tileBody}>
        {(device.usable || device.state === 'automation') ?
          <a href={controlHref(device)} className={classes.tileLink} onClick={open}>
            {content}
          </a> :
          <div className={classes.tileLink}>{content}</div>}
        <IosHealthBadge device={device} />
      </div>
      <div className={classes.tileFooter}>
        <StatusButton device={device} actions={actions} />
        {device.owner && (
          <Group gap={4} wrap='nowrap' className={classes.owner}>
            <IconUser size={12} />
            <Text size='xs' truncate>{device.owner.name || device.owner.email}</Text>
          </Group>
        )}
      </div>
      {pending && (
        <div className={classes.pending}>
          <Loader size='sm' />
        </div>
      )}
    </li>
  )

  if (!control) {
    return tile
  }

  return (
    <DeviceContextMenu device={device} control={control} onStopUsing={() => actions.stop(device)}>
      {tile}
    </DeviceContextMenu>
  )
})

export function DeviceIconsView({devices, actions}: {devices: Device[], actions: DeviceActions}) {
  return (
    <ul className={`devices-icon-view ${classes.grid}`}>
      {devices.map((device) => <DeviceTile key={device.serial} device={device} actions={actions} />)}
    </ul>
  )
}
