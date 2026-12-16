# Mofli Deskpet 插件开发与独立发布指南

Mofli Deskpet 采用「本体提供通用宿主与能力原语、所有插件独立维护与独立发布」的插件体系。仓库顶层 `plugins/<plugin-id>/` 下的所有官方插件与社区第三方插件使用**完全相同的 `PluginContext` SDK**、**完全相同的目录格式**与**完全相同的 `.mofli-plugin.json` 发布包格式**。

---

## 1. 独立插件目录结构

每个插件独占一个零宿主耦合的独立目录（可单独放在自己的 Git 仓库中独立迭代发版）：

```text
plugins/
  <plugin-id>/
    manifest.json   # 插件元数据、分类标签、权限声明、可视化配置 Schema
    index.mjs       # 纯 ESM 入口模块（不 import 宿主内部源码，仅使用注入的 ctx SDK）
```

> 约定：目录名与 `manifest.id` 保持一致（例如 `mofli.health-buddy`）。

---

## 2. 独立打包与发布（`.mofli-plugin.json`）

仓库内置了独立打包与校验脚本：

```bash
# 打包并校验 plugins/ 下所有插件，同时生成插件索引 registry.json
npm run plugins:pack

# 仅单独打包某一个或几个插件（用于单插件独立热更发版）
npm run plugins:pack -- mofli.health-buddy mofli.pomodoro-focus
```

执行后会在 `dist-plugins/` 下产出：

- `<plugin-id>-<version>.mofli-plugin.json`：单个插件的独立发布包（`format: "mofli-plugin-v1"`）
- `registry.json`：插件清单索引（包含版本号、分类、权限与 SHA-256 校验值，可直接托管到静态 CDN / GitHub Releases 作为插件市场源）

### 用户安装与覆盖升级

用户无需升级桌宠主程序，只需打开 **「桌宠工坊 -> 插件中心」**：

1. 点击右上角 **导入插件包**，选择任意 `.mofli-plugin.json` 文件即可安装或升级。
2. 如果导入的插件 ID 与内置官方插件相同，宿主会自动进入 **「本地更新覆盖」** 模式运行新版；随时可点详情页右上角的 **还原内置** 一键回退到主程序内置版本。
3. 开发者也可以直接点击 **插件目录** 将开发中的文件夹放到以下路径，再点 **扫描 / 热重载** 实时调试：
   - **macOS**：`~/Library/Application Support/com.iheytang.mofli.deskpet/plugins/`
   - **Windows**：`%APPDATA%\com.iheytang.mofli.deskpet\plugins\`

---

## 3. 插件分类标签（`manifest.category`）

插件中心顶部提供分类筛选标签，`manifest.category` 支持以下取值：

| `category` | 展示分类 | 典型场景 |
| --- | --- | --- |
| `work` | 职场效率 | 轻便签提醒、番茄专注、会议倒计时 |
| `health` | 健康养生 | 喝水打卡、20-20-20 护眼拉伸、久坐提醒 |
| `fun` | 摸鱼解压 | 下班倒计时、今天吃什么盲盒、发薪日计薪 |
| `dev` | 开发者 | AI Agent 实时状态监视器、CI/部署通知 |
| `other` | 其他 | 自定义工具 |

---

## 4. 最小可运行插件示例

### `manifest.json`

```json
{
  "id": "demo.tea-break",
  "name": "下午茶小提醒",
  "version": "1.0.0",
  "category": "fun",
  "tags": ["下午茶", "提醒"],
  "description": "到点提醒自己泡杯茶或点杯咖啡，顺便给小猫一个开心跳跃。",
  "author": "Community",
  "icon": "sparkles",
  "entry": "index.mjs",
  "minAppVersion": "0.2.0",
  "permissions": [
    "pet:perform",
    "overlay:render",
    "storage:local",
    "timer:schedule"
  ],
  "settingsSchema": [
    {
      "key": "intervalMinutes",
      "type": "slider",
      "label": "提醒间隔",
      "min": 15,
      "max": 120,
      "step": 5,
      "unit": "分钟",
      "default": 45
    }
  ]
}
```

`minAppVersion` 可省略。填写时使用完整的语义版本号（如 `0.2.0`）。
桌面端按运行中的客户端版本校验。版本不足时拒绝安装或升级，已有版本继续运行。

### `index.mjs`

```js
export default {
  activate(ctx) {
    let notes = ctx.storage.get("notes", []);

    const render = () => {
      ctx.ui.setSummary(notes.length ? `${notes.length} 条愿望` : "待添加", "neutral");
      ctx.ui.setInspectorSections([
        {
          kind: "form",
          title: "记录想喝的饮品",
          submitLabel: "添加",
          actionId: "add-note",
          fields: [
            { name: "text", type: "text", placeholder: "例如：生椰拿铁", width: "flex" },
          ],
        },
        {
          kind: "actions",
          title: "快捷体验",
          buttons: [{ id: "remind-now", label: "立即弹出提醒", tone: "primary" }],
        },
        {
          kind: "list",
          title: "饮品清单",
          items: notes.map((item, i) => ({ id: `n-${i}`, title: item })),
        },
      ]);
    };

    ctx.ui.onAction((actionId, payload) => {
      if (actionId === "add-note" && payload?.text?.trim()) {
        notes = [payload.text.trim(), ...notes];
        ctx.storage.set("notes", notes);
        render();
      } else if (actionId === "remind-now") {
        ctx.pet.react("happy", { duration: 2.0, priority: 60 });
        ctx.pet.emitCue({ kind: "heart", intensity: 0.9, ttl: 1.5 });
        ctx.overlay.setCard("tea", {
          kind: "pill",
          priority: 65,
          tone: "active",
          title: "下午茶时间到 ☕",
          subtitle: notes[0] ? `今天来一杯 ${notes[0]} 吧～` : "休息五分钟充充电",
          actionLabel: "好嘞",
          actionId: "done",
        });
      }
    });

    ctx.events.onOverlayInteraction((ev) => {
      if (ev.actionId === "done") {
        ctx.overlay.setCard("tea", null);
        ctx.pet.emitCue({ kind: "check", intensity: 0.9, ttl: 1.4 });
      }
    });

    render();
  },
};
```

> 最佳实践：将所有运行时可变状态保存在 `activate(ctx)` 闭包内（不要使用模块顶层全局变量），以便停用、重新启用与热重载时做到零状态残留。

---

## 5. 权限列表（`manifest.permissions`）

插件必须显式声明所需权限，未声明的能力调用将被宿主拦截：

- `pet:perform`：驱动桌宠表情 (`react`)、向量提示 (`emitCue`)、弹跳物理 (`impulse`)、主动跳跃与移动态 (`hop` / `setLocomotion`)、自定义运行时信号 (`setSignal` / `clearSignal`，如 `energy` 驱动 `signal-antenna` 变色脉冲)、道具状态 (`setPropState`)、组合编排 (`playSequence`)、虚拟敲击 (`pulseTyping`)、临时配饰 (`pushAccessory`) 与轻提示 (`showToast`)。
- `pet:observe`：订阅桌宠只读状态快照（模式、KPM 区间、隐私态、当前道具；绝不包含按键明文）。
- `overlay:render`：在桌宠头顶浮层舞台展示声明式结构化卡片（`stack` / `countdown` / `pill`）。
- `storage:local`：使用 `ctx.storage.get / set` 读写本插件隔离命名空间的数据。
- `timer:schedule`：使用 `ctx.timer.setInterval / setTimeout`（停用或重载时由宿主自动销毁）。
- `gateway:route`：向本地 `127.0.0.1` 事件网关注册 HTTP 路由与 MCP 工具。
- `system:clipboard`：调用 `ctx.system.copyText(...)`。
- `system:config-assist`：调用受白名单限制的本地工具配置助手。

---

## 6. 桌宠快捷操作（`ctx.ui.setQuickActions`）与详情区块

- **桌宠快捷入口**：插件可调用 `ctx.ui.setQuickActions([...])` 注册高频主动操作；用户**双击桌宠**即可从宠物头顶放射状弹出 Apple Watch 风格的浮空小胶囊直接点选（并支持声明 `prompt` 字段展开流线型悬浮快捷输入胶囊），无需打开设置面板。

### 详情面板声明式区块（`ctx.ui.setInspectorSections`）

插件通过纯 JSON 区块声明工坊详情 UI，宿主负责风格一致与 XSS 安全渲染：

- `status`：键值对状态看板（支持一键复制按钮）
- `actions`：按钮组（`default` / `primary` / `warn` / `danger`）
- `form`：行内轻量表单（支持 `text` / `time` 输入与回车提交，适合便签/清单录入）
- `list`：带角标与行内操作按钮的列表
- `code`：等宽代码片段 + 一键复制 + 附加动作按钮
- `notice`：信息 / 警告 / 成功 / 错误提示条

---

## 7. 本地事件网关与 MCP 协议

当任意已启用插件注册了 HTTP 路由或 MCP 工具时，桌面端自动在回环地址 `http://127.0.0.1:27520`（端口占用时自动顺延至 `27521..27535`）启动轻量异步网关：

- **健康检查**：`GET /health`
- **插件 Webhook 路由**：`POST /api/plugins/<pluginId>/<route>`
- **统一 MCP Streamable HTTP 端点**：`POST /mcp`（JSON-RPC 2.0 `initialize`、`ping`、`tools/list`、`tools/call`）

---

## 8. 安全边界说明

1. **隐私护盾最高优先**：当系统进入密码输入（SecureInput）或防窥捂眼态时，一切插件动效、提示与模拟敲击均自动静默。
2. **声明式浮层与配置**：所有插件浮层与工坊详情区块均通过结构化 JSON 描述，由宿主使用 `textContent` 安全渲染，杜绝任意 HTML/XSS 注入。
3. **仅限本机回环**：本地事件网关硬编码绑定 `127.0.0.1`，单次请求体严格限制在 64KB 以内，且不对外网暴露。
