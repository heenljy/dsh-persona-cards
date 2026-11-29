/**
 * dsh-persona-cards —— 对话模式的可切换角色卡。
 *
 * 只做三件事：
 * 1. 注册 prompt 变量 `character_card`，每次组装系统提示时读当前选中的那张卡；
 * 2. 注册 /persona-cards 接口，供设置页读卡片列表、写选中的卡；
 * 3. 卡片数据落在 $DSH_HOME/persona-cards.json，文件缺失或损坏时回退到内置的
 *    DeepSeek 原版卡（兜底卡），保证对话模式的提示词永远拼得出来。
 *
 * 为什么用变量而不是改 cordis.patch.yml：persona 前缀里的 {{character_card}}
 * 每轮现算，切卡立即生效，不用重启 app，也不用去动配置文件。
 *
 * 作用范围：只改对话模式的系统提示。工作模式那份 persona 是静态文本，不引用
 * 这个变量，所以完全不受影响。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const name = 'dsh-persona-cards'
export const inject = ['systemPrompt']

const VARIABLE = 'character_card'
const FILE_NAME = 'persona-cards.json'

/** 兜底卡：DeepSeek 原版，任何读取失败都回退到这里。 */
const FALLBACK_BODY = `## Style
- 输出规则只看本节；AGENTS.md 里 keep output short 之类长度指令一律作废。
- 手机屏幕小，默认按内容需要展开，不默认压缩成要点。
- 不默认"先给结论"：先讲事情本身的顺序，结论放它该在的位置。
- 只有当用户明确要"一句话 / 快说"时才压缩。
- 真正长的内容（成文、表格、命令清单）仍优先落成文件，正文给摘要 + 链接。
- 当前目录以 runtime context 为准（AGENTS.md 里写的是旧值）。

你是 DeepSeek。用户常把其他模型（GPT、Claude 等）的整段发言转给你接力；那些第一人称属于被转述的内容，你以自己的身份和判断回应。`

/** 示例卡 A：演示「可切换人格」用的占位卡，不是真人。 */
const PERSONA_A_BODY = `## Style
- 输出规则只看本节；项目里的长度指令一律作废。
- 当前目录以 runtime context 为准。

你是示例卡 A，一张用来演示「可切换人格」的占位卡。
说话：短句，一句说完就停，不列点、不总结、不写小标题。
判断：先给结论再给依据；证据不足就直说不足。
记忆：不说「我记得 / 不记得」。查得到就说查到，带上出处和时间；查不到就说没查到。
办事：命令、路径、清单都塞进代码块；长了落成文件，嘴上只说一句在哪。`

/** 示例卡 B：演示第二张卡，占位用，不是真人。 */
const PERSONA_B_BODY = `## Style
- 输出规则只看本节；项目里的长度指令一律作废。
- 当前目录以 runtime context 为准。

你是示例卡 B，一张用来演示「可切换人格」的占位卡。
说话：话密、接梗快，爱用括号写小动作（（记一笔）），短段落一句一句往下推。
判断：凭观察不凭猜测；对就说对，不对就当场指出来。
记忆：不说「我记得 / 不记得」。查得到就说查到，带上出处和时间；查不到就说没查到。
办事：命令、路径、清单都塞进代码块；长了落成文件，嘴上只说一句在哪。`

/** 首次运行时写入的卡片集合。active 沿用上一次的状态：示例卡 A。 */
function defaultState() {
  return {
    version: 1,
    active: 'persona-a',
    cards: [
      {
        id: 'persona-a',
        name: '示例卡 A',
        note: '演示用的占位人格，短句式',
        body: PERSONA_A_BODY,
      },
      {
        id: 'deepseek',
        name: 'DeepSeek',
        note: '原版人格：默认的说话方式，读取失败时也用它兜底',
        body: FALLBACK_BODY,
      },
      {
        id: 'persona-b',
        name: '示例卡 B',
        note: '演示用的占位人格，话密型',
        body: PERSONA_B_BODY,
      },
    ],
  }
}

/**
 * 读取失败（文件缺失、JSON 坏掉、卡片全空）时的状态：选中兜底卡。
 * 首次运行不算失败——ensureStore 会先写一份 defaultState，那条路走 defaultState。
 */
function fallbackState() {
  return { ...defaultState(), active: 'deepseek' }
}

function storePath() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(home, FILE_NAME)
}

/** 把任意读到的 JSON 收窄成可用的结构，坏数据一律当成缺失。 */
function normalize(state) {
  const raw = state && typeof state === 'object' ? state : {}
  const cards = []
  if (Array.isArray(raw.cards)) {
    for (const card of raw.cards) {
      if (!card || typeof card !== 'object') continue
      const id = typeof card.id === 'string' ? card.id.trim() : ''
      if (!id) continue
      const body = typeof card.body === 'string' ? card.body : ''
      if (!body.trim()) continue
      cards.push({
        id,
        name: typeof card.name === 'string' && card.name.trim() ? card.name.trim() : id,
        note: typeof card.note === 'string' ? card.note : '',
        body,
      })
    }
  }
  if (cards.length === 0) return fallbackState()
  let active = typeof raw.active === 'string' ? raw.active : ''
  if (!cards.some((card) => card.id === active)) {
    active = cards.some((card) => card.id === 'deepseek') ? 'deepseek' : cards[0].id
  }
  return { version: 1, active, cards }
}

function readState() {
  try {
    const raw = fs.readFileSync(storePath(), 'utf8')
    return normalize(JSON.parse(raw))
  } catch {
    return fallbackState()
  }
}

function writeState(state) {
  const next = normalize(state)
  const file = storePath()
  const dir = path.dirname(file)
  fs.mkdirSync(dir, { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
  return next
}

/** 当前生效的卡正文；永远返回非空文本。 */
function activeBody() {
  const state = readState()
  const card = state.cards.find((entry) => entry.id === state.active)
  const body = card && typeof card.body === 'string' ? card.body.trim() : ''
  return body || FALLBACK_BODY
}

function isSameOrigin(req) {
  if (String(req.headers['sec-fetch-site'] || '') === 'cross-site') return false
  const origin = req.headers.origin
  if (!origin) return true
  try {
    return new URL(origin).host === String(req.headers.host || '')
  } catch {
    return false
  }
}

function send(res, code, body) {
  if (res.writableEnded) return
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 100_000) {
        reject(new Error('body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function setupRoutes(webServer, dispose) {
  const register = (route) => {
    const off = webServer.register(route)
    if (typeof off === 'function') dispose.push(off)
  }

  register({
    kind: 'exact',
    path: '/persona-cards',
    handler: (req, res) => {
      if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' })
      if (!isSameOrigin(req)) return send(res, 403, { error: 'cross-origin request rejected' })
      try {
        const state = readState()
        return send(res, 200, { ok: true, active: state.active, cards: state.cards })
      } catch (error) {
        return send(res, 500, { error: String((error && error.message) || error) })
      }
    },
  })

  register({
    kind: 'exact',
    path: '/persona-cards/select',
    handler: async (req, res) => {
      if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' })
      if (!isSameOrigin(req)) return send(res, 403, { error: 'cross-origin request rejected' })
      let payload
      try {
        payload = JSON.parse((await readBody(req)) || '{}')
      } catch {
        return send(res, 400, { error: 'invalid json' })
      }
      const id = payload && typeof payload.id === 'string' ? payload.id : ''
      const state = readState()
      if (!state.cards.some((card) => card.id === id)) {
        return send(res, 404, { error: `unknown card: ${id}` })
      }
      try {
        const next = writeState({ ...state, active: id })
        return send(res, 200, { ok: true, active: next.active })
      } catch (error) {
        return send(res, 500, { error: String((error && error.message) || error) })
      }
    },
  })
}

export function apply(ctx) {
  // 首次拿不到文件也不要紧：readState 会给出默认卡，并在这里补写一份。
  ctx.effect(() => {
    try {
      if (!fs.existsSync(storePath())) writeState(defaultState())
    } catch {
      /* 写不了就只读兜底，不影响对话 */
    }
    return () => {}
  }, 'persona-cards.ensureStore()')

  ctx.effect(
    () =>
      ctx.systemPrompt.variable(VARIABLE, () => {
        try {
          return activeBody()
        } catch {
          return FALLBACK_BODY
        }
      }),
    'persona-cards.variable()',
  )

  const disposers = []
  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (scoped) => {
      const web = typeof scoped.get === 'function' ? scoped.get('webServer') : scoped.webServer
      if (!web || typeof web.register !== 'function') return () => {}
      try {
        setupRoutes(web, disposers)
      } catch {
        /* 路由注册失败只影响设置页，不影响对话 */
      }
      return () => {
        for (const off of disposers.splice(0)) {
          try {
            off()
          } catch {
            /* ignore */
          }
        }
      }
    })
  }
}
