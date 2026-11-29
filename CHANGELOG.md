# Changelog

## 0.1.0 — 2026-11-30

首个公开版本。从一个跑在 Android 版 DSH 上的插件抽出来，脱敏后独立成库。

**功能**

- 注册 prompt 变量 `character_card`，每次组装系统提示时读当前选中的卡；
- 存 `$DSH_HOME/persona-cards.json`，首次运行自动写入默认卡片集合；
- `GET /persona-cards` 列卡、`POST /persona-cards/select` 选卡，均带同源校验；
- 设置页新增「角色卡」分区（`settings.section`，排在记忆之后）；
- 三层降级：坏卡片丢弃 → 选中的卡不存在时回退 `deepseek` → 文件不可读时用内置兜底卡；
- 写盘用 `.tmp` + `rename` 原子覆盖。

**已知限制**

- 只影响对话模式，工作模式的 persona 是静态文本；
- 代码无热重载，改插件本身要重启；改卡片正文不用；
- 未在桌面版 DSH 上实测。
