// 乐牛：硬件产品名单（出入库秤、取餐柜……）存在 leniuSettings 表里，网页下拉和接口用同一份；
// 登录的人都能新增，设备的「硬件产品」只能从名单里选
import r from 'rethinkdb'
import db from '../db/index.js'

export const DEFAULT_HARDWARE_PRODUCTS = [
  '网关'
, '出入库秤'
, '留样秤'
, '消费机'
, '取餐柜'
, '生鲜柜'
, '自助机'
, '吐盘机'
, '取盘机'
, '录盘机'
, '结算机'
]

const DOC_ID = 'hardwareProducts'
export const MAX_NAME_LENGTH = 20

export async function listHardwareProducts(): Promise<string[]> {
  const doc = await db.run(r.table('leniuSettings').get(DOC_ID)) as {items?: string[]} | null
  if (doc?.items?.length) {
    return doc.items
  }
  await db.run(r.table('leniuSettings').insert(
    {id: DOC_ID, items: DEFAULT_HARDWARE_PRODUCTS}
  , {conflict: 'update'}
  ))
  return DEFAULT_HARDWARE_PRODUCTS
}

export function normalizeName(value: unknown): string {
  return String(value ?? '').trim().replace(/\s+/g, ' ')
}

export async function addHardwareProduct(name: string): Promise<{items: string[], added: boolean}> {
  const items = await listHardwareProducts()
  if (items.includes(name)) {
    return {items, added: false}
  }
  // append 在数据库里一步完成，两个人同时新增也不会互相覆盖
  type Doc = r.Expression<{items: string[]}>
  await db.run(r.table('leniuSettings').get(DOC_ID).update(function(doc: Doc) {
    return {items: r.branch(doc('items').contains(name), doc('items'), doc('items').append(name))}
  }))
  return {items: await listHardwareProducts(), added: true}
}

export async function isHardwareProduct(name: string): Promise<boolean> {
  return (await listHardwareProducts()).includes(name)
}

// 改名：名单里换掉，所有标了旧名字的设备一起换成新名字
export async function renameHardwareProduct(
  from: string
, to: string
): Promise<{items: string[], error?: 'NotFound' | 'Exists'}> {
  const items = await listHardwareProducts()
  if (!items.includes(from)) {
    return {items, error: 'NotFound'}
  }
  if (from === to) {
    return {items}
  }
  if (items.includes(to)) {
    return {items, error: 'Exists'}
  }
  type Doc = r.Expression<{items: string[]}>
  await db.run(r.table('leniuSettings').get(DOC_ID).update(function(doc: Doc) {
    return {items: doc('items').map(function(item: r.Expression<string>) {
      return r.branch(item.eq(from), to, item)
    })}
  }))
  await db.run(r.table('devices')
    .filter(r.row('leniu')('hardware').default(null).eq(from))
    .update({leniu: {hardware: to}}))
  return {items: await listHardwareProducts()}
}

// 每个硬件产品有几台设备标着（人标的和猜的都算）
export async function countDevicesByHardware(): Promise<Record<string, number>> {
  type Row = {leniu?: {hardware?: string | null}}
  const result = await db.run(r.table('devices').pluck({leniu: {hardware: true}})) as unknown as
    Row[] | {toArray(): Promise<Row[]>}
  const rows = Array.isArray(result) ? result : await result.toArray()
  const counts: Record<string, number> = {}
  for (const row of rows) {
    const name = row.leniu?.hardware
    if (name) {
      counts[name] = (counts[name] || 0) + 1
    }
  }
  return counts
}

// 删除：还有设备标着这个名字就不让删，要先把设备改成别的
export async function deleteHardwareProduct(
  name: string
): Promise<{items: string[], error?: 'NotFound' | 'InUse', inUse?: number}> {
  const items = await listHardwareProducts()
  if (!items.includes(name)) {
    return {items, error: 'NotFound'}
  }
  const inUse = (await countDevicesByHardware())[name] || 0
  if (inUse > 0) {
    return {items, error: 'InUse', inUse}
  }
  type Doc = r.Expression<{items: string[]}>
  await db.run(r.table('leniuSettings').get(DOC_ID).update(function(doc: Doc) {
    return {items: doc('items').filter(function(item: r.Expression<string>) {
      return item.ne(name)
    })}
  }))
  return {items: await listHardwareProducts()}
}
