import {create} from 'zustand'
import {api} from './api'

// 乐牛：硬件产品名单，全页面共用一份；新增、改名后所有下拉框一起更新
interface HardwareProductsState {
  items: string[]
  counts: Record<string, number>
  loaded: boolean
}

export const useHardwareProducts = create<HardwareProductsState>(() => ({items: [], counts: {}, loaded: false}))

let loading: Promise<void> | null = null

export function loadHardwareProducts(force = false): Promise<void> {
  if (loading && !force) {
    return loading
  }
  loading = api.get<{items: string[], counts?: Record<string, number>}>('/api/v1/leniu/hardwareProducts')
    .then((data) => useHardwareProducts.setState({items: data.items, counts: data.counts || {}, loaded: true}))
    .catch((error) => {
      loading = null
      throw error
    })
  return loading
}

export async function addHardwareProduct(name: string): Promise<void> {
  const data = await api.post<{items: string[]}>('/api/v1/leniu/hardwareProducts', {name})
  useHardwareProducts.setState({items: data.items, loaded: true})
}

export async function renameHardwareProduct(from: string, to: string): Promise<void> {
  const data = await api.put<{items: string[]}>('/api/v1/leniu/hardwareProducts', {from, to})
  useHardwareProducts.setState({items: data.items, loaded: true})
}

// 还有设备标着这个名字时，后台会拒绝删除
export async function deleteHardwareProduct(name: string): Promise<void> {
  const data = await api.delete<{items: string[]}>('/api/v1/leniu/hardwareProducts', {name})
  useHardwareProducts.setState({items: data.items})
}
