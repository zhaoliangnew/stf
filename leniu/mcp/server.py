# 乐牛：安卓设备调试平台的 MCP 服务，给 Claude Code、Codex 等 AI 用。
# 跑在平台旁边，经平台 7100 端口的 /mcp 转发进来；每个请求带用户自己的凭证（Authorization: Bearer ...），
# 用这个凭证调平台接口，所以占用的设备显示的是本人的名字。
import os
import time

import httpx
from mcp.server.fastmcp import Context, FastMCP

STF = os.environ.get("STF_URL", "http://stf:7100").rstrip("/")
FIELDS = "serial,present,ready,using,owner,usage,model,leniu,notes,remoteConnectUrl"

INSTRUCTIONS = """安卓设备调试平台：公司局域网里的安卓真机池。平台自动发现设备，显示每台的硬件产品（出入库秤、取餐柜、网关……）、主板、备注、SN、KEY、IP，并判断现场有没有人在用（在投屏、15 分钟内碰过屏幕）。
规则：
1. 只通过这里占用设备，用 acquire_device 返回的远程 adb 地址操作；不要自己 adb connect 设备 IP:5555，不要动别人占用、现场有人在用的设备。
2. 按硬件产品找设备（不是按装了什么 App）。用户说了就按用户说的；没说就看当前仓库 applicationId：net.xnzn.app_cheng=出入库秤，net.xnzn.app_kitchen_gateway=厨房网关485 或 厨房网关LoRa（问用户是哪种），net.xnzn.app_food_safe_gateway=食安网关或食安一体化网关（问用户），net.xnzn.app.diningcab=取餐柜，net.xnzn.app.app_fresh_cabinet=生鲜柜，net.xnzn.app.selfdevice=自助机，net.xnzn.app_retention_sample_weight=留样秤；app_bind 系列对应取盘机/录盘机/结算机，判断不了问用户。
3. 备注是人工写的设备特殊之处（如「读卡器是串口的」「没接秤」）。用户提到外设、接口等要求时拆成短关键词放进 notes（都包含才匹配），如「测出入库秤串口读卡器」→ hardware=出入库秤, notes=["串口","读卡器"]。筛不到就把候选设备和备注列给用户问，不要随便挑一台。
4. 占用后在本机执行 adb connect <adb_address>；提示 unauthorized 就读 ~/.android/adbkey.pub 的内容调用 register_adb_key，再重新 connect。之后所有命令用 adb -s <adb_address>。
5. 占用要带时长（默认 60 分钟，到时自动收回）。测完马上 adb disconnect 并调用 release_device，中途出错也要释放。设备上装的可能不是要测的 App，按需装包，测完装回原版本（acquire 结果里有）。
6. 没有空闲设备时，把占用情况（谁占着、现场使用原因）告诉用户，不要等、不要抢。"""

try:  # 经平台转发进来，Host 是平台地址；关掉只认 localhost 的 DNS 重绑定检查
    from mcp.server.transport_security import TransportSecuritySettings
    _security = {"transport_security": TransportSecuritySettings(enable_dns_rebinding_protection=False)}
except ImportError:
    _security = {}

mcp = FastMCP("安卓设备调试平台", instructions=INSTRUCTIONS, stateless_http=True,
              host="0.0.0.0", port=int(os.environ.get("PORT", "7200")),
              streamable_http_path="/mcp", **_security)


class PlatformError(Exception):
    pass


def _token(ctx: Context) -> str:
    request = ctx.request_context.request
    auth = request.headers.get("authorization", "") if request is not None else ""
    if not auth.lower().startswith("bearer "):
        raise PlatformError("缺少凭证：在 AI 工具的 MCP 配置里加 Authorization: Bearer <凭证>，凭证在平台「AI 接入」页面生成")
    return auth.split(" ", 1)[1].strip()


def _call(ctx: Context, method: str, path: str, body=None):
    headers = {"Authorization": f"Bearer {_token(ctx)}"}
    with httpx.Client(base_url=STF, timeout=60) as client:
        response = client.request(method, path, json=body, headers=headers)
    try:
        data = response.json()
    except ValueError:
        data = {}
    if response.status_code == 401:
        raise PlatformError("凭证无效或已删除，请在平台「AI 接入」页面重新生成")
    return response.status_code, data


def _ago(ms):
    if not ms:
        return None
    minutes = max(0, int((time.time() * 1000 - ms) // 60000))
    if minutes < 1:
        return "刚刚"
    if minutes < 60:
        return f"{minutes} 分钟前"
    if minutes < 1440:
        return f"{minutes // 60} 小时前"
    return f"{minutes // 1440} 天前"


def _status(d):
    if not d.get("present"):
        return "离线"
    if d.get("owner"):
        what = "AI 测试" if d.get("usage") == "automation" else "远程使用"
        return f"占用：{d['owner'].get('name')}（{what}）"
    presence = (d.get("leniu") or {}).get("presence") or {}
    if presence.get("inUse"):
        return f"现场使用：{presence.get('reason', '')}"
    if not d.get("ready"):
        return "准备中"
    return "空闲"


def _view(d):
    l = d.get("leniu") or {}
    return {
        "serial": d["serial"],
        "status": _status(d),
        "hardware": l.get("hardware") or None,
        "hardware_confirmed": l.get("hardwareSource") == "manual",
        "notes": d.get("notes") or "",
        "board": f"{l.get('boardVendor', '')} {l.get('boardModel', '')}".strip() or d.get("model"),
        "ip": l.get("ip") or d["serial"].split(":")[0],
        "sn": l.get("sn"),
        "app_version": l.get("appVersion"),
        "last_operated": _ago(l.get("lastTouchAt")),
    }


def _match(d, hardware, board, notes):
    l = d.get("leniu") or {}
    if hardware and hardware != (l.get("hardware") or ""):
        return False
    if board and board.lower() not in f"{l.get('boardVendor', '')} {l.get('boardModel', '')} {d.get('model', '')}".lower():
        return False
    text = (d.get("notes") or "").lower()
    return not notes or all(n.lower() in text for n in notes)


def _devices(ctx):
    code, data = _call(ctx, "GET", f"/api/v1/devices?fields={FIELDS}")
    if code != 200:
        raise PlatformError(f"查设备失败（{code}）：{data.get('description', '')}")
    return data.get("devices", [])


@mcp.tool()
def list_devices(ctx: Context, hardware: str | None = None, board: str | None = None,
                 notes: list[str] | None = None, include_offline: bool = False) -> dict:
    """查设备。hardware=硬件产品（如 出入库秤）；board=主板关键词（如 3576）；notes=备注关键词列表，都包含才匹配；
    include_offline=是否包含离线设备。返回每台的状态（空闲/占用/现场使用/离线）、硬件产品、备注、主板、IP、SN、App 版本、最近操作。"""
    ds = [d for d in _devices(ctx) if _match(d, hardware, board, notes) and (include_offline or d.get("present"))]
    views = sorted((_view(d) for d in ds), key=lambda v: v["status"] != "空闲")
    return {"total": len(views), "idle": sum(1 for v in views if v["status"] == "空闲"), "devices": views}


@mcp.tool()
def list_hardware_products(ctx: Context) -> dict:
    """平台上的硬件产品名单，以及每种有几台设备标着。"""
    code, data = _call(ctx, "GET", "/api/v1/leniu/hardwareProducts")
    return {"products": data.get("items", []), "device_counts": data.get("counts", {})}


@mcp.tool()
def acquire_device(ctx: Context, hardware: str | None = None, board: str | None = None,
                   notes: list[str] | None = None, minutes: int = 60, serial: str | None = None) -> dict:
    """占用一台空闲设备做测试。按 hardware / board / notes 筛选，挑最久没人碰的那台；用户指定了具体设备就传 serial。
    minutes=最多占用多久，到时平台自动收回。返回 serial（释放时用）和 adb_address（本机执行 adb connect <adb_address>）。"""
    if not (hardware or serial):
        raise PlatformError("要指定 hardware（如 出入库秤），或者用 serial 指定具体设备")
    ds = [d for d in _devices(ctx) if (d["serial"] == serial if serial else _match(d, hardware, board, notes))]
    free = sorted((d for d in ds if _status(d) == "空闲"),
                  key=lambda d: (d.get("leniu") or {}).get("lastTouchAt") or 0)
    if not free:
        return {"acquired": False, "reason": "没有符合条件的空闲设备", "candidates": [_view(d) for d in ds]}
    errors = []
    for d in free:
        code, data = _call(ctx, "POST", "/api/v1/user/devices",
                           {"serial": d["serial"], "timeout": max(1, minutes) * 60000, "usage": "automation"})
        if code not in (200, 201, 202):
            errors.append(f"{d['serial']}：{data.get('description', code)}")
            continue
        code, data = _call(ctx, "POST", f"/api/v1/user/devices/{d['serial']}/remoteConnect")
        address = data.get("remoteConnectUrl") if code in (200, 201, 202) else None
        if not address:
            _call(ctx, "DELETE", f"/api/v1/user/devices/{d['serial']}")
            errors.append(f"{d['serial']}：拿不到远程 adb 地址")
            continue
        view = _view(d)
        view.update({"acquired": True, "adb_address": address, "minutes": minutes,
                     "next": f"本机执行 adb connect {address}；用完 adb disconnect {address} 并调用 release_device"})
        return view
    return {"acquired": False, "reason": "空闲设备都占用失败", "errors": errors}


@mcp.tool()
def register_adb_key(ctx: Context, public_key: str) -> dict:
    """登记本机 adb 公钥（~/.android/adbkey.pub 的全部内容）。远程 adb 连接提示 unauthorized 时调用一次，之后这台电脑就不用再登记。"""
    title = public_key.strip().split(" ", 1)[1] if " " in public_key.strip() else "adb"
    code, data = _call(ctx, "POST", "/api/v1/user/adbPublicKeys", {"publickey": public_key.strip(), "title": title})
    ok = code in (200, 201, 202) or "already" in str(data.get("description", "")).lower()
    return {"registered": ok, "detail": data.get("description", "")}


@mcp.tool()
def my_devices(ctx: Context) -> dict:
    """我现在占用的设备和它们的远程 adb 地址。"""
    code, data = _call(ctx, "GET", f"/api/v1/user/devices?fields={FIELDS}")
    out = []
    for d in data.get("devices", []):
        v = _view(d)
        v["adb_address"] = d.get("remoteConnectUrl")
        out.append(v)
    return {"devices": out}


@mcp.tool()
def release_device(ctx: Context, serial: str) -> dict:
    """释放占用的设备（serial 用 acquire_device 返回的）。释放后现场触摸锁和屏幕提示条自动去掉。"""
    code, data = _call(ctx, "DELETE", f"/api/v1/user/devices/{serial}")
    return {"released": code in (200, 202), "detail": data.get("description", "")}


if __name__ == "__main__":
    mcp.run(transport="streamable-http")
