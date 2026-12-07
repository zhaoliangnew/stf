import {useState, type FormEvent} from 'react'
import {
  Alert
  , Anchor
  , Box
  , Button
  , Center
  , Group
  , Paper
  , PasswordInput
  , Stack
  , Text
  , TextInput
  , Title
  , Tooltip
} from '@mantine/core'
import {IconAlertCircle, IconLock, IconUser} from '@tabler/icons-react'
import {api, ApiError} from '@/core/api'
import {useContactEmail} from '@/core/contact'
import {useTranslation} from '@/core/i18n'
import {StfLogo} from '@/ui/StfLogo'
import classes from './SignInForm.module.css'

type Mode = 'mock' | 'ldap'

type SignInError = 'invalid' | 'incorrect' | 'locked' | 'duplicate' | 'weak' | 'mismatch' | 'server' | null

export function SignInForm({mode}: {mode: Mode}) {
  const {t} = useTranslation()
  const [username, setUsername] = useState('')
  const [secret, setSecret] = useState('')
  const [touched, setTouched] = useState({username: false, secret: false})
  const [error, setError] = useState<SignInError>(null)
  const [submitting, setSubmitting] = useState(false)
  const contactEmail = useContactEmail()

  // 乐牛：mock 模式改成平台自己的账号密码登录（见 lib/units/auth/mock.ts）
  const [lockedMinutes, setLockedMinutes] = useState(0)
  const usernameError = touched.username && !username ?
    t(mode === 'mock' ? 'Please enter your name' : 'Please enter your LDAP username') :
    null

  const secretError = touched.secret && !secret ? t('Please enter your password') : null

  // 乐牛：管理员设的初始密码，第一次登录要先改成自己的
  const [mustChange, setMustChange] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [minLength, setMinLength] = useState(6)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setTouched({username: true, secret: true})
    if (!username || !secret) {
      setError('invalid')
      return
    }
    if (mustChange) {
      if (newPassword.length < minLength || newPassword === secret) {
        setError('weak')
        return
      }
      if (newPassword !== confirmPassword) {
        setError('mismatch')
        return
      }
    }
    setSubmitting(true)
    const body = mustChange ? {username, password: secret, newPassword} : {username, password: secret}
    try {
      const response = await api.post<{redirect: string}>(`/auth/api/v1/${mode}`, body)
      setError(null)
      window.location.replace(response.redirect)
    }
    catch (caught) {
      const code = caught instanceof ApiError ? caught.data?.error : null
      if (code === 'ValidationError') {
        setError('invalid')
      }
      else if (code === 'InvalidCredentialsError') {
        setError('incorrect')
      }
      else if (code === 'MustChangePasswordError') {
        setMinLength(Number((caught as ApiError).data?.minLength) || 6)
        setMustChange(true)
        setError(null)
      }
      else if (code === 'WeakNewPasswordError') {
        setError('weak')
      }
      else if (code === 'DuplicateNameError') {
        setError('duplicate')
      }
      else if (code === 'LockedError') {
        setLockedMinutes(Number((caught as ApiError).data?.minutes) || 10)
        setError('locked')
      }
      else {
        setError('server')
      }
      setSubmitting(false)
    }
  }

  const errorText = {
    invalid: t('Check errors below')
    , incorrect: t('Incorrect name or password')
    , locked: t('Too many wrong passwords. Try again in {{minutes}} minutes.'
      , {minutes: lockedMinutes})
    , duplicate: t('More than one person has this name. Ask the administrator.')
    , weak: t('New password needs at least {{count}} characters and must differ from the old one'
      , {count: minLength})
    , mismatch: t('The two new passwords do not match')
    , server: t('Server error. Check log output.')
  }

  return (
    <Center className={classes.page}>
      <Paper className={classes.card} shadow='xl' p='xl' withBorder>
        <Stack align='center' gap='xs' mb='lg'>
          <StfLogo size={88} alt='DeviceFarmer' />
          <Title order={2}>{t('Smartphone Test Farm')}</Title>
          <Text c='dimmed' size='sm'>
            {mode === 'ldap' ?
              t('Sign in with your LDAP account') :
              t('Sign in with the account your administrator gave you')}
          </Text>
        </Stack>
        <form name='signin' noValidate onSubmit={submit}>
          <Stack>
            {error && (
              <Alert color='red' variant='light' icon={<IconAlertCircle size={18} />}
                className='alert alert-danger'>
                {errorText[error]}
              </Alert>
            )}
            <TextInput
              name='username'
              label={mode === 'mock' ? t('Real name') : t('LDAP Username')}
              placeholder={mode === 'mock' ? t('Real name placeholder') : t('LDAP Username')}
              leftSection={<IconUser size={16} />}
              value={username}
              onChange={(event) => setUsername(event.currentTarget.value)}
              onBlur={() => setTouched((state) => ({...state, username: true}))}
              error={usernameError}
              autoComplete='off'
              autoCapitalize='off'
              autoCorrect='off'
              spellCheck={false}
              required
              size='md'
            />
            <PasswordInput
              name='password'
              label={t('Password')}
              placeholder={t('Password')}
              leftSection={<IconLock size={16} />}
              value={secret}
              onChange={(event) => setSecret(event.currentTarget.value)}
              onBlur={() => setTouched((state) => ({...state, secret: true}))}
              error={secretError}
              autoComplete='section-login current-password'
              required
              size='md'
            />
            {mustChange && (
              <>
                <Alert color='orange' variant='light' icon={<IconAlertCircle size={18} />}>
                  {t('First sign-in: change the initial password before continuing')}
                </Alert>
                <PasswordInput
                  name='newPassword'
                  label={t('New password')}
                  placeholder={t('At least {{count}} characters', {count: minLength})}
                  leftSection={<IconLock size={16} />}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.currentTarget.value)}
                  autoComplete='new-password'
                  required
                  size='md'
                  data-autofocus
                />
                <PasswordInput
                  name='confirmPassword'
                  label={t('Confirm new password')}
                  leftSection={<IconLock size={16} />}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.currentTarget.value)}
                  autoComplete='new-password'
                  required
                  size='md'
                />
              </>
            )}
            <Button type='submit' size='md' variant='filled' fullWidth loading={submitting}>
              {mustChange ? t('Change password and log in') : t('Log In')}
            </Button>
          </Stack>
        </form>
        <Box mt='lg'>
          <Group justify='center'>
            {contactEmail ?
              <Tooltip label={t('Write a mail to the support team')}>
                <Anchor href={`mailto:${contactEmail}`} size='sm' c='dimmed'>
                  {t('Contact Support')}
                </Anchor>
              </Tooltip> :
              <Text size='sm' c='dimmed'>{t('Contact Support')}</Text>}
          </Group>
        </Box>
      </Paper>
    </Center>
  )
}
