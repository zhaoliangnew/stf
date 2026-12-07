import {useState} from 'react'
import {Button, Group, PasswordInput} from '@mantine/core'
import {notifications} from '@mantine/notifications'
import {IconKey} from '@tabler/icons-react'
import {useTranslation} from '@/core/i18n'
import {usersApi} from '@/core/users-api'
import {withErrorModal} from '@/ui/modals'
import {minPasswordLength} from '../users/CreateUserForm'
import {SettingRow} from '../SettingRow'

// 乐牛：自己改登录密码
export function ChangePasswordSetting() {
  const {t} = useTranslation()
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const valid = oldPassword.length > 0 && newPassword.length >= minPasswordLength

  async function save() {
    setSaving(true)
    try {
      const result = await withErrorModal(() => usersApi.changeMyPassword(oldPassword, newPassword))
      if (!result.error) {
        notifications.show({color: 'green', message: t('Password changed')})
        setOldPassword('')
        setNewPassword('')
      }
    }
    finally {
      setSaving(false)
    }
  }

  return (
    <SettingRow
      icon={<IconKey size={20} />}
      label={t('Change password')}
      description={t('At least {{count}} characters', {count: minPasswordLength})}
      className='stf-change-password'
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (valid && !saving) {
            save()
          }
        }}
      >
        <Group gap='xs' wrap='nowrap'>
          <PasswordInput
            aria-label={t('Current password')}
            placeholder={t('Current password')}
            value={oldPassword}
            onChange={(event) => setOldPassword(event.currentTarget.value)}
            autoComplete='current-password'
            w={160}
          />
          <PasswordInput
            aria-label={t('New password')}
            placeholder={t('New password')}
            value={newPassword}
            onChange={(event) => setNewPassword(event.currentTarget.value)}
            autoComplete='new-password'
            w={160}
          />
          <Button type='submit' disabled={!valid} loading={saving}>
            {t('Save')}
          </Button>
        </Group>
      </form>
    </SettingRow>
  )
}
