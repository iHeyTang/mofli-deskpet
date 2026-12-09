# Mofli Deskpet (毛绒桌宠猫)

基于 [`@mofli/core`](https://www.npmjs.com/package/@mofli/core) 与 [`@mofli/grove`](https://www.npmjs.com/package/@mofli/grove) 构建的 **Tauri v2** 跨平台桌面宠物（macOS / Windows）。

## 核心特性

- **袖珍毛绒猫形象**：内置 Mofli WebGL2 `fluffy` 毛绒材质 + 6 款毛色预设 + 自选毛色 + 5 种表面质感 + 12 款饰品，支持一键导入 `@mofli/studio` 导出的宠物 JSON。
- **实时联动键鼠配件**：
  - 迷你 2.5D 机械键盘：40 键独立深按高亮、垫片微弹反馈，以及尺寸可调（0%–180%）的立体漂浮键帽。
  - 无线鼠标 + 软毡鼠垫：全局光标滑移、左右键高亮与点击水波纹、滚轮刻度转动。
  - 毛绒肉垫猫爪：自动同步猫猫毛色与材质，抬爪露出粉色小肉垫，右手在打字与鼠标之间自然切换。
- **隐私优先的原生全局监听**：
  - **macOS**：原生 CoreGraphics 只读 `CGEventTap`（仅读物理键码，绝不记录输入文本；检测到 `IsSecureEventInputEnabled` 密码输入时自动静默）。
  - **Windows**：原生 `WH_KEYBOARD_LL` / `WH_MOUSE_LL`（仅读虚拟键码与坐标）。
- **所见即所得设置面板与自动更新**：点开设置时毛绒猫留在卡片正上方实时预览；内置 `tauri-plugin-updater` 支持签名自动检查与一键更新。

---

## 本地开发

需要 Node.js >= 22 与 Rust >= 1.90（Tauri 2.12+）。

```bash
npm install

# 1. 浏览器快速预览
npm run dev

# 2. 启动 Tauri 桌面宠窗口（如本机默认 Rust < 1.90，可前缀 RUSTUP_TOOLCHAIN=1.97.0）
npm run tauri:dev

# 3. 本地打包当前平台安装包
npm run tauri:build
```

---

## 独立仓库发布指南（GitHub Releases + 自动更新）

### 1. 创建独立仓库并推送
将本目录作为独立仓库推送到 GitHub（例如 `iHeyTang/mofli-deskpet`）：

```bash
git init
git add .
git commit -m "feat: initial Mofli Deskpet release"
git branch -M main
git remote add origin https://github.com/iHeyTang/mofli-deskpet.git
git push -u origin main
```

> 如仓库路径不是 `iHeyTang/mofli-deskpet`，请同步修改 `src-tauri/tauri.conf.json` 中的 `plugins.updater.endpoints`。

### 2. 开启客户端签名自动更新（一次性配置）
```bash
# 生成 minisign 公私钥对（私钥切勿提交到仓库！）
npx tauri signer generate -w ~/.tauri/mofli-deskpet.key
```

1. 将生成的**公钥内容**填入 `src-tauri/tauri.conf.json` 的 `plugins.updater.pubkey`。
2. 在 GitHub 仓库 **Settings → Secrets and variables → Actions** 中添加：
   - `TAURI_SIGNING_PRIVATE_KEY`：粘贴 `~/.tauri/mofli-deskpet.key` 文件内容
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`：你设置的私钥密码（如留空则不填）
3. （可选）配置 macOS Apple Developer 公证签名 Secrets：`APPLE_CERTIFICATE`、`APPLE_CERTIFICATE_PASSWORD`、`APPLE_SIGNING_IDENTITY`、`APPLE_ID`、`APPLE_PASSWORD`、`APPLE_TEAM_ID`。

### 3. 打 Tag 自动出双端安装包
同步更新 `package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 的版本号后：

```bash
git tag v0.1.0
git push origin v0.1.0
```

GitHub Actions（`.github/workflows/release.yml`）会自动构建 **macOS Apple Silicon `.dmg`、macOS Intel `.dmg`、Windows `.exe` / `.msi`**，并在配置好签名密钥时自动生成 `latest.json` 上传到 GitHub Release 草稿。确认后点击 Publish 即可对外发布！
