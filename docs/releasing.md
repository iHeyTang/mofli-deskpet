# Release & Signing Guide (Maintainers)

本文档面向项目维护者，记录外部服务域名集中配置、签名自动更新与 GitHub Releases 自动化发版流程。

## 0. 外部服务 Host 统一配置

客户端所有对外域名（官网地址、Superun 云服务接口、安装包镜像 CDN 白名单、兜底源）统一维护在根目录的 **`config/hosts.json`**，前端（`src/config/hosts.ts`）与 Rust 原生层（`src-tauri/src/hosts.rs`）共同读取该文件：

- 修改域名、切换独立部署环境（调整 `cloud.functionEnvPrefix`，生产默认 `prod-`，预览为 `""`）或更换 CDN 域名时，只需修改 `config/hosts.json`。
- 本地开发调试可通过环境变量临时覆盖：`VITE_MOFLI_WEBSITE_ORIGIN`、`VITE_MOFLI_CLOUD_ORIGIN`、`VITE_MOFLI_CLOUD_ENV_PREFIX`（Rust 编译期同样支持同名或去掉 `VITE_` 前缀的环境变量）。

## 1. 开启客户端签名自动更新（一次性配置）

```bash
# 生成 minisign 公私钥对（私钥切勿提交到仓库！）
npx tauri signer generate -w ~/.tauri/mofli-deskpet.key
```

1. 将生成的**公钥内容**填入 `src-tauri/tauri.conf.json` 的 `plugins.updater.pubkey`。
2. 在 GitHub 仓库 **Settings → Secrets and variables → Actions** 中添加：
   - `TAURI_SIGNING_PRIVATE_KEY`：粘贴 `~/.tauri/mofli-deskpet.key` 文件内容
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`：私钥密码（如无则留空）

## 2. 平台代码签名（可选）

- **macOS 公证签名**：在 GitHub Actions Secrets 中配置 `APPLE_CERTIFICATE`、`APPLE_CERTIFICATE_PASSWORD`、`APPLE_SIGNING_IDENTITY`、`APPLE_ID`、`APPLE_PASSWORD`、`APPLE_TEAM_ID`。
- **Windows 代码签名**：可通过 [SignPath Foundation](https://signpath.org/) 申请免费开源签名，或配置商业 Authenticode 证书。

## 3. 打 Tag 自动构建三端安装包

同步更新以下三处的版本号：
- `package.json`
- `src-tauri/tauri.conf.json`
- `src-tauri/Cargo.toml`

推送版本标签即可触发 `.github/workflows/release.yml`：

```bash
git tag v0.1.0
git push origin v0.1.0
```

GitHub Actions 会自动构建：
- macOS Apple Silicon (`.dmg` / `.app.tar.gz`)
- macOS Intel (`.dmg` / `.app.tar.gz`)
- Windows x64 (`-setup.exe` / `.msi`)

构建产物会先保存为 **Draft Release**，检查无误后在 GitHub Releases 页面点击 **Publish release** 即可正式公开。
