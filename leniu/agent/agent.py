# 乐牛助手：跑在 STF 平台旁边，直接读写 STF 的数据库
# 1. 设备信息：每分钟读一遍 SN、设备 key、装的乐牛 App（产品 + 版本）、主板厂家和型号，写进设备的 leniu 字段和备注
# 2. 现场使用：没被平台占用的设备，最近 N 分钟有人碰过屏幕或有人在投屏，就标成「现场使用中」，AI 借不到
# 3. 占用信息：记下从什么时候开始被谁占用；设备屏幕顶部显示「谁在用、用了多久、请勿操作」，释放后去掉
# 4. IP 变了：同一个 SN 的旧离线记录把人手写的备注带到新记录上，再删掉旧记录
import json, os, re, subprocess, threading, time, traceback
from concurrent.futures import ThreadPoolExecutor
from rethinkdb import RethinkDB

ADB = ["adb", "-H", os.environ.get("ADB_HOST", "adb"), "-P", os.environ.get("ADB_PORT", "5037")]
DB_HOST = os.environ.get("RETHINKDB_HOST", "rethinkdb")
IDLE_MINUTES = int(os.environ.get("LENIU_IDLE_MINUTES", "15"))
INFO_INTERVAL = 60      # 设备信息、现场使用每分钟查一次
OWNER_INTERVAL = 5      # 占用变化 5 秒内反映到设备屏幕
BANNER_REFRESH = 600    # 每 10 分钟补发一次提示条，防止服务应用重启后提示条丢了
STF_PKG = "jp.co.cyberagent.stf"
TOUCH_LOCK = os.environ.get("LENIU_TOUCH_LOCK", "1") != "0"   # 占用期间锁住现场触摸屏
LOCK_BIN = "/data/local/tmp/leniu-touchlock"
TOUCH_FILE = "/data/local/tmp/leniu-lasttouch"
PLATFORM_IP = os.environ.get("LENIU_PLATFORM_IP", "192.168.10.201")   # 平台自己连设备的地址，不算投屏的人
HERE = os.path.dirname(os.path.abspath(__file__))
locks = {}        # serial -> 正在跑 leniu-touchlock 的 adb shell 进程
pushed = set()    # 已经推过 leniu-touchlock 的设备
CONF = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "products.json"), encoding="utf-8"))

r = RethinkDB()


def sh(serial, cmd, timeout=20):
    out = subprocess.run(ADB + ["-s", serial, "shell", cmd], capture_output=True, text=True, timeout=timeout)
    return out.stdout.replace("\r", "")


def now_ms():
    return int(time.time() * 1000)


def _hex_ip(h):
    """/proc/net/tcp 里的地址（小端十六进制）转成 IPv4；tcp6 里映射的 IPv4 取最后 8 位"""
    h = h.strip()
    if len(h) == 32:
        h = h[-8:]
    if len(h) != 8:
        return ""
    return ".".join(str(int(h[i:i + 2], 16)) for i in (6, 4, 2, 0))


def push_helper(serial):
    if serial in pushed:
        return True
    abi = sh(serial, "getprop ro.product.cpu.abi").strip()
    if not abi.startswith("arm"):
        return False
    local = os.path.join(HERE, "arm64-v8a" if abi.startswith("arm64") else "armeabi-v7a", "leniu-touchlock")
    subprocess.run(ADB + ["-s", serial, "push", local, LOCK_BIN], capture_output=True, timeout=60)
    sh(serial, f"chmod 755 {LOCK_BIN}")
    pushed.add(serial)
    return True


WATCH_PATTERN = "leniu-touchloc[k] --watc[h]"   # 带 [] 的写法，避免查询命令匹配到自己


def ensure_watcher(serial):
    """常驻一个只监听、不独占触摸屏的小程序，真手指按下时记时间；设备重启后会自动重新拉起"""
    running = sh(serial, f"ps -A -o ARGS 2>/dev/null | grep -c '{WATCH_PATTERN}'").strip()
    if running not in ("", "0"):
        return
    if not push_helper(serial):
        return
    sh(serial, f"setsid {LOCK_BIN} --watch {TOUCH_FILE} </dev/null >/dev/null 2>&1 &")


def read_info(serial):
    """一次 adb shell 读完需要的东西，用分隔行切开"""
    sep = "@@LENIU@@"
    cmd = ";".join([
        "getprop ro.serialno", f"echo {sep}",
        "settings get secure android_id", f"echo {sep}",
        "cat /sdcard/key/key.txt 2>/dev/null", f"echo {sep}",
        "getprop ro.product.manufacturer", f"echo {sep}",
        "getprop ro.product.model", f"echo {sep}",
        "pm list packages net.xnzn", f"echo {sep}",
        # 真手指最后一次按下触摸屏的时间（leniu-touchlock --watch 写的，秒）和设备当前时间
        f"cat {TOUCH_FILE} 2>/dev/null; echo; date +%s", f"echo {sep}",
        # 连着这台设备 adb（5555）的电脑，用来判断是谁在投屏
        "cat /proc/net/tcp /proc/net/tcp6 2>/dev/null | awk '$4==\"01\" && $2 ~ /:15B3$/ {print $3}'", f"echo {sep}",
        # 写成 scrc[p]y：命令自己的文字里没有连续的 scrcpy，pgrep 不会把这条查询命令自己当成投屏
        "pgrep -f 'com.genymobile.scrc[p]y' >/dev/null && echo yes || echo no", f"echo {sep}",
        "ip -4 -o addr show 2>/dev/null",
    ])
    parts = [p.strip() for p in sh(serial, cmd, timeout=30).split(sep)]
    parts += [""] * (10 - len(parts))
    serialno, android_id, key, vendor_raw, model, pkgs_raw, touch_raw, peers_raw, scrcpy, addrs = parts[:10]
    # 局域网 IP：平台是按「IP:5555」连的，优先用这个；再列出设备上所有网卡的地址（有线、WiFi、4G）
    ips = [f"{m.group(1)} {m.group(2)}" for m in re.finditer(r"^\d+:\s+(\S+)\s+inet\s+([\d.]+)", addrs, re.M)
           if m.group(1) != "lo"]
    host = serial.rsplit(":", 1)[0]
    ip = host if re.fullmatch(r"[\d.]+", host) else (ips[0].split()[1] if ips else "")
    sn = serialno if serialno and serialno.lower() != "unknown" else android_id

    pkgs = [l.split(":", 1)[1].strip() for l in pkgs_raw.split("\n") if ":" in l]
    ignore = set(CONF["ignore"])
    known = [p for p in pkgs if p in CONF["products"]]
    unknown = [p for p in pkgs if p not in CONF["products"] and p not in ignore and not p.endswith(".test")]
    main_pkg = known[0] if known else (unknown[0] if unknown else "")
    # 只在装的乐牛 App 能唯一对上一种硬件时才猜，猜不准就留空给人标
    guesses = {CONF["products"][p] for p in known}
    product = guesses.pop() if len(guesses) == 1 else ""
    app_version = ""
    if main_pkg:
        m = re.search(r"versionName=(\S+)", sh(serial, f"dumpsys package {main_pkg} | grep -m1 versionName"))
        app_version = m.group(1) if m else ""

    touch_epoch = None
    lines = [x.strip() for x in touch_raw.split("\n") if x.strip()]
    if len(lines) >= 2 and lines[0].isdigit() and lines[-1].isdigit():
        # 用设备自己的时钟算「多久以前」，设备时钟不准也不影响
        touch_epoch = now_ms() - (int(lines[-1]) - int(lines[0])) * 1000
    peers = sorted({_hex_ip(x.split(":")[0]) for x in peers_raw.split()} - {"", PLATFORM_IP, "127.0.0.1"})

    vendor = vendor_raw or "未知厂家"
    return {
        "sn": sn, "deviceKey": key, "product": product, "packageName": main_pkg, "appVersion": app_version,
        "boardVendor": vendor, "boardModel": model,
        "lastTouchAt": touch_epoch, "mirroring": scrcpy == "yes", "mirrorFrom": peers, "ip": ip, "ips": ips,
    }


def presence_of(info, leniu):
    """没被平台占用时，判断现场是不是有人在用；AI 自己占用期间碰的屏幕不算"""
    reasons = []
    # 投屏：设备上有投屏进程，并且有平台以外的电脑连着才算（没有电脑连着不可能在投屏；
    # 老系统上查进程的命令可能把自己算进去，单看进程会误判）
    who = "、".join(info.get("mirrorFrom") or [])
    if info["mirroring"] and who:
        reasons.append(f"{who} 在投屏")
    touch = info.get("lastTouchAt")
    # 碰屏幕只认触摸屏硬件上的真手指（平台唤醒、App 亮屏、adb/AI 注入都不算）；
    # 占用期间触摸屏被锁，释放后 15 秒内的也不算（防止释放瞬间的误触）
    released = max(leniu.get("ownerReleasedAt") or 0, leniu.get("_usageChangedAt") or 0)
    if touch and touch > released + 15000 and now_ms() - touch < IDLE_MINUTES * 60000:
        mins = max(1, (now_ms() - touch) // 60000)
        reasons.append(f"{mins} 分钟前有人碰过屏幕")
    in_use = bool(reasons)
    old = leniu.get("presence") or {}
    # 记下这次现场使用从什么时候开始，网页「已占用」按它算时长
    since = (old.get("since") or now_ms()) if in_use and old.get("inUse") else (now_ms() if in_use else None)
    return {"inUse": in_use, "reason": "，".join(reasons), "since": since, "checkedAt": now_ms()}


def update_info(conn, dev, allrows):
    serial = dev["serial"]
    try:
        ensure_watcher(serial)
    except Exception as e:
        print("启动触摸监听失败", serial, e, flush=True)
    info = read_info(serial)
    leniu = dict(dev.get("leniu") or {})
    manual = dev.get("notes") or ""

    # IP 变了：同一个 SN 的旧离线记录，手写备注带过来，删掉旧记录
    for o in allrows:
        osn = (o.get("leniu") or {}).get("sn") or o.get("leniuSn")
        if info["sn"] and osn == info["sn"] and o["serial"] != serial and not o.get("present"):
            if not manual and o.get("notes"):
                manual = o["notes"]
            if manual and not dev.get("notes"):
                r.table("devices").get(serial).update({"notes": manual}).run(conn)
            r.table("devices").get(o["serial"]).delete().run(conn)
            print("设备换了 IP", o["serial"], "→", serial, "删除旧记录", flush=True)

    changed_at = dev.get("usageChangedAt")
    leniu["_usageChangedAt"] = int(changed_at.timestamp() * 1000) if hasattr(changed_at, "timestamp") else 0
    presence = presence_of(info, leniu) if not dev.get("owner") else \
        {"inUse": False, "reason": "", "since": None, "checkedAt": now_ms()}
    # 只写设备信息这几个字段；RethinkDB 的 update 会合并嵌套对象，不会覆盖占用相关字段
    patch = {k: info[k] for k in ("sn", "deviceKey", "packageName", "appVersion",
                                  "boardVendor", "boardModel", "lastTouchAt", "mirroring", "mirrorFrom", "ip", "ips")}
    patch.update({"presence": presence, "infoAt": now_ms()})
    r.table("devices").get(serial).update({"leniu": patch}).run(conn)
    # 预先登记的标注（按 SN，比如从 Orca 设备备注导入的）：设备接入后自动标上硬件产品和备注，只用一次
    pending = r.table("leniuSettings").get("pendingLabels")["items"].default({}).run(conn)
    label = pending.get(info["sn"]) if info["sn"] else None
    if label:
        r.table("devices").get(serial).update({
            "notes": r.branch(r.row["notes"].default("") == "", label.get("notes", ""), r.row["notes"]),
            "leniu": {"hardware": label["hardware"], "hardwareSource": "manual", "hardwareBy": label.get("by", ""),
                      "hardwareAt": r.now()}}).run(conn)
        r.table("leniuSettings").get("pendingLabels").replace(r.row.without({"items": {info["sn"]: True}})).run(conn)
        print("按预先登记标注", serial, label["hardware"], label.get("notes", ""), flush=True)
    # 硬件：平台上有人标过（manual）就不动；没标过按装的 App 猜。判断和写入在数据库里一步完成，不会盖掉刚标的
    # 只猜名单里有的硬件产品（名单可能被改过名）
    products = r.table("leniuSettings").get("hardwareProducts")["items"].default(None).run(conn)
    guess = info["product"] if products is None or info["product"] in products else None
    r.table("devices").get(serial).update(lambda d: r.branch(
        d["leniu"]["hardwareSource"].default("") == "manual", {},
        {"leniu": {"hardware": guess, "hardwareSource": "auto"}})).run(conn)
    # 备注只留给人手写，乐牛助手不再往里写（硬件产品、主板在单独的列里）
    old_presence = (dev.get("leniu") or {}).get("presence") or {}
    if old_presence.get("inUse") != presence["inUse"]:
        print("现场使用", serial, "→", presence["reason"] or "空闲", flush=True)


def banner_show(serial, title, info, elapsed_s):
    sh(serial, f"appops set {STF_PKG} SYSTEM_ALERT_WINDOW allow; "
               f"am broadcast -n {STF_PKG}/.BannerReceiver -a {STF_PKG}.ACTION_BANNER_SHOW "
               f"--es title '{title}' --es info '{info}' --el elapsed {int(elapsed_s)} >/dev/null")


def banner_info(leniu, serial):
    ip = leniu.get("ip") or serial.rsplit(":", 1)[0]
    parts = [f"SN {leniu['sn']}" if leniu.get("sn") else "", f"KEY {leniu['deviceKey']}" if leniu.get("deviceKey") else "",
             f"IP {ip}" if ip else ""]
    return " · ".join(p for p in parts if p).replace("'", "")


def banner_hide(serial):
    sh(serial, f"am broadcast -n {STF_PKG}/.BannerReceiver -a {STF_PKG}.ACTION_BANNER_HIDE >/dev/null")


def lock_touch(serial):
    """占用期间独占设备的实体触摸屏：现场手指点了没反应，AI 和网页远程操作（系统输入接口注入）不受影响。
    adb 连接一断（平台重启、设备掉线），设备上的程序写心跳失败会自己退出，触摸自动恢复"""
    proc = locks.get(serial)
    if proc and proc.poll() is None:
        return True
    if serial not in pushed:
        abi = sh(serial, "getprop ro.product.cpu.abi").strip()
        local = os.path.join(HERE, "arm64-v8a" if abi.startswith("arm64") else "armeabi-v7a", "leniu-touchlock")
        if not abi.startswith("arm"):
            return False
        subprocess.run(ADB + ["-s", serial, "push", local, LOCK_BIN], capture_output=True, timeout=60)
        sh(serial, f"chmod 755 {LOCK_BIN}")
        pushed.add(serial)
    proc = subprocess.Popen(ADB + ["-s", serial, "shell", f"exec {LOCK_BIN}"],
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    first = proc.stdout.readline().strip()
    if not first.startswith("locked"):
        proc.kill()
        print("锁触摸失败", serial, first, flush=True)
        return False

    def drain():
        for line in proc.stdout:
            if "blocked" in line:
                print("挡住现场触摸", serial, line.strip(" .\n"), flush=True)
    threading.Thread(target=drain, daemon=True).start()
    locks[serial] = proc
    print("锁定现场触摸", serial, first, flush=True)
    return True


def unlock_touch(serial, force=False):
    proc = locks.pop(serial, None)
    if proc:
        proc.terminate()
    if proc or force:
        try:
            # 只关触摸锁，不关监听程序（两个是同一个程序，监听的带 --watch 参数）
            sh(serial, "for p in $(pidof leniu-touchlock); do "
                       "tr '\\0' ' ' < /proc/$p/cmdline | grep -q -- --watch || kill $p; done")
        except Exception:
            pass
        if proc:
            print("解除现场触摸锁定", serial, flush=True)


def usage_text(dev):
    return "AI 自动化测试中" if dev.get("usage") == "automation" else "远程使用中"


def sync_owner(conn, dev):
    """记占用开始时间，控制设备屏幕上的提示条"""
    serial = dev["serial"]
    leniu = dict(dev.get("leniu") or {})
    owner = dev.get("owner") or None
    email = owner.get("email") if owner else None
    changed = False
    if email != leniu.get("ownerEmail"):
        if email:
            leniu.update({"ownerEmail": email, "ownerSince": now_ms(), "bannerAt": 0})
            print("占用", serial, owner.get("name"), usage_text(dev), flush=True)
        else:
            leniu.update({"ownerEmail": None, "ownerSince": None, "ownerReleasedAt": now_ms(), "bannerAt": 0,
                          "touchLocked": False})
            unlock_touch(serial)
            print("释放", serial, flush=True)
        changed = True

    if dev.get("present") and dev.get("ready"):
        locked = False
        try:
            if TOUCH_LOCK and email:
                locked = lock_touch(serial)
            elif serial in locks:
                unlock_touch(serial)
        except Exception as e:
            print("锁触摸出错", serial, e, flush=True)
        if email and locked != bool(leniu.get("touchLocked")):
            leniu["touchLocked"] = locked
            leniu["bannerAt"] = 0   # 锁定状态变了，马上刷新提示条
            changed = True
        try:
            if email and now_ms() - (leniu.get("bannerAt") or 0) > BANNER_REFRESH * 1000:
                title = f"{owner.get('name') or email} · {usage_text(dev)}" + \
                    (" · 现场触摸已锁定" if leniu.get("touchLocked") else "")
                title = title.replace("'", "")
                banner_show(serial, title, banner_info(leniu, serial), (now_ms() - leniu["ownerSince"]) / 1000)
                leniu["bannerAt"] = now_ms()
                changed = True
            elif not email and leniu.get("bannerAt") == 0:
                banner_hide(serial)
                leniu["bannerAt"] = None
                changed = True
        except Exception as e:
            print("提示条失败", serial, e, flush=True)

    if changed:
        keys = ("ownerEmail", "ownerSince", "ownerReleasedAt", "bannerAt", "touchLocked")
        r.table("devices").get(serial).update({"leniu": {k: leniu.get(k) for k in keys}}).run(conn)


def main():
    pool = ThreadPoolExecutor(max_workers=8)
    last_info = 0
    # 乐牛助手刚启动：上一轮可能留下的触摸锁全部解除，占用中的设备下面的循环会重新锁上
    try:
        conn = r.connect(DB_HOST, 28015, db="stf")
        for d in r.table("devices").pluck("serial", "present").run(conn):
            if d.get("present"):
                unlock_touch(d["serial"], force=True)
        conn.close()
    except Exception:
        traceback.print_exc()
    while True:
        try:
            conn = r.connect(DB_HOST, 28015, db="stf")
            rows = list(r.table("devices").pluck("serial", "present", "ready", "owner", "usage", "notes", "usageChangedAt",
                                                  "leniu", "leniuSn").run(conn))
            for d in rows:
                sync_owner(conn, d)
            if time.time() - last_info > INFO_INTERVAL:
                last_info = time.time()
                # 从来没读到 SN、离线超过 1 小时的空记录（只连上一下就断了，或者 IP 已经变了）删掉，列表里不留空行
                for d in rows:
                    l = d.get("leniu") or {}
                    if not d.get("present") and not l.get("sn") and not d.get("notes") \
                            and l.get("hardwareSource") != "manual" and not d.get("owner"):
                        r.table("devices").get(d["serial"]).update({"leniu": {"missingSince": r.row["leniu"]["missingSince"].default(now_ms())}}).run(conn)
                        since = r.table("devices").get(d["serial"])["leniu"]["missingSince"].default(now_ms()).run(conn)
                        if now_ms() - since > 3600 * 1000:
                            r.table("devices").get(d["serial"]).delete().run(conn)
                            print("删除空记录", d["serial"], flush=True)
                # 连不上的设备不能留着旧的「现场使用」判断
                for d in rows:
                    if not d.get("present") and ((d.get("leniu") or {}).get("presence") or {}).get("inUse"):
                        r.table("devices").get(d["serial"]).update(
                            {"leniu": {"presence": {"inUse": False, "reason": "", "since": None}}}).run(conn)
                live = [d for d in rows if d.get("present")]

                def job(d):
                    c = r.connect(DB_HOST, 28015, db="stf")
                    try:
                        update_info(c, d, rows)
                    except Exception as e:
                        print("读取失败", d["serial"], e, flush=True)
                    finally:
                        c.close()
                list(pool.map(job, live))
            conn.close()
        except Exception:
            traceback.print_exc()
        time.sleep(OWNER_INTERVAL)


if __name__ == "__main__":
    main()
