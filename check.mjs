#!/usr/bin/env node
/**
 * 冒烟测试。不依赖 DSH 运行时：用桩 ctx 走一遍 apply()，
 * 检查变量注册、默认卡片落盘、以及各种坏数据下的回退。
 *
 *   node check.mjs
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-cards-'))
process.env.DSH_HOME = home

const mod = await import('./lib/index.js')
const store = path.join(home, 'persona-cards.json')

let pass = 0
const ok = (name) => {
  pass += 1
  console.log(`  ok   ${name}`)
}

const labels = []
const variables = {}
const ctx = {
  effect(fn, label) {
    labels.push(label)
    const disposer = fn()
    return typeof disposer === 'function' ? disposer : () => {}
  },
  systemPrompt: {
    variable(name, get) {
      variables[name] = get
      return () => {}
    },
  },
  inject() {},
}

mod.apply(ctx)
ok('apply() 不抛错')

assert.equal(mod.name, 'dsh-persona-cards')
assert.deepEqual(mod.inject, ['systemPrompt'])
ok('导出 name / inject')

assert.ok(labels.length >= 2, '应注册至少两个 effect')
assert.ok(fs.existsSync(store), 'persona-cards.json 应被创建')

const first = JSON.parse(fs.readFileSync(store, 'utf8'))
assert.equal(first.cards.length, 3)
assert.equal(first.active, 'persona-a')
assert.deepEqual(
  first.cards.map((card) => card.id),
  ['persona-a', 'deepseek', 'persona-b'],
)
ok('默认卡片集合落盘（3 张，active=persona-a）')

assert.ok(typeof variables.character_card === 'function')
const body = variables.character_card()
assert.ok(body.length > 0)
assert.match(body, /示例卡 A/)
ok('character_card 变量返回当前卡正文')

fs.writeFileSync(store, JSON.stringify({ ...first, active: 'persona-b' }))
assert.match(variables.character_card(), /示例卡 B/)
ok('改 active 后变量跟着变')

fs.writeFileSync(store, '{ this is not json')
assert.match(variables.character_card(), /你是 DeepSeek/)
ok('JSON 损坏时回退到 DeepSeek 兜底卡')

fs.writeFileSync(store, JSON.stringify({ version: 1, active: 'x', cards: [] }))
assert.match(variables.character_card(), /你是 DeepSeek/)
ok('cards 为空时回退到兜底卡')

fs.writeFileSync(store, JSON.stringify({ version: 1, active: 'nope', cards: first.cards }))
assert.match(variables.character_card(), /你是 DeepSeek/)
ok('active 指向不存在的卡时回退到兜底卡')

fs.writeFileSync(
  store,
  JSON.stringify({
    version: 1,
    active: 'a',
    cards: [{ id: 'a', name: 'A', note: 'n', body: '## Style\n\n测试正文。' }, { id: 'b', body: '' }],
  }),
)
assert.equal(variables.character_card(), '## Style\n\n测试正文。')
ok('坏卡片（空 body）被丢弃，好卡片照常生效')

console.log(`\n${pass} 项通过`)
fs.rmSync(home, { recursive: true, force: true })
