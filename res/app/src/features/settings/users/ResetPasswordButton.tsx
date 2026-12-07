import {useState} from 'react'
import {ActionIcon, Button, Group, PasswordInput, Popover, Stack, Text, Tooltip} from '@mantine/core'
import {notifications} from '@mantine/notifications'
import {IconKey} from '@tabler/icons-react'
import {useTranslation} from '@/core/i18n'
import {usersApi} from '@/core/users-api'
import {withErrorModal} from '@/ui/modals'
import {minPasswordLength} from './CreateUserForm'

// 乐牛：管理员给忘了密码的人重置密码
export function ResetPasswordButton({email, name}: {email: string, name: string}) {
  const {t} = useTranslation()
  const [opened, setOpened] = useState(false)
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const valid = password === '' || password.length >= minPasswordLength

  async function save() {
    setSaving(true)
    try {
      const result = await withErrorModal(() => usersApi.setPassword(email, password))
      if (!result.error) {
        notifications.show({color: 'green', message: t('Password reset for {{name}}', {name})})
        setPassword('')
        setOpened(false)
      }
    }
    finally {
      setSaving(false)
    }
  }

  return (
    <Popover opened={opened} onChange={setOpened} position='bottom-end' withArrow trapFocus>
      <Popover.Target>
        <Tooltip label={t('Reset password')}>
          <ActionIcon
            variant='subtle'
            aria-label={t('Reset password')}
            className='user-reset-password'
            onClick={() => setOpened((value) => !value)}
          >
            <IconKey size={16} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (valid && !saving) {
              save()
            }
          }}
        >
          <Stack gap='xs' w={240}>
            <Text size='sm'>{t('New password for {{name}}', {name})}</Text>
            <Text size='xs' c='dimmed'>{t('Changed by the user on first sign-in')}</Text>
            <PasswordInput
              size='xs'
              value={password}
              onChange={(event) => setPassword(event.currentTarget.value)}
              placeholder={t('Leave empty to use the default initial password')}
              autoComplete='new-password'
              data-autofocus
            />
            <Group justify='flex-end'>
              <Button type='submit' size='compact-xs' disabled={!valid} loading={saving}>
                {t('Save')}
              </Button>
            </Group>
          </Stack>
        </form>
      </Popover.Dropdown>
    </Popover>
  )
}
