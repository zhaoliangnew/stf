import {api} from './api'

// 乐牛：平台上标设备是什么硬件产品（名单见 hardware-products.ts）
export const leniuApi = {
  setHardware: (serial: string, hardware: string) =>
    api.put(`/api/v1/devices/${encodeURIComponent(serial)}/hardware`, {hardware})
}
