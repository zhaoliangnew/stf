import {useState} from 'react'
import {Button, Group, PasswordInput, TextInput, Title} from '@mantine/core'
import {IconUserPlus} from '@tabler/icons-react'
import {notifications} from '@mantine/notifications'
import {useTranslation} from '@/core/i18n'
import {usersApi} from '@/core/users-api'
import {withErrorModal} from '@/ui/modals'

// 乐牛：管理员建账号只填中文姓名；初始密码留空就用服务器配置的默认初始密码，本人第一次登录要改。
// 登录只用姓名，所以姓名不能重名；同名的加区分，如「王丽（测试）」
export const userNameRegex = /^[\p{L}\p{N}\-_.（）() ]{1,50}$/u
export const userNameRegexStr = String(userNameRegex)
export const minPasswordLength = 6

// 平台内部按邮箱认人；这个标识自动生成，用户看不到也不用记
export function newAccountEmail(): string {
  const random = Math.random().toString(36).slice(2, 6)
  return `u${Date.now().toString(36)}${random}@leniu.local`
}

export function CreateUserForm({onCreated, className}: {onCreated: () => void, className?: string | undefined}) {
  const {t} = useTranslation()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const nameValid = userNameRegex.test(name.trim())
  const passwordValid = password === '' || password.length >= minPasswordLength
  const valid = nameValid && passwordValid

  async function save() {
    const email = newAccountEmail()
    const trimmed = name.trim()
    setSaving(true)
    let result
    try {
      result = await withErrorModal(() => usersApi.createUser(trimmed, email))
      if (!result.error) {
        result = await withErrorModal(() => usersApi.setPassword(email, password))
      }
    }
    finally {
      setSaving(false)
    }
    if (!result.error) {
      notifications.show({color: 'green', message: t('Created {{name}}', {name: trimmed})})
      setName('')
      setPassword('')
      onCreated()
    }
  }

  return (
    <div className={className}>
      <Group gap='xs' mb='sm'>
        <IconUserPlus size={16} />
        <Title order={6}>{t('Create new user')}</Title>
      </Group>
      <form
        name='userForm'
        onSubmit={(event) => {
          event.preventDefault()
          if (valid && !saving) {
            save()
          }
        }}
      >
        <Group align='flex-start' gap='sm'>
          <TextInput
            size='xs'
            name='nameForm'
            label={t('Real name')}
            description={t('Used to sign in; must be unique')}
            required
            w={220}
            value={name}
            error={name && !nameValid ? true : null}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <PasswordInput
            size='xs'
            name='passwordForm'
            label={t('Initial password')}
            description={t('Leave empty to use the default initial password')}
            placeholder={t('Default initial password')}
            w={220}
            value={password}
            error={password && !passwordValid ? true : null}
            onChange={(event) => setPassword(event.currentTarget.value)}
            autoComplete='new-password'
          />
          <Button
            type='submit'
            size='xs'
            variant='filled'
            mt={42}
            disabled={!valid}
            loading={saving}
          >
            {t('Save')}
          </Button>
        </Group>
      </form>
    </div>
  )
}
