#!/bin/bash
# 自动发现：定时扫描 subnets.txt 里的网段，开着 5555 的设备自动 adb connect 接进平台
# 只有 adb 真的握手成功（状态 device）才留下；端口通但不是安卓设备的（比如被代理软件假装接通的），马上断开
A="adb -H adb -P 5037"
probe() {
  local ip=$1
  nc -z -w 1 $ip 5555 2>/dev/null || return
  $A devices | grep -q "^$ip:5555[[:space:]]*device" && return
  timeout 8 $A connect $ip:5555 >/dev/null 2>&1
  for _ in 1 2 3 4 5; do
    $A devices | grep -q "^$ip:5555[[:space:]]*device" && return
    sleep 1
  done
  $A disconnect $ip:5555 >/dev/null 2>&1
}
while true; do
  for net in $(grep -vE '^\s*(#|$)' /subnets.txt); do
    for i in $(seq 1 254); do
      probe $net.$i &
      # 同时最多 32 个，避免一次开太多连接
      while [ "$(jobs -rp | wc -l)" -ge 32 ]; do sleep 0.2; done
    done
    wait
  done
  # 掉线的（offline）断开，下一轮重新连
  $A devices | awk '$2=="offline"{print $1}' | while read d; do $A disconnect $d >/dev/null 2>&1; done
  # 关机、断网的设备：adb 的连接不会自己断，平台会一直当它在线、反复接管。
  # 已连接的设备端口连续两轮不通，就主动断开，平台马上显示离线
  for d in $($A devices | awk 'NR>1 && $2=="device"{print $1}' | grep ':5555$'); do
    ip=${d%:5555}
    if nc -z -w 2 $ip 5555 2>/dev/null; then
      rm -f /tmp/miss.$ip
    elif [ -f /tmp/miss.$ip ]; then
      $A disconnect $d >/dev/null 2>&1; rm -f /tmp/miss.$ip
    else
      touch /tmp/miss.$ip
    fi
  done
  sleep 120
done
