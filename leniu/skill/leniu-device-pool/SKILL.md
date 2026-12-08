---
name: leniu-device-pool
description: 安卓设备调试平台（局域网真机池）：按硬件（出入库秤、取餐柜、网关……）查哪些设备空闲、占用一台做自动化测试、拿远程 adb、测完释放。AI 要上真机测试、用户说「找台空闲的 xx 设备」「有哪些 xx 能用」「占用 / 释放设备」「平台上的设备」时使用；跟 leniu-android-auto-test 的真机层配合用。不要直接 adb connect 设备 IP 绕过平台。
---

# 安卓设备调试平台：占用空闲设备

平台会自动发现局域网里的设备，显示每台是什么硬件（人在平台上标的；没标过的按装的 App 猜，带「?」）、主板、App 版本、SN、KEY、IP，并判断现场有没有人在用（最近碰过屏幕、在投屏）。AI 只能占用**空闲**的设备，占用时设备屏幕顶部会显示「谁 · AI 自动化测试中 · 已用多久 · 请勿操作」。

## 规则

- **只通过平台占用设备**，用平台给的远程 adb 地址操作。不要自己 `adb connect 设备IP:5555`，也不要动别人占用的、现场有人用的设备。
- **按硬件找设备**（一块硬件能装不同的 App，所以按硬件找，不按装了什么 App 找）。要测哪种硬件：
  1. 用户说了就按用户说的（「找台网关」→ `--hardware 网关`）。
  2. 没说就看当前仓库的 `applicationId` 对应哪种硬件：

     | applicationId | 硬件 |
     |---|---|
     | net.xnzn.app_cheng | 出入库秤 |
     | net.xnzn.app_kitchen_gateway | 网关 |
     | net.xnzn.app.diningcab | 取餐柜 |
     | net.xnzn.app.app_fresh_cabinet | 生鲜柜 |
     | net.xnzn.app.selfdevice | 自助机 |
     | net.xnzn.app_retention_sample_weight | 留样秤 |
     | net.xnzn.app_bind_alipay | 取盘机 / 录盘机 / 结算机，看需求是哪种，判断不了就问用户 |
     | 其他 | 问用户 |
  3. 用户指定主板就加 `--board 3576`。
  4. 占用到的设备上现在装的可能不是要测的 App，按测试需要自己装包；测完装回原来的版本（`acquire` 输出里有原来的 App 版本）。
- **看备注挑设备**。备注写的是这台设备的特殊之处（如「读卡器是串口的」「接了 USB 扫码枪」「没接秤」），由人在平台上手写。
  1. 用户提到外设、接口、特殊配置时，把要求拆成几个关键词用 `--note`，备注里**全部包含**才匹配：「测试出入库秤串口读卡器」→ `--hardware 出入库秤 --note 串口 --note 读卡器`。关键词要短（「串口」「读卡器」），别用整句，备注写法不固定。
  2. 筛出来没有符合的：不要随便挑一台凑数，把这类硬件的设备和备注列给用户，问用哪台，或者请人去平台上补备注。
  3. 没提特殊要求时也要看一眼 `list` 里的备注，别挑到明显不合适的（如备注「没接秤」却要测称重）。
- **占用要带时长**（默认 60 分钟），到时平台自动收回。测完**马上释放**，中途出错也要释放。
- 没有空闲设备：把列出来的占用情况告诉用户（谁占着、现场使用的原因），不要等、不要抢。

## 命令

脚本：`~/.claude/skills/leniu-device-pool/scripts/pool.py`

```bash
POOL=~/.claude/skills/leniu-device-pool/scripts/pool.py
python3 $POOL list --hardware 出入库秤           # 看有哪些、哪台空闲
python3 $POOL acquire --hardware 出入库秤 --minutes 60
python3 $POOL acquire --hardware 网关 --board 3576
python3 $POOL acquire --hardware 出入库秤 --note 串口 --note 读卡器   # 按备注挑：串口读卡器的秤
python3 $POOL mine                               # 我现在占用的
python3 $POOL release 192.168.10.114:5555        # 用完释放（参数是 acquire 返回的 serial）
```

`acquire` 成功后输出 JSON：`serial`（释放时用）、`adb`（远程 adb 地址，已自动 `adb connect`；第一次用时会自动把本机 adb 公钥登记到自己的平台账号）、硬件、备注、主板、App 版本、SN、IP。之后所有 adb 命令都用 `adb -s <adb地址>`。

## 配置

`~/.config/leniu-stf/config.json`（每人用自己账号的令牌，平台网页「设置 → 密钥 → 接口令牌」生成；不要提交、不要外发）：

```json
{"url": "http://192.168.10.201:7100", "token": "<接口令牌>"}
```

## 汇报

测完在结果里写清：用的哪台（硬件、主板、IP、SN）、占用了多久、已经释放。
