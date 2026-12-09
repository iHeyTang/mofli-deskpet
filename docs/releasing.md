# Release & Signing Guide (Maintainers)

本文档面向项目维护者，记录签名自动更新与 GitHub Releases 自动化发版流程。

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
