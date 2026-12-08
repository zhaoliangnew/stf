import {useState, type ReactNode} from 'react'
import {
  Alert, Anchor, Badge, Button, Code, Group, List, Paper, Stack, Tabs, Text, TextInput, ThemeIcon, Title
} from '@mantine/core'
import {IconAlertTriangle, IconKey, IconRobot} from '@tabler/icons-react'
import {emit, useSocketEvent} from '@/core/socket'
import {CopyButton} from '@/ui/CopyButton'
import {Page} from '@/ui/Page'
import {usePageTitle} from '@/ui/page-title'

// 乐牛：「AI 接入」页面。说明平台的用途，帮每个人生成自己的凭证，并给出已经填好凭证的 Claude Code / Codex 接入命令

const SERVER_NAME = 'leniu-devices'

function Step({index, title, children}: {index: number, title: string, children: ReactNode}) {
  return (
    <Paper withBorder radius='md' p='lg'>
      <Group gap='sm' mb='sm' wrap='nowrap'>
        <Badge size='lg' circle>{index}</Badge>
        <Title order={4}>{title}</Title>
      </Group>
      {children}
    </Paper>
  )
}

function Command({value}: {value: string}) {
  return (
    <Group gap='xs' wrap='nowrap' align='flex-start'>
      <Code block style={{flex: 1, whiteSpace: 'pre-wrap', wordBreak: 'break-all'}}>{value}</Code>
      <CopyButton value={value} variant='light' />
    </Group>
  )
}

export default function AiAccessPage() {
  usePageTitle('AI 接入')
  const [token, setToken] = useState('')
  const [generating, setGenerating] = useState(false)
  const mcpUrl = `${window.location.origin}/mcp`
  const shown = token.trim() || '你的凭证'

  useSocketEvent('user.keys.accessToken.generated', (generated: {tokenId: string}) => {
    setToken(generated.tokenId)
    setGenerating(false)
  })

  function generate() {
    setGenerating(true)
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ')
    emit('user.keys.accessToken.generate', {title: `AI 接入 ${stamp}`})
  }

  const claude = `claude mcp add --transport http -s user ${SERVER_NAME} ${mcpUrl} ` +
    `--header "Authorization: Bearer ${shown}"`
  const codexEnv = `echo 'export LENIU_STF_TOKEN=${shown}' >> ~/.zshrc && source ~/.zshrc`
  const codex = `codex mcp add ${SERVER_NAME} --url ${mcpUrl} --bearer-token-env-var LENIU_STF_TOKEN`
  const generic = JSON.stringify({
    mcpServers: {[SERVER_NAME]: {type: 'http', url: mcpUrl, headers: {Authorization: `Bearer ${shown}`}}}
  }, null, 2)

  return (
    <Page className='leniu-ai-access' maxWidth={1000}>
      <Stack gap='lg'>
        <Group gap='md' wrap='nowrap'>
          <ThemeIcon size={44} radius='md' variant='light'>
            <IconRobot size={26} />
          </ThemeIcon>
          <div>
            <Title order={2}>AI 接入</Title>
            <Text size='sm' c='dimmed'>
              让 Claude Code、Codex 这类 AI 自己找空闲设备做自动化测试，不用人工指定用哪台
            </Text>
          </div>
        </Group>

        <Paper withBorder radius='md' p='lg'>
          <Title order={4} mb='xs'>这是做什么的</Title>
          <Text size='sm'>
            平台会自动发现局域网里的安卓设备，知道每台是什么硬件产品、谁在用、现场有没有人在操作。
            AI 接入后，你只要说「找台空闲的出入库秤做测试」，它就会自己挑一台空闲的设备、占用、通过远程 adb 测试，
            测完自动释放。设备被占用时，屏幕顶部显示是谁在用，现场触摸会被锁住，释放后恢复。
          </Text>
        </Paper>

        <Step index={1} title='生成你的凭证'>
          <Stack gap='sm'>
            <Text size='sm'>
              凭证代表你自己的账号，AI 占用设备时显示的是你的名字。每个人用自己的，不要外发。
            </Text>
            <Group gap='sm'>
              <Button leftSection={<IconKey size={16} />} onClick={generate} loading={generating}>
                生成新凭证
              </Button>
              <Text size='sm' c='dimmed'>或者粘贴已有的凭证：</Text>
              <TextInput
                style={{flex: 1, minWidth: 220}}
                placeholder='粘贴凭证'
                value={token}
                onChange={(event) => setToken(event.currentTarget.value)}
              />
            </Group>
            {token && (
              <Alert color='orange' variant='light' icon={<IconAlertTriangle size={18} />}>
                凭证只显示这一次，离开页面就看不到了。下面的命令已经填好凭证，直接复制执行。
                以后要删除或查看凭证名称，到 <Anchor href='#/settings/keys'>设置 → 密钥</Anchor>。
              </Alert>
            )}
          </Stack>
        </Step>

        <Step index={2} title='把平台接到你的 AI 工具'>
          <Tabs defaultValue='claude'>
            <Tabs.List mb='md'>
              <Tabs.Tab value='claude'>Claude Code</Tabs.Tab>
              <Tabs.Tab value='codex'>Codex</Tabs.Tab>
              <Tabs.Tab value='other'>其他工具</Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel value='claude'>
              <Stack gap='xs'>
                <Text size='sm'>在终端执行：</Text>
                <Command value={claude} />
              </Stack>
            </Tabs.Panel>
            <Tabs.Panel value='codex'>
              <Stack gap='xs'>
                <Text size='sm'>在终端依次执行（第一条把凭证存到环境变量，Codex 从这里读）：</Text>
                <Command value={codexEnv} />
                <Command value={codex} />
              </Stack>
            </Tabs.Panel>
            <Tabs.Panel value='other'>
              <Stack gap='xs'>
                <Text size='sm'>
                  支持 MCP（HTTP 方式）的工具，比如 Cursor，把下面这段加到它的 MCP 配置里：
                </Text>
                <Command value={generic} />
              </Stack>
            </Tabs.Panel>
          </Tabs>
        </Step>

        <Step index={3} title='开始用'>
          <Stack gap='xs'>
            <Text size='sm'>重新开一个 AI 会话，直接用中文说，比如：</Text>
            <List size='sm' spacing={4}>
              <List.Item>找台空闲的出入库秤做测试</List.Item>
              <List.Item>测出入库秤串口读卡器（会按备注找读卡器是串口的那台）</List.Item>
              <List.Item>用 3576 主板的网关跑一下登录流程</List.Item>
              <List.Item>我现在占用了哪些设备？都释放掉</List.Item>
            </List>
            <Text size='sm' c='dimmed'>
              第一次连远程 adb 时，AI 会自动把你电脑的 adb 公钥登记到你的账号，之后就不用了。
            </Text>
          </Stack>
        </Step>

        <Paper withBorder radius='md' p='lg'>
          <Title order={4} mb='xs'>让 AI 找得准</Title>
          <List size='sm' spacing={4}>
            <List.Item>
              AI 按「硬件产品」找设备。在 <Anchor href='#/devices'>设备列表</Anchor> 里给自己的设备选好硬件产品，
              带「?」的是系统按装的 App 猜的，请确认一下
            </List.Item>
            <List.Item>
              设备有特殊的地方写在「备注」里，比如「读卡器是串口的」「没接秤」，AI 会按备注挑设备
            </List.Item>
            <List.Item>
              要长时间手动调试的设备，在网页上点「使用」占住，免得被 AI 占走；用完点「停止使用」
            </List.Item>
          </List>
        </Paper>

        <Paper withBorder radius='md' p='lg'>
          <Title order={4} mb='xs'>AI 能做的事</Title>
          <List size='sm' spacing={4}>
            <List.Item>查设备：按硬件产品、主板、备注关键词筛选，看哪台空闲、谁在用</List.Item>
            <List.Item>占用：只能占空闲的设备，现场有人在用的（投屏、刚碰过屏幕）不会占；带时长，到时自动收回</List.Item>
            <List.Item>远程 adb：占用后给出远程 adb 地址，AI 装包、跑测试</List.Item>
            <List.Item>释放：测完马上释放，触摸锁和屏幕提示条自动去掉</List.Item>
          </List>
        </Paper>
      </Stack>
    </Page>
  )
}
