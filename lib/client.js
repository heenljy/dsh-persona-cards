/**
 * 浏览器半侧：在「设置」里加一个「角色卡」分区，排在「记忆」后面。
 *
 * 只负责展示和选择：卡片列表来自宿主插件的 /persona-cards 接口，
 * 点一张就 POST 一次，宿主那边写文件、下一轮系统提示就换人。
 * 不引入组件库，样式用主题变量 + 内联，跟设置页深浅色一起走。
 */
window.__ModuleLoader__.load({
  id: `dsh-persona-cards`,
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports

    const { jsx } = require('react/jsx-runtime')
    const React = require('react')
    const { useEffect, useState } = React

    const DIMMED = 'var(--dsw-alias-label-primary-dimmed, rgba(140,140,140,0.95))'
    const FOREGROUND = 'var(--dsw-alias-label-primary, inherit)'
    const BORDER = 'var(--dsw-alias-border-l1, rgba(128,128,128,0.28))'
    const BRAND = 'var(--dsw-alias-brand-primary, #4c8dff)'
    const CARD_BG = 'var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.07))'
    const CARD_BG_ACTIVE = 'var(--dsw-alias-bg-layer-2, rgba(76,141,255,0.10))'

    function previewOf(body) {
      const lines = String(body || '')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
        .slice(0, 4)
      return lines.join('\n')
    }

    function PersonaCardsSection() {
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [pending, setPending] = useState('')

      useEffect(() => {
        let alive = true
        fetch('/persona-cards', { headers: { accept: 'application/json' } })
          .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`))))
          .then((payload) => {
            if (alive) setData(payload)
          })
          .catch((cause) => {
            if (alive) setError(`读取失败：${cause && cause.message ? cause.message : cause}`)
          })
        return () => {
          alive = false
        }
      }, [])

      async function choose(id) {
        if (!id || pending) return
        setPending(id)
        setError('')
        try {
          const response = await fetch('/persona-cards/select', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id }),
          })
          const payload = await response.json().catch(() => ({}))
          if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`)
          setData((previous) => (previous ? { ...previous, active: payload.active || id } : previous))
        } catch (cause) {
          setError(`切换失败：${cause && cause.message ? cause.message : cause}`)
        } finally {
          setPending('')
        }
      }

      function renderCard(card, active) {
        const busy = pending === card.id
        return jsx(
          'button',
          {
            key: card.id,
            type: 'button',
            onClick: () => choose(card.id),
            disabled: Boolean(pending),
            style: {
              display: 'block',
              width: '100%',
              boxSizing: 'border-box',
              textAlign: 'left',
              padding: '12px 14px',
              borderRadius: '12px',
              border: active ? `2px solid ${BRAND}` : `1px solid ${BORDER}`,
              background: active ? CARD_BG_ACTIVE : CARD_BG,
              color: FOREGROUND,
              fontFamily: 'inherit',
              cursor: pending ? 'default' : 'pointer',
              opacity: pending && !busy ? 0.55 : 1,
              transition: 'border-color 120ms ease, background 120ms ease',
            },
            children: [
              jsx('div', {
                key: 'head',
                style: { display: 'flex', alignItems: 'baseline', gap: '8px' },
                children: [
                  jsx('span', {
                    key: 'name',
                    style: { fontSize: '15px', fontWeight: 600, lineHeight: 1.4 },
                    children: card.name,
                  }),
                  jsx('span', {
                    key: 'mark',
                    style: {
                      marginLeft: 'auto',
                      fontSize: '12px',
                      color: active ? BRAND : DIMMED,
                      whiteSpace: 'nowrap',
                    },
                    children: active ? '使用中' : busy ? '切换中…' : '点击切换',
                  }),
                ],
              }),
              card.note
                ? jsx('div', {
                    key: 'note',
                    style: { marginTop: '4px', fontSize: '12px', lineHeight: 1.5, color: DIMMED },
                    children: card.note,
                  })
                : null,
              jsx('div', {
                key: 'preview',
                style: {
                  marginTop: '8px',
                  fontSize: '12px',
                  lineHeight: 1.65,
                  color: DIMMED,
                  whiteSpace: 'pre-wrap',
                  overflow: 'hidden',
                  maxHeight: '5em',
                },
                children: previewOf(card.body),
              }),
            ],
          },
        )
      }

      const current = data && Array.isArray(data.cards) ? data.cards.find((card) => card.id === data.active) : null

      return jsx('div', {
        style: {
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          padding: '2px 0 8px',
          color: FOREGROUND,
        },
        children: [
          jsx('div', {
            key: 'lead',
            style: { fontSize: '12px', lineHeight: 1.6, color: DIMMED },
            children: current
              ? `只影响对话模式。当前生效：${current.name}；切换后从下一轮对话起生效。`
              : '只影响对话模式。切换后从下一轮对话起生效。',
          }),
          error
            ? jsx('div', {
                key: 'error',
                style: { fontSize: '12px', lineHeight: 1.5, color: 'var(--dsw-alias-state-error-primary, #e5484d)' },
                children: error,
              })
            : null,
          data === null && !error
            ? jsx('div', { key: 'loading', style: { fontSize: '13px', color: DIMMED }, children: '读取中…' })
            : null,
          ...(data && Array.isArray(data.cards)
            ? data.cards.map((card) => renderCard(card, data.active === card.id))
            : []),
        ],
      })
    }

    const inject = ['slots']

    function apply(ctx) {
      ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          {
            name: 'settings.section',
            id: 'persona-cards',
            order: 1,
            label: () => '角色卡',
          },
          PersonaCardsSection,
        ),
      )
    }

    exports.apply = apply
    exports.inject = inject
    return module.exports
  },
})
