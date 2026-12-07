import {useEffect, useState} from 'react'
import {ActionIcon, Button, Group, Stack, Table, Text, TextInput} from '@mantine/core'
import {notifications} from '@mantine/notifications'
import {IconCheck, IconCpu, IconPencil, IconPlus, IconX} from '@tabler/icons-react'
import {
  addHardwareProduct,
  loadHardwareProducts,
  renameHardwareProduct,
  useHardwareProducts
} from '@/core/hardware-products'
import {useTranslation} from '@/core/i18n'
import {withErrorModal} from '@/ui/modals'
import {WidgetCard} from '@/ui/WidgetCard'

// 乐牛：硬件产品名单。设备列表的「硬件产品」只能从这里选；登录的人都能新增、改名，改名后已标的设备一起换
function ProductRow({name}: {name: string}) {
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
      }
    }
    finally {
      setSaving(false)
    }
  }

  return (
    <Table.Tr>
      <Table.Td>
        {draft === null ?
          <Text size='sm'>{name}</Text> :
          <TextInput
            size='xs'
            w={200}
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
      <Table.Td w={90}>
        <Group gap={4} justify='flex-end' wrap='nowrap'>
          {draft === null ?
            <ActionIcon variant='subtle' aria-label={t('Rename')} onClick={() => setDraft(name)}>
              <IconPencil size={16} />
            </ActionIcon> :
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
    <Stack gap='lg' className='stf-hardware-products'>
      <WidgetCard icon={IconCpu} title={t('Hardware Products')}>
        <Stack gap='md'>
          <Text size='sm' c='dimmed'>
            {t('Devices are labeled with one of these. Renaming also updates the devices already labeled.')}
          </Text>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              add()
            }}
          >
            <Group gap='xs'>
              <TextInput
                w={220}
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
          <Table striped highlightOnHover maw={420}>
            <Table.Tbody>
              {items.map((item) => <ProductRow key={item} name={item} />)}
            </Table.Tbody>
          </Table>
        </Stack>
      </WidgetCard>
    </Stack>
  )
}
