# wechat-cc

将微信消息桥接到本机 Claude Code CLI — 在手机上随时与 Claude 对话。

> Bridge WeChat to your local Claude Code CLI — real-time AI chat from your phone.

## 特点

- **真正实时** — 微信消息到达即刻处理，无延迟
- **零配置** — 直接调用本机 `claude` CLI，继承你的 CLAUDE.md、memory、MCP、skills 等所有配置
- **会话连续** — 使用 `claude --continue` 自动续接上次对话
- **极简** — 无数据库，无后台服务，无需公网 IP
- **安全** — 允许列表控制谁能发消息

## 工作原理

```
微信 → iLink Bot API (long-poll) → wechat-cc → claude --print → 回复 → 微信
```

wechat-cc 作为一个独立进程运行，通过 HTTP long-poll 接收微信消息，调用 `claude` CLI 处理，然后把回复发回微信。不依赖 MCP Channels 功能。

## 前置要求

- [Node.js](https://nodejs.org/) >= 18
- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) 已安装并登录

## 快速开始

### 安装

```bash
npm install -g wechat-cc
```

或直接用 npx：

```bash
npx wechat-cc login
npx wechat-cc start
```

### 1. 登录微信

```bash
wechat-cc login
```

扫描终端中的二维码，在微信中确认即可。凭证会自动保存。

### 2. 启动桥接

```bash
wechat-cc start
```

然后在微信中给机器人发消息，Claude 会自动回复。

### 启动选项

```bash
wechat-cc start --cwd ~/my-project     # 指定 Claude 工作目录
wechat-cc start --model claude-opus-4-6 # 指定模型
wechat-cc start --timeout 600000        # 超时时间 (ms，默认 5 分钟)
```

## 命令一览

| 命令 | 说明 |
|---|---|
| `wechat-cc login` | 扫码登录微信 |
| `wechat-cc start` | 启动桥接 |
| `wechat-cc status` | 查看当前状态 |
| `wechat-cc allow <userId>` | 添加允许的用户 |
| `wechat-cc remove <userId>` | 移除用户 |

## 配置文件

凭证和访问控制存储在 `~/.claude/channels/weixin/`：

```
~/.claude/channels/weixin/
├── credentials.json   # 微信 iLink Bot 凭证
└── access.json        # 允许列表和策略
```

## 与 Claude Code Channels 插件的区别

Claude Code 的 [Channels 功能](https://docs.anthropic.com/en/docs/claude-code/channels) 通过 MCP 协议实现实时消息推送，但目前受服务端 feature flag (`tengu_harbor`) 限制，许多用户无法使用。

wechat-cc 绕开了这个限制：不使用 MCP/Channels，而是直接调用 `claude` CLI。消息到达后 spawn 一个 claude 进程处理，拿到输出后发回微信。简单、可靠、无需等待官方开放 Channels。

## License

MIT
