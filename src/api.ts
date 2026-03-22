import { randomBytes } from 'node:crypto'

function randomWechatUin(): string {
  const uint32 = randomBytes(4).readUInt32BE(0)
  return Buffer.from(String(uint32), 'utf-8').toString('base64')
}

function buildHeaders(token: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'AuthorizationType': 'ilink_bot_token',
    'Authorization': `Bearer ${token}`,
    'X-WECHAT-UIN': randomWechatUin(),
  }
}

export async function apiFetch(
  baseUrl: string,
  token: string,
  endpoint: string,
  body: object,
  timeoutMs = 15000,
): Promise<any> {
  const url = new URL(endpoint, baseUrl)
  const bodyStr = JSON.stringify(body)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url.toString(), {
      method: 'POST',
      headers: { ...buildHeaders(token), 'Content-Length': String(Buffer.byteLength(bodyStr, 'utf-8')) },
      body: bodyStr,
      signal: controller.signal,
    })
    clearTimeout(timer)
    const text = await res.text()
    if (!res.ok) throw new Error(`${endpoint} ${res.status}: ${text}`)
    return JSON.parse(text)
  } catch (err) {
    clearTimeout(timer)
    throw err
  }
}

export async function getUpdates(baseUrl: string, token: string, buf: string): Promise<any> {
  try {
    return await apiFetch(baseUrl, token, 'ilink/bot/getupdates', {
      get_updates_buf: buf,
      base_info: { channel_version: '0.1.0' },
    }, 35000)
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { ret: 0, msgs: [], get_updates_buf: buf }
    }
    throw err
  }
}

export async function sendMessage(
  baseUrl: string,
  token: string,
  to: string,
  text: string,
  contextToken: string,
): Promise<void> {
  await apiFetch(baseUrl, token, 'ilink/bot/sendmessage', {
    msg: {
      from_user_id: '',
      to_user_id: to,
      client_id: `wechat-cc-${Date.now()}-${randomBytes(4).toString('hex')}`,
      message_type: 2,
      message_state: 2,
      item_list: [{ type: 1, text_item: { text } }],
      context_token: contextToken,
    },
    base_info: { channel_version: '0.1.0' },
  })
}

export function extractText(msg: any): string {
  const items = msg.item_list ?? []
  const parts: string[] = []
  for (const item of items) {
    if (item.type === 1 && item.text_item?.text) parts.push(item.text_item.text)
    else if (item.type === 2) parts.push('(image)')
    else if (item.type === 3) parts.push(item.voice_item?.text ?? '(voice)')
    else if (item.type === 4) parts.push(`(file: ${item.file_item?.file_name ?? 'unknown'})`)
    else if (item.type === 5) parts.push('(video)')
  }
  return parts.join('\n') || '(empty message)'
}

export function chunk(text: string, limit = 2000): string[] {
  if (text.length <= limit) return [text]
  const out: string[] = []
  let rest = text
  while (rest.length > limit) {
    const line = rest.lastIndexOf('\n', limit)
    const space = rest.lastIndexOf(' ', limit)
    const cut = line > limit / 2 ? line : space > 0 ? space : limit
    out.push(rest.slice(0, cut))
    rest = rest.slice(cut).replace(/^\n+/, '')
  }
  if (rest) out.push(rest)
  return out
}
