// 乐牛：平台自己管账号密码。管理员给每人建账号、设密码；登录页填账号和密码。
// 账号就是邮箱 @ 前面那段（zhaoliang → zhaoliang@leniu.local），平台内部仍按邮箱认人。
// 密码用 scrypt 加盐后存在单独的 leniuPasswords 表里，不放进 users 表，接口返回用户信息时不会带出去。
import crypto from 'crypto'
import util from 'util'
import r from 'rethinkdb'
import db from '../db/index.js'

export const ACCOUNT_DOMAIN = 'leniu.local'
export const MIN_PASSWORD_LENGTH = 6
const MAX_FAILURES = 5
const LOCK_MS = 10 * 60 * 1000

type Scrypt = (pw: string, salt: Buffer, len: number) => Promise<Buffer>
const scrypt = util.promisify(crypto.scrypt) as Scrypt

export function isValidPassword(password: unknown): password is string {
  return typeof password === 'string' &&
    password.length >= MIN_PASSWORD_LENGTH && password.length <= 128
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16)
  const hash = await scrypt(password, salt, 64)
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
}

export async function verifyHash(
  password: string
, stored: string | undefined | null
): Promise<boolean> {
  const [kind, saltHex, hashHex] = String(stored || '').split('$')
  if (kind !== 'scrypt' || !saltHex || !hashHex) {
    return false
  }
  const expected = Buffer.from(hashHex, 'hex')
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length)
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
}

// 登录只用中文姓名；姓名在平台里不能重名（建账号时检查）
export async function findEmailsByName(name: string): Promise<string[]> {
  const value = String(name || '').trim()
  if (!value) {
    return []
  }
  const cursor = await db.run(r.table('users').filter({name: value}).pluck('email')) as
    unknown as {toArray(): Promise<Array<{email: string}>>}
  const rows = await cursor.toArray()
  return rows.map((row) => row.email)
}

// 新账号内部用的标识（平台按邮箱认人，这里自动生成，用户看不到也不用记）
export function newAccountEmail(): string {
  return `u${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}@${ACCOUNT_DOMAIN}`
}

// mustChange：管理员设的初始密码、重置的密码，第一次登录必须先改
export async function setPassword(
  email: string
, password: string
, mustChange = false
): Promise<void> {
  const hash = await hashPassword(password)
  await db.run(r.table('leniuPasswords').insert(
    {email, hash, mustChange, updatedAt: r.now()}
  , {conflict: 'replace'}
  ))
}

export async function mustChangePassword(email: string): Promise<boolean> {
  const row = await db.run(r.table('leniuPasswords').get(email)) as {mustChange?: boolean} | null
  return Boolean(row?.mustChange)
}

export async function hasPassword(email: string): Promise<boolean> {
  const row = await db.run(r.table('leniuPasswords').get(email)) as {hash?: string} | null
  return Boolean(row?.hash)
}

export async function checkPassword(email: string, password: string): Promise<boolean> {
  const row = await db.run(r.table('leniuPasswords').get(email)) as {hash?: string} | null
  return verifyHash(password, row?.hash)
}

export async function deletePassword(email: string): Promise<void> {
  await db.run(r.table('leniuPasswords').get(email).delete())
}

// 连续输错 5 次锁 10 分钟（按账号记，在登录服务的内存里）
const failures = new Map<string, {count: number, lockedUntil: number}>()

export function lockedFor(email: string, now = Date.now()): number {
  const entry = failures.get(email)
  return entry && entry.lockedUntil > now ? entry.lockedUntil - now : 0
}

export function recordFailure(email: string, now = Date.now()): void {
  const entry = failures.get(email) || {count: 0, lockedUntil: 0}
  entry.count += 1
  if (entry.count >= MAX_FAILURES) {
    entry.count = 0
    entry.lockedUntil = now + LOCK_MS
  }
  failures.set(email, entry)
}

export function recordSuccess(email: string): void {
  failures.delete(email)
}
