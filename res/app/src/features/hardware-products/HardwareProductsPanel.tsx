import {useEffect, useState} from 'react'
import {ActionIcon, Badge, Button, Group, Stack, Table, Text, TextInput, Tooltip} from '@mantine/core'
import {notifications} from '@mantine/notifications'
import {IconCheck, IconPencil, IconPlus, IconTrash, IconX} from '@tabler/icons-react'
import {
  addHardwareProduct,
  deleteHardwareProduct,
  loadHardwareProducts,
  renameHardwareProduct,
  useHardwareProducts
} from '@/core/hardware-products'
import {useTranslation} from '@/core/i18n'
import {withErrorModal} from '@/ui/modals'

// 乐牛：硬件产品名单。设备列表的「硬件产品」只能从这里选；登录的人都能新增、改名、删除。
// 改名后已标的设备一起换；还有设备标着的不能删
function ProductRow({name, count}: {name: string, count: number}) {
  const {t} = useTranslation()
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function save() {
    const to = (draft || '').trim()
    if (!to || to === name) {
      setDraft(null)
      return
    }
    setSaving(true)
    try {
      const result = await withErrorModal(() => renameHardwareProduct(name, to))
      if (!result.error) {
        notifications.show({color: 'green', message: t('Renamed {{from}} to {{to}}', {from: name, to})})
        setDraft(null)
        loadHardwareProducts(true).catch(() => undefined)
      }
    }
    finally {
      setSaving(false)
    }
  }

  async function remove() {
    const result = await withErrorModal(() => deleteHardwareProduct(name))
    if (!result.error) {
      notifications.show({color: 'green', message: t('Deleted {{name}}', {name})})
    }
  }

  return (
    <Table.Tr>
      <Table.Td>
        {draft === null ?
          <Text size='sm'>{name}</Text> :
          <TextInput
            size='xs'
            w={220}
            autoFocus
            maxLength={20}
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                save()
              }
              else if (event.key === 'Escape') {
                setDraft(null)
              }
            }}
          />}
      </Table.Td>
      <Table.Td w={140}>
        <Badge variant='light' color={count ? 'blue' : 'gray'}>
          {t('{{count}} devices', {count})}
        </Badge>
      </Table.Td>
      <Table.Td w={110}>
        <Group gap={4} justify='flex-end' wrap='nowrap'>
          {draft === null ?
            <>
              <Tooltip label={t('Rename')}>
                <ActionIcon variant='subtle' aria-label={t('Rename')} onClick={() => setDraft(name)}>
                  <IconPencil size={16} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={count ? t('Change the devices labeled with it first') : t('Delete')}>
                <ActionIcon variant='subtle' color='red' aria-label={t('Delete')} disabled={count > 0}
                  onClick={remove}>
                  <IconTrash size={16} />
                </ActionIcon>
              </Tooltip>
            </> :
            <>
              <ActionIcon variant='light' color='green' loading={saving} aria-label={t('Save')} onClick={save}>
                <IconCheck size={16} />
              </ActionIcon>
              <ActionIcon variant='light' color='gray' aria-label={t('Cancel')} onClick={() => setDraft(null)}>
                <IconX size={16} />
              </ActionIcon>
            </>}
        </Group>
      </Table.Td>
    </Table.Tr>
  )
}

export function HardwareProductsPanel() {
  const {t} = useTranslation()
  const items = useHardwareProducts((state) => state.items)
  const counts = useHardwareProducts((state) => state.counts)
  const [name, setName] = useState('')
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    loadHardwareProducts(true).catch(() => undefined)
  }, [])

  async function add() {
    const trimmed = name.trim()
    if (!trimmed) {
      return
    }
    setAdding(true)
    try {
      const result = await withErrorModal(() => addHardwareProduct(trimmed))
      if (!result.error) {
        notifications.show({color: 'green', message: t('Added {{name}}', {name: trimmed})})
        setName('')
      }
    }
    finally {
      setAdding(false)
    }
  }

  return (
    <Stack gap='md' className='stf-hardware-products'>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          add()
        }}
      >
        <Group gap='xs'>
          <TextInput
            w={260}
            maxLength={20}
            placeholder={t('New hardware product')}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <Button type='submit' leftSection={<IconPlus size={16} />} loading={adding} disabled={!name.trim()}>
            {t('Add')}
          </Button>
        </Group>
      </form>
      <Table striped highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('Hardware Product')}</Table.Th>
            <Table.Th>{t('Devices labeled')}</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {items.map((item) => <ProductRow key={item} name={item} count={counts[item] || 0} />)}
        </Table.Tbody>
      </Table>
    </Stack>
  )
}
