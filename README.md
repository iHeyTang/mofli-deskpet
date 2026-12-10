<div align="center">
  <a href="https://github.com/iHeyTang/mofli-deskpet/releases">
    <img src="docs/images/hero-banner.png" alt="Mofli Deskpet — 把你的 Mofli 桌宠请上工位" width="100%" />
  </a>

  <p>
    <strong>简体中文</strong> ·
    <a href="README.en.md">English</a> ·
    <a href="https://github.com/iHeyTang/mofli-deskpet/releases">下载安装包</a> ·
    <a href="https://github.com/iHeyTang/Mofli">Mofli 引擎</a> ·
    <a href="https://mofli.superun.yun">Mofli 官网</a>
  </p>

  <p>
    <a href="https://github.com/iHeyTang/mofli-deskpet/releases">
      <img src="https://img.shields.io/badge/Download-GitHub%20Releases-37664c?style=flat-square&logo=github" alt="Download on GitHub Releases" />
    </a>
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-20231f?style=flat-square" alt="macOS and Windows" />
    <img src="https://img.shields.io/badge/Powered%20by-Mofli%20%2B%20Tauri%20v2-d97a43?style=flat-square" alt="Powered by Mofli and Tauri v2" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-726b60?style=flat-square" alt="MIT License" />
    </a>
  </p>
</div>

**Mofli Deskpet** 是基于 [Mofli](https://github.com/iHeyTang/Mofli) 互动宠物引擎与 **Tauri v2** 打造的跨平台桌面宠物（macOS / Windows）。它安静地蹲在你的屏幕角落，用迷你机械键盘、无线鼠标与毛绒小爪实时回应你的每一次敲击与移动。

## 核心亮点

- **会跟着你干活的迷你键鼠工位**
  - **2.5D 机械键盘**：40 键独立深按回弹与垫片缓冲，支持 **0%–180%** 尺寸自由调节的 3D 漂浮键帽（也可关闭字母仅留圆点）。
  - **无线鼠标与软毡鼠垫**：同步全局光标移动、左右键点击波纹与滚轮刻度。
  - **毛绒肉垫猫爪**：自动同步当前角色的毛色与材质，抬爪露出粉色肉垫，右爪在键盘与鼠标间自然接力。
- **独立的「Mofli 桌宠工坊」**
  - 点开设置后在屏幕正中弹出独立双栏工坊窗口，桌宠原地陪伴不跳动，换装与配置毫秒级同步。
  - 完整接入 Mofli 全套形象：**24 款多色多材质内置预设**（6 款毛绒猫 + 18 款 Mofli 角色）、**4 种基础形态、11 种身体轮廓、8 种艺术材质**（毛茸茸 / 丝绒 / 羊毛毡 / 软陶 / 磨砂 / 素陶 / 版画 / 哑光）与 **全部 46 款矢量图示饰品**。
  - 支持**保存多套个人自定义预设**一键切换，也支持直接导入 [`@mofli/studio`](https://www.npmjs.com/package/@mofli/studio) 导出的宠物 JSON。
- **密码与敏感输入自动捂眼防窥**
  - 本地原生监听仅读取物理键位码与坐标，**绝不记录、存储或上传任何输入内容**。
  - 在 macOS（`IsSecureEventInputEnabled` 密码框、终端 `sudo`、钥匙串、1Password 等）与 Windows（密码输入框、系统安全窗口与常见密码管理器）触发敏感输入时，底层**立刻停止监听键盘事件**、清空漂浮键帽，小宠会害羞地用两只毛绒爪爪**牢牢捂住眼睛**，直到你离开密码框才悄悄放下。
- **为长期桌面陪伴打磨的细节**
  - 支持 **macOS / Windows 原生开机自启动**、单实例防重复多开、透明无边框置顶、点击穿透锁定、眼神追随、闲置自动打盹与系统托盘快捷控制。

## 独立桌宠工坊预览

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/showcase-workshop.png" alt="Mofli 桌宠工坊 — 多色多材质预设与实时预览画室" width="100%" />
      <br />
      <sub><strong>外观工坊 · 预设库</strong>：24 款多色多材质内置角色 + 个人预设保存</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/showcase-accessories.png" alt="Mofli 桌宠工坊 — 全部 46 款矢量饰品卡片自由搭配" width="100%" />
      <br />
      <sub><strong>全部饰品 · 46 款矢量图示</strong>：按槽位分类浏览，一键佩戴与清空</sub>
    </td>
  </tr>
</table>

## 下载安装

前往 [GitHub Releases](https://github.com/iHeyTang/mofli-deskpet/releases) 下载对应系统的安装包：

| 平台 | 推荐安装包 |
| --- | --- |
| **macOS (Apple Silicon / M 系列)** | `Mofli.Deskpet_*_aarch64.dmg` |
| **macOS (Intel)** | `Mofli.Deskpet_*_x64.dmg` |
| **Windows (x64)** | `Mofli.Deskpet_*_x64-setup.exe`（或 `.msi`） |

<details>
<summary><strong>macOS 首次启动与输入监控权限说明</strong></summary>

1. **未公证提示处理**：当前早期开源版本尚未接入 Apple 开发者公证，将 `Mofli Deskpet.app` 拖入「应用程序」后，如通过 Safari / Chrome 下载遇到“已损坏”或“无法验证开发者”提示，在终端执行一次：
   ```bash
   xattr -cr "/Applications/Mofli Deskpet.app"
   ```
2. **开启全局敲键联动**：如需在切换到其他软件时桌宠也跟着敲键盘，请在 **系统设置 → 隐私与安全性 → 输入监控** 勾选 **Mofli Deskpet** 并重启应用。未授权时仍可正常显示、拖动并跟随鼠标移动。

</details>

<details>
<summary><strong>Windows 首次启动说明</strong></summary>

当前早期版本尚未接入商业代码签名证书，如安装或首次运行时弹出 Microsoft Defender SmartScreen 提示，点击「更多信息」→「仍要运行」即可。

</details>

## 从源码运行

需要 Node.js >= 22 与 Rust >= 1.90：

```bash
git clone https://github.com/iHeyTang/mofli-deskpet.git
cd mofli-deskpet
npm install

# 浏览器预览模式（含独立工坊弹窗）
npm run dev

# 启动原生 Tauri 桌面宠应用
npm run tauri:dev
```

## 致谢与协议

- 驱动引擎与全套互动形象基于 [Mofli](https://github.com/iHeyTang/Mofli)（[`@mofli/core`](https://www.npmjs.com/package/@mofli/core) 与 [`@mofli/grove`](https://www.npmjs.com/package/@mofli/grove)），欢迎访问 [Mofli 官网](https://mofli.superun.yun) 了解更多。
- 本项目基于 [MIT License](LICENSE) 开源，第三方依赖及 Bloub 原始 MIT 署名声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
