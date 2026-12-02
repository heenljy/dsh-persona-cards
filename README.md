# dsh-persona-cards

给 [DeepSeek Harness](https://github.com/deepseek-ai) 用的**对话模式角色卡**插件：
在「设置」里换一张卡，下一轮对话就换成另一个说话方式——**不用重启，也不用改配置文件**。

> 本仓库内置的两张卡（示例卡 A / B）是**演示占位**，不是任何真人设定。
> 换成人格的办法见下面「用法」一节，数据放在 `$DSH_HOME/persona-cards.json`。
>
> 许可：**MIT**。这是独立插件，不是 DeepSeek Harness 官方组件。

---

## 它解决什么问题

DSH 的 persona 插件允许你在 profile 里写一段 `prefix:` 作为系统提示的开头。
想换说话方式，最直接的做法是改 `cordis.patch.yml` 再重启——但：

- 改配置要重启进程才生效（DSH 默认没有插件热重载）；
- 配置是用户状态，会跟着备份/镜像走，把私人人设写进去容易漏出去；
- 一个 profile 只能有一份 `prefix`，想存多套人格得来回替换、容易弄坏。

这个插件换了个做法：`prefix` 里只留一个**占位变量** `{{character_card}}`，
人格正文存到独立的 JSON 文件里，谁被选中由 `active` 决定，变量每轮现算。

```yaml
- id: persona
  name: '@deepseek-ai/dsh-persona'
  config:
    prefix: |
      You are a coding agent powered by the {{model}} model.

      {{character_card}}          # ← 只剩这个变量

      ## 工具速查
      ...
```

于是切卡是「写一个字段」，不是「改一段文本 + 重启」。

---

## 装法

插件只有两个文件（`lib/index.js` 服务端、`lib/client.js` 设置页），没有第三方依赖。

**1. 把包放进 profile**

从 npm 装最省事：

```sh
P="$DSH_HOME/profiles/<你的 profile>/node_modules"     # 例如 ~/.dsh/profiles/desktop/node_modules
mkdir -p "$P" && cd "$P" && npm install dsh-persona-cards
```

不用 npm 也可以从 Release 下 tgz，或直接 clone：

```sh
P="$DSH_HOME/profiles/<你的 profile>/node_modules"
mkdir -p "$P" && cd "$P"
tar xzf /path/to/dsh-persona-cards-0.1.0.tgz
mv package dsh-persona-cards
```

**2. 在 profile 的 `cordis.patch.yml` 里挂上**

```yaml
- insert:
    - id: persona-cards
      name: 'dsh-persona-cards'
```

**3. 在对话模式的 persona `prefix` 里放变量**

```yaml
- id: persona
  name: '@deepseek-ai/dsh-persona'
  config:
    prefix: |
      You are a coding agent powered by the {{model}} model.

      {{character_card}}
```

> **只做第 2 步不做第 3 步，插件能加载但看不出任何效果**——变量没人引用就不会被替换。

**4. 重启 DSH**

首次启动会在 `$DSH_HOME/persona-cards.json` 写一份默认卡片集合。
之后设置页的「角色卡」分区就能看到它。

---

## 用法

**在设置页里点**（推荐）

「设置 → 角色卡」。列出全部卡片，点哪张选哪张，当前生效的那张会高亮。
只影响对话模式；切换后从**下一轮**对话起生效。

**直接改 JSON**

`$DSH_HOME/persona-cards.json`（例如 `~/.dsh/persona-cards.json`）。
插件每轮都重新读这个文件，所以手改 `active` 或 `body` 下一轮就生效，不用重启。

加一张自己的卡：往 `cards` 数组里加一项，然后点一下或把 `active` 指过去。

```json
{
  "version": 1,
  "active": "my-card",
  "cards": [
    {
      "id": "my-card",
      "name": "我的卡",
      "note": "一句话备注，只显示在设置页",
      "body": "## Style\n- 说话短。\n- 不列点。"
    }
  ]
}
```

字段规则：

| 字段 | 说明 |
|---|---|
| `id` | **必填且唯一**，空或重复会被丢弃 |
| `body` | **必填**，去掉首尾空白后为空就丢弃整张卡 |
| `name` | 缺省用 `id` |
| `note` | 只用于设置页展示，可选 |
| `active` | 指向不存在的卡时，回退到 `deepseek`（若有），否则第一张 |

整个文件缺失、不是合法 JSON、或 `cards` 全部被丢弃时，回退到**内置兜底卡**
（DeepSeek 原版人格），保证对话模式的提示词永远拼得出东西。

---

## HTTP 接口

设置页用的两个端点，都注册在宿主 webServer 上：

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/persona-cards` | 返回 `{ ok, active, cards }` |
| `POST` | `/persona-cards/select` | body `{ "id": "..." }`，返回 `{ ok, active }`；未知 id 返回 404 |

安全边界：

- 两个端点都做**同源校验**，`Sec-Fetch-Site: cross-site` 或 host 不匹配的请求返回 403；
- 请求体上限 100 KB，超了直接断连；
- 写盘走 `<file>.<pid>.tmp` + `rename`，进程中途被杀不会留半份文件。

---

## 内置卡片

| id | 名字 | 作用 |
|---|---|---|
| `persona-a` | 示例卡 A | 短句式占位人格，演示格式用 |
| `deepseek` | DeepSeek | 原版人格，**读取失败时的兜底卡** |
| `persona-b` | 示例卡 B | 话密型占位人格，演示第二张卡 |

`deepseek` 这张的正文是 `FALLBACK_BODY` 常量，同时也是兜底路径的返回值，不建议删。

---

## 范围与限制

- **只影响对话模式。** 工作模式那份 persona 是静态文本，不引用 `character_card`，完全不受影响。
- **切卡立即生效，改代码要重启。** 卡片正文每轮现读；插件代码本身没有热重载。
- **设置页只覆盖 web 平台**（`dsh.client.platform: web`），其他宿主不会出现这个分区。
- **未在桌面版 DSH 上实测。** 它是从 Android 版 DSH（app 1.0.24 / dsh 0.2.1-rc.2）里抽出来的，
  用的都是 DSH 公共扩展点（`systemPrompt.variable`、`webServer.register`、`slots`），
  理论上跨平台，但桌面端没有实机验证过。
- `check.mjs` 只验证**模块层**（变量注册、落盘、回退），不覆盖 DSH 集成与设置页 UI。

---

## 目录结构

```
lib/index.js    服务端：变量注册、JSON 读写、两条 HTTP 路由、兜底逻辑
lib/client.js   设置页：在 settings.section 里加一个「角色卡」分区
check.mjs       冒烟测试：桩 ctx 走一遍 apply()，9 项断言
```

## 自检

```sh
node check.mjs
```

---

## 许可

MIT，见 [LICENSE](LICENSE)。
