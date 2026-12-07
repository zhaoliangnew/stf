import {CopyButton, Text, Tooltip, UnstyledButton} from '@mantine/core'
import {useTranslation} from '@/core/i18n'

// 乐牛：SN、KEY、IP 点一下就复制
export function CopyCell({value}: {value: string}) {
  const {t} = useTranslation()
  if (!value) {
    return null
  }
  return (
    <CopyButton value={value} timeout={1500}>
      {({copied, copy}) => (
        <Tooltip label={copied ? t('Copied') : t('Click to copy')} withArrow {...(copied ? {color: 'teal'} : {})}>
          <UnstyledButton
            onClick={(event) => {
              event.stopPropagation()
              copy()
            }}
            className='leniu-copy'
          >
            <Text size='sm' {...(copied ? {c: 'teal'} : {})} style={{cursor: 'copy'}}>{value}</Text>
          </UnstyledButton>
        </Tooltip>
      )}
    </CopyButton>
  )
}
