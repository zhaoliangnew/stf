import {useEffect, useState} from 'react'
import {Button, Group, Popover, Select, TextInput, Tooltip} from '@mantine/core'
import type {Device} from '@/core/devices/types'
import {addHardwareProduct, loadHardwareProducts, useHardwareProducts} from '@/core/hardware-products'
import {useTranslation} from '@/core/i18n'
import {leniuApi} from '@/core/leniu-api'
import {withErrorModal} from '@/ui/modals'
import classes from './HardwareCell.module.css'

const ADD = '__leniu_add__'

// 乐牛：硬件产品一列，登录的人都能从下拉里选，选完就保存；最后一项可以新增。
// 没人标过的是按装的 App 猜的，显示灰色「出入库秤?」
export function HardwareCell({device}: {device: Device}) {
  const {t} = useTranslation()
  const items = useHardwareProducts((state) => state.items)
  const [saved, setSaved] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const hardware = saved ?? device.leniu?.hardware ?? null
  const guessed = saved === null && device.leniu?.hardwareSource !== 'manual'

  useEffect(() => {
    loadHardwareProducts().catch(() => undefined)
  }, [])

  async function label(value: string) {
    setSaving(true)
    try {
      const result = await withErrorModal(() => leniuApi.setHardware(device.serial, value))
      if (!result.error) {
        setSaved(value)
      }
    }
    finally {
      setSaving(false)
    }
  }

  async function choose(value: string | null) {
    if (value === ADD) {
      setNewName('')
      setAdding(true)
      return
    }
    if (!value || (value === hardware && !guessed)) {
      return
    }
    await label(value)
  }

  async function addAndLabel() {
    const name = newName.trim()
    if (!name) {
      return
    }
    const result = await withErrorModal(() => addHardwareProduct(name))
    if (!result.error) {
      setAdding(false)
      await label(name)
    }
  }

  const data = [...items, {value: ADD, label: t('+ Add hardware product')}]
  const select = (
    <Select
      size='xs'
      w={130}
      data={data}
      value={hardware && items.includes(hardware) ? hardware : null}
      placeholder={guessed && hardware ? `${hardware}?` : t('Choose')}
      onChange={choose}
      disabled={saving}
      allowDeselect={false}
      checkIconPosition='right'
      aria-label={t('Hardware Product')}
      className={guessed ? classes.guessed : undefined}
      comboboxProps={{withinPortal: true}}
    />
  )

  return (
    <Popover opened={adding} onChange={setAdding} position='bottom-start' withArrow trapFocus>
      <Popover.Target>
        <div>
          {guessed && hardware ?
            <Tooltip label={t('Guessed from the installed app. Choose to confirm.')}>{select}</Tooltip> :
            select}
        </div>
      </Popover.Target>
      <Popover.Dropdown>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            addAndLabel()
          }}
        >
          <Group gap='xs' wrap='nowrap'>
            <TextInput
              size='xs'
              w={150}
              value={newName}
              maxLength={20}
              placeholder={t('New hardware product')}
              onChange={(event) => setNewName(event.currentTarget.value)}
              data-autofocus
            />
            <Button type='submit' size='compact-xs' disabled={!newName.trim()}>{t('Add')}</Button>
          </Group>
        </form>
      </Popover.Dropdown>
    </Popover>
  )
}
