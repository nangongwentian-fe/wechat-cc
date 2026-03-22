import { saveCredentials, addToAllowlist } from './config.js'

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

const DEFAULT_BASE_URL = 'https://ilinkai.weixin.qq.com/'

export async function login(): Promise<void> {
  const baseUrl = DEFAULT_BASE_URL

  // Step 1: fetch QR code
  console.log('正在获取登录二维码...\n')

  const qrRes = await fetch(`${baseUrl}ilink/bot/get_bot_qrcode?bot_type=3`)
  if (!qrRes.ok) {
    console.error(`获取二维码失败: ${qrRes.status}`)
    process.exit(1)
  }

  const qrData = await qrRes.json() as any
  const qrcodeToken: string = qrData.qrcode
  const qrcodeUrl: string = qrData.qrcode_img_content

  // Render QR in terminal
  const qt = (await import('qrcode-terminal')).default
  qt.generate(qrcodeUrl, { small: true })

  console.log('\n用微信扫描上方二维码，或在微信中打开以下链接：')
  console.log(`\n  ${qrcodeUrl}\n`)

  // Step 2: poll for scan
  const POLL_INTERVAL = 3000
  const TIMEOUT = 5 * 60_000
  const deadline = Date.now() + TIMEOUT
  let scannedShown = false

  while (Date.now() < deadline) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 35000)
    let resp: any

    try {
      const res = await fetch(
        `${baseUrl}ilink/bot/get_qrcode_status?qrcode=${encodeURIComponent(qrcodeToken)}`,
        { signal: controller.signal },
      )
      clearTimeout(timer)
      if (!res.ok) throw new Error(`poll failed: ${res.status}`)
      resp = await res.json()
    } catch (err: any) {
      clearTimeout(timer)
      if (err?.name === 'AbortError') {
        await sleep(POLL_INTERVAL)
        continue
      }
      throw err
    }

    switch (resp.status) {
      case 'wait':
        break

      case 'scaned':
        if (!scannedShown) {
          console.log('已扫码，请在微信上点击确认...')
          scannedShown = true
        }
        break

      case 'expired':
        console.error('二维码已过期，请重新运行 wechat-cc login')
        process.exit(1)
        break

      case 'confirmed': {
        const creds = {
          token: resp.bot_token,
          baseUrl: resp.baseurl ?? baseUrl,
          accountId: resp.ilink_bot_id,
          userId: resp.ilink_user_id,
        }

        saveCredentials(creds)

        if (creds.userId) {
          addToAllowlist(creds.userId)
        }

        console.log('\n✅ 微信连接成功！')
        console.log(`  凭证已保存`)
        if (creds.userId) {
          console.log(`  你的账号已加入允许列表`)
        }
        console.log('\n运行 wechat-cc start 开始桥接\n')
        return
      }
    }

    await sleep(POLL_INTERVAL)
  }

  console.error('登录超时，请重新运行 wechat-cc login')
  process.exit(1)
}
