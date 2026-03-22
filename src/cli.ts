#!/usr/bin/env node

import { homedir } from 'node:os'
import { login } from './login.js'
import { startBridge } from './bridge.js'
import { loadCredentials, loadAccess, addToAllowlist, saveAccess, CREDENTIALS_FILE, ACCESS_FILE } from './config.js'

const VERSION = '0.1.0'

const HELP = `
wechat-cc v${VERSION}
Bridge WeChat to your local Claude Code CLI

Usage:
  wechat-cc login                    扫码登录微信
  wechat-cc start [options]          启动桥接
  wechat-cc status                   查看当前状态
  wechat-cc allow <userId>           添加允许的用户
  wechat-cc remove <userId>          移除用户
  wechat-cc help                     显示帮助

Start options:
  --cwd <dir>         Claude 工作目录 (default: ~)
  --model <model>     指定模型 (e.g. claude-sonnet-4-6)
  --timeout <ms>      超时时间 (default: 300000)
`

function getArg(args: string[], name: string, defaultVal: string): string {
  const idx = args.indexOf(name)
  if (idx === -1 || idx + 1 >= args.length) return defaultVal
  return args[idx + 1]
}

async function main() {
  const args = process.argv.slice(2)
  const command = args[0]

  switch (command) {
    case 'login': {
      await login()
      break
    }

    case 'start': {
      const cwd = getArg(args, '--cwd', homedir())
      const model = getArg(args, '--model', '')
      const timeoutMs = Number(getArg(args, '--timeout', '300000'))
      await startBridge({ cwd, model, timeoutMs })
      break
    }

    case 'status': {
      const creds = loadCredentials()
      const access = loadAccess()

      console.log('\n📱 WeChat-CC Status\n')

      if (creds?.token) {
        console.log(`  凭证:    ✅ 已配置`)
        console.log(`  Token:   ${creds.token.slice(0, 12)}...`)
        console.log(`  API:     ${creds.baseUrl}`)
        if (creds.userId) console.log(`  User:    ${creds.userId}`)
      } else {
        console.log(`  凭证:    ❌ 未配置 (运行 wechat-cc login)`)
      }

      console.log(`\n  策略:    ${access.dmPolicy}`)
      console.log(`  允许列表: ${access.allowFrom.length} 个用户`)
      for (const u of access.allowFrom) {
        console.log(`    - ${u}`)
      }

      console.log(`\n  凭证文件: ${CREDENTIALS_FILE}`)
      console.log(`  访问文件: ${ACCESS_FILE}\n`)
      break
    }

    case 'allow': {
      const userId = args[1]
      if (!userId) {
        console.error('Usage: wechat-cc allow <userId>')
        process.exit(1)
      }
      addToAllowlist(userId)
      console.log(`✅ 已添加: ${userId}`)
      break
    }

    case 'remove': {
      const userId = args[1]
      if (!userId) {
        console.error('Usage: wechat-cc remove <userId>')
        process.exit(1)
      }
      const access = loadAccess()
      access.allowFrom = access.allowFrom.filter(u => u !== userId)
      saveAccess(access)
      console.log(`✅ 已移除: ${userId}`)
      break
    }

    case 'help':
    case '--help':
    case '-h':
    case undefined: {
      console.log(HELP)
      break
    }

    case '--version':
    case '-v': {
      console.log(VERSION)
      break
    }

    default: {
      console.error(`Unknown command: ${command}`)
      console.log(HELP)
      process.exit(1)
    }
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
