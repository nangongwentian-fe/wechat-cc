import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const STATE_DIR = join(homedir(), '.claude', 'channels', 'weixin')
export const CREDENTIALS_FILE = join(STATE_DIR, 'credentials.json')
export const ACCESS_FILE = join(STATE_DIR, 'access.json')
export const SYNC_BUF_FILE = join(STATE_DIR, 'sync_buf.txt')

export type Credentials = {
  token: string
  baseUrl: string
  userId?: string
  accountId?: string
}

export type Access = {
  dmPolicy: 'pairing' | 'allowlist' | 'disabled'
  allowFrom: string[]
  pending: Record<string, unknown>
}

export function ensureStateDir(): void {
  mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 })
}

export function loadCredentials(): Credentials | null {
  try {
    return JSON.parse(readFileSync(CREDENTIALS_FILE, 'utf8'))
  } catch {
    return null
  }
}

export function saveCredentials(data: Credentials): void {
  ensureStateDir()
  const tmp = CREDENTIALS_FILE + '.tmp'
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 })
  renameSync(tmp, CREDENTIALS_FILE)
}

export function loadAccess(): Access {
  try {
    const raw = JSON.parse(readFileSync(ACCESS_FILE, 'utf8'))
    return {
      dmPolicy: raw.dmPolicy ?? 'pairing',
      allowFrom: raw.allowFrom ?? [],
      pending: raw.pending ?? {},
    }
  } catch {
    return { dmPolicy: 'pairing', allowFrom: [], pending: {} }
  }
}

export function saveAccess(access: Access): void {
  ensureStateDir()
  const tmp = ACCESS_FILE + '.tmp'
  writeFileSync(tmp, JSON.stringify(access, null, 2) + '\n', { mode: 0o600 })
  renameSync(tmp, ACCESS_FILE)
}

export function addToAllowlist(userId: string): void {
  const access = loadAccess()
  if (!access.allowFrom.includes(userId)) {
    access.allowFrom.push(userId)
  }
  saveAccess(access)
}
