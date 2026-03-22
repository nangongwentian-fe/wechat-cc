import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { getUpdates, sendMessage, extractText, chunk } from './api.js'
import { loadCredentials, loadAccess, STATE_DIR, SYNC_BUF_FILE } from './config.js'

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

export interface BridgeOptions {
  cwd: string
  model: string
  timeoutMs: number
}

// --- Claude CLI bridge ---

function runClaude(prompt: string, opts: BridgeOptions): Promise<string> {
  const args = [
    '--print',
    '--dangerously-skip-permissions',
    '--continue',
    ...(opts.model ? ['--model', opts.model] : []),
    prompt,
  ]

  return new Promise((resolve) => {
    const proc = spawn('claude', args, {
      cwd: opts.cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    let stdout = ''
    let stderr = ''

    proc.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
    proc.stderr.on('data', (d: Buffer) => { stderr += d.toString() })

    const timer = setTimeout(() => {
      proc.kill('SIGTERM')
      resolve(`⚠️ Claude 超时 (${opts.timeoutMs / 1000}s)`)
    }, opts.timeoutMs)

    proc.on('close', (code) => {
      clearTimeout(timer)
      if (code !== 0) {
        resolve(`⚠️ Claude 错误: ${stderr.trim() || `exit code ${code}`}`)
        return
      }
      resolve(stdout.trim())
    })

    proc.on('error', (err) => {
      clearTimeout(timer)
      resolve(`⚠️ 无法启动 Claude: ${err.message}`)
    })
  })
}

// --- Main bridge ---

export async function startBridge(opts: BridgeOptions): Promise<void> {
  const creds = loadCredentials()
  if (!creds?.token || !creds?.baseUrl) {
    console.error('❌ 未找到微信凭证，请先运行: wechat-cc login')
    process.exit(1)
  }

  const baseUrl = creds.baseUrl.endsWith('/') ? creds.baseUrl : `${creds.baseUrl}/`
  const token = creds.token
  const allowlist = loadAccess().allowFrom
  const cwd = resolve(opts.cwd.replace(/^~/, homedir()))

  console.log(`
╔══════════════════════════════════════════╗
║      WeChat ↔ Claude Code Bridge        ║
╠══════════════════════════════════════════╣
║  CWD:     ${cwd.slice(0, 30).padEnd(30)}║
║  Model:   ${(opts.model || 'default').padEnd(30)}║
║  Timeout: ${(opts.timeoutMs / 1000 + 's').padEnd(30)}║
║  Users:   ${(allowlist.length + ' allowed').padEnd(30)}║
╚══════════════════════════════════════════╝
`)
  console.log('等待微信消息...\n')

  const inFlight = new Set<string>()

  let syncBuf = ''
  try { syncBuf = readFileSync(SYNC_BUF_FILE, 'utf8').trim() } catch {}

  const MAX_FAILURES = 3
  let failures = 0

  while (true) {
    try {
      const resp = await getUpdates(baseUrl, token, syncBuf)

      if (resp.ret !== undefined && resp.ret !== 0) {
        failures++
        console.error(`[poll] error ret=${resp.ret} (${failures}/${MAX_FAILURES})`)
        await sleep(failures >= MAX_FAILURES ? (failures = 0, 30000) : 2000)
        continue
      }

      failures = 0

      if (resp.get_updates_buf) {
        syncBuf = resp.get_updates_buf
        mkdirSync(STATE_DIR, { recursive: true })
        writeFileSync(SYNC_BUF_FILE, syncBuf)
      }

      for (const msg of resp.msgs ?? []) {
        if (msg.message_type !== 1) continue
        const senderId = msg.from_user_id
        if (!senderId || !msg.context_token) continue

        // Check allowlist
        if (!allowlist.includes(senderId)) {
          console.log(`[drop] ${senderId} not in allowlist`)
          continue
        }

        const text = extractText(msg)
        const contextToken = msg.context_token
        console.log(`[recv] ${text.slice(0, 80)}`)

        if (inFlight.has(senderId)) {
          console.log(`[busy] still processing previous message`)
          await sendMessage(baseUrl, token, senderId, '正在处理上一条消息，请稍候...', contextToken)
          continue
        }

        // Handle async — don't block the poll loop
        inFlight.add(senderId)
        ;(async () => {
          try {
            console.log(`[claude] thinking...`)
            const reply = await runClaude(text, { ...opts, cwd })
            if (!reply) return

            const chunks = chunk(reply)
            console.log(`[send] ${chunks.length} chunk(s)`)
            for (const c of chunks) {
              await sendMessage(baseUrl, token, senderId, c, contextToken)
            }
          } catch (err) {
            console.error(`[error] ${err}`)
            await sendMessage(baseUrl, token, senderId, '⚠️ 处理消息时出错', contextToken).catch(() => {})
          } finally {
            inFlight.delete(senderId)
          }
        })()
      }
    } catch (err) {
      failures++
      console.error(`[poll] error (${failures}/${MAX_FAILURES}): ${err}`)
      await sleep(failures >= MAX_FAILURES ? (failures = 0, 30000) : 2000)
    }
  }
}
