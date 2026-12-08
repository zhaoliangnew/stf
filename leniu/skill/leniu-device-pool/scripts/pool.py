#!/usr/bin/env python3
"""安卓设备调试平台：按产品查空闲设备、占用、拿远程 adb、释放。

配置：~/.config/leniu-stf/config.json  {"url": "http://localhost:7100", "token": "<自己账号的接口令牌>"}
用法：
  pool.py list    [--hardware 出入库秤] [--board 3576] [--note 串口 --note 读卡器] [--all]
  pool.py acquire --hardware 出入库秤 [--board 3576] [--note 串口 --note 读卡器] [--minutes 60]
  --note 按设备备注筛选（备注写这台设备的特殊之处，如「读卡器是串口的」），可写多个，备注里都包含才算匹配
  pool.py release <serial>
  pool.py mine
"""
import argparse, json, os, subprocess, sys, time, urllib.request, urllib.error

CONFIG = os.path.expanduser("~/.config/leniu-stf/config.json")
FIELDS = "serial,present,ready,using,owner,usage,model,leniu,notes,remoteConnectUrl"


def conf():
    try:
        c = json.load(open(CONFIG, encoding="utf-8"))
        return c["url"].rstrip("/"), c["token"]
    except Exception:
        sys.exit(f"缺少配置 {CONFIG}：{{\"url\": \"http://平台地址:7100\", \"token\": \"自己账号的接口令牌\"}}")


def call(method, path, body=None):
    url, token = conf()
    req = urllib.request.Request(url + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}")
        except Exception:
            return e.code, {}


def devices():
    code, data = call("GET", f"/api/v1/devices?fields={FIELDS}")
    if code != 200:
        sys.exit(f"查设备失败（{code}）：{data.get('description', '')}")
    return data.get("devices", [])


def status(d):
    if not d.get("present"):
        return "离线"
    if d.get("owner"):
        what = "AI 测试" if d.get("usage") == "automation" else "远程使用"
        return f"占用：{d['owner'].get('name')}（{what}）"
    p = (d.get("leniu") or {}).get("presence") or {}
    if p.get("inUse"):
        return f"现场使用：{p.get('reason', '')}"
    if not d.get("ready"):
        return "准备中"
    return "空闲"


def match(d, hardware=None, board=None, notes=None):
    l = d.get("leniu") or {}
    if hardware and hardware != (l.get("hardware") or ""):
        return False
    text = (d.get("notes") or "").lower()
    if notes and not all(n.lower() in text for n in notes):
        return False
    if board and board.lower() not in f"{l.get('boardVendor', '')} {l.get('boardModel', '')} {d.get('model', '')}".lower():
        return False
    return True


def ago(ms):
    if not ms:
        return "-"
    m = max(0, int((time.time() * 1000 - ms) // 60000))
    return "刚刚" if m < 1 else f"{m} 分钟前" if m < 60 else f"{m // 60} 小时前" if m < 1440 else f"{m // 1440} 天前"


def row(d):
    l = d.get("leniu") or {}
    hw = (l.get("hardware") or "未标硬件") + ("" if l.get("hardwareSource") == "manual" else "?")
    return (f"{status(d):<24} {hw:<10} {l.get('boardVendor', '')} {l.get('boardModel', d.get('model', ''))}"
            f"  备注 {d.get('notes') or '-'}  最近操作 {ago(l.get('lastTouchAt'))}  App {l.get('appVersion', '-')}  IP {l.get('ip', d['serial'].split(':')[0])}  SN {l.get('sn', '-')}  serial {d['serial']}")


def cmd_list(a):
    ds = [d for d in devices() if match(d, a.hardware, a.board, a.note) and (a.all or d.get("present"))]
    free = [d for d in ds if status(d) == "空闲"]
    print(f"符合条件 {len(ds)} 台，空闲 {len(free)} 台")
    for d in sorted(ds, key=lambda d: status(d) != "空闲"):
        print("  " + row(d))


def ensure_adb_key():
    """远程 adb 要求本机的 adb 公钥登记在自己的平台账号下；没登记就自动登记一次"""
    pub_path = os.path.expanduser("~/.android/adbkey.pub")
    if not os.path.exists(pub_path):
        subprocess.run(["adb", "start-server"], capture_output=True)
    pub = open(pub_path).read().strip()
    title = pub.split(" ", 1)[1] if " " in pub else "adb"
    code, data = call("POST", "/api/v1/user/adbPublicKeys", {"publickey": pub, "title": title})
    if code not in (200, 201, 202, 409):
        print(f"登记 adb 公钥失败（{code}）：{data.get('description', '')}", file=sys.stderr)


def adb_connect(addr):
    out = ""
    for attempt in range(2):
        out = subprocess.run(["adb", "connect", addr], capture_output=True, text=True, timeout=30).stdout.strip()
        state = subprocess.run(["adb", "-s", addr, "get-state"], capture_output=True, text=True, timeout=15)
        if state.stdout.strip() == "device":
            return out
        # 没授权：登记本机公钥后重连一次
        subprocess.run(["adb", "disconnect", addr], capture_output=True)
        ensure_adb_key()
        time.sleep(2)
    return out + "（远程 adb 未授权，请检查平台账号下的 adb 公钥）"


def cmd_acquire(a):
    if not a.hardware:
        sys.exit("要指定 --hardware（如 出入库秤）")
    ds = [d for d in devices() if match(d, a.hardware, a.board, a.note)]
    free = [d for d in ds if status(d) == "空闲"]
    # 最久没人碰的排前面
    free.sort(key=lambda d: (d.get("leniu") or {}).get("lastTouchAt") or 0)
    if not free:
        print(f"没有空闲设备（符合条件 {len(ds)} 台）：")
        for d in ds:
            print("  " + row(d))
        sys.exit(2)
    for d in free:
        code, data = call("POST", "/api/v1/user/devices",
                          {"serial": d["serial"], "timeout": a.minutes * 60000, "usage": "automation"})
        if code not in (200, 201, 202):
            print(f"占用 {d['serial']} 失败（{code}）：{data.get('description', '')}，换下一台", file=sys.stderr)
            continue
        code, data = call("POST", f"/api/v1/user/devices/{d['serial']}/remoteConnect")
        addr = data.get("remoteConnectUrl") if code in (200, 201, 202) else None
        if not addr:
            call("DELETE", f"/api/v1/user/devices/{d['serial']}")
            print(f"{d['serial']} 拿不到远程 adb 地址，已释放，换下一台", file=sys.stderr)
            continue
        print(adb_connect(addr), file=sys.stderr)
        l = d.get("leniu") or {}
        print(json.dumps({"serial": d["serial"], "adb": addr, "hardware": l.get("hardware"),
                          "notes": d.get("notes") or "",
                          "board": f"{l.get('boardVendor', '')} {l.get('boardModel', '')}".strip(),
                          "appVersion": l.get("appVersion"), "sn": l.get("sn"), "ip": l.get("ip"),
                          "minutes": a.minutes}, ensure_ascii=False, indent=2))
        return
    sys.exit("空闲设备都占用失败了，稍后再试")


def cmd_release(a):
    code, data = call("GET", f"/api/v1/user/devices/{a.serial}")
    addr = (data.get("device") or {}).get("remoteConnectUrl")
    if addr:
        subprocess.run(["adb", "disconnect", addr], capture_output=True)
    code, data = call("DELETE", f"/api/v1/user/devices/{a.serial}")
    print("已释放" if code in (200, 202) else f"释放失败（{code}）：{data.get('description', '')}")


def cmd_mine(a):
    code, data = call("GET", "/api/v1/user/devices?fields=" + FIELDS)
    ds = data.get("devices", [])
    print(f"我占用的 {len(ds)} 台")
    for d in ds:
        print("  " + row(d) + f"  远程adb {d.get('remoteConnectUrl') or '-'}")


def main():
    p = argparse.ArgumentParser(description="安卓设备调试平台：按硬件占用空闲设备")
    sub = p.add_subparsers(dest="cmd", required=True)
    for name in ("list", "acquire"):
        s = sub.add_parser(name)
        s.add_argument("--hardware", "--product", dest="hardware", help="硬件名称，如 出入库秤")
        s.add_argument("--board")
        s.add_argument("--note", action="append", help="备注关键词，可写多个，都包含才算匹配")
        if name == "list":
            s.add_argument("--all", action="store_true", help="离线的也列出来")
        else:
            s.add_argument("--minutes", type=int, default=60, help="最多占用多久，到时平台自动收回")
    s = sub.add_parser("release")
    s.add_argument("serial")
    sub.add_parser("mine")
    a = p.parse_args()
    {"list": cmd_list, "acquire": cmd_acquire, "release": cmd_release, "mine": cmd_mine}[a.cmd](a)


if __name__ == "__main__":
    main()
