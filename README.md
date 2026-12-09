<div align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="Mofli Deskpet" width="96" height="96" />
  <h1>Mofli Deskpet</h1>
  <p>
    <strong>一只蹲在屏幕角落、跟着你敲键盘点鼠标的毛绒桌宠猫</strong><br />
    基于 <a href="https://github.com/iHeyTang/Mofli">Mofli</a> 与 Tauri v2 构建的 macOS / Windows 轻量级跨平台桌面宠物
  </p>

  <p>
    <a href="https://github.com/iHeyTang/mofli-deskpet/releases">
      <img src="https://img.shields.io/badge/Download-GitHub%20Releases-37664c?style=flat-square&logo=github" alt="Download on GitHub Releases" />
    </a>
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-221f1b?style=flat-square" alt="macOS and Windows" />
    <img src="https://img.shields.io/badge/Built%20with-Tauri%20v2%20%2B%20Mofli-d87943?style=flat-square" alt="Built with Tauri v2 and Mofli" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-726b60?style=flat-square" alt="MIT License" />
    </a>
  </p>
</div>

<div align="center">
  <table>
    <tr>
      <td align="center" width="56%">
        <img src="docs/images/showcase-typing.png" alt="毛绒桌宠猫实时联动键盘、鼠标与 3D 漂浮键帽" width="100%" />
        <br />
        <sub>实时敲键回弹 · 粉色猫爪肉垫 · 3D 漂浮键帽</sub>
      </td>
      <td align="center" width="44%">
        <img src="docs/images/showcase-settings.png" alt="所见即所得设置面板与实时外观预览" width="100%" />
        <br />
        <sub>毛色 / 质感 / 饰品实时换装 · 键鼠微调</sub>
      </td>
    </tr>
  </table>
</div>

## 为什么会喜欢它

- **毛绒蓬松，随心换装**
  内置 Mofli WebGL2 毛绒着色器，提供 **橘团猫、粉团猫、煤球猫、燕麦猫、薄荷猫、蓝莓猫** 6 款预设，支持自由取色、5 种表面质感（毛绒 / 丝绒 / 羊毛毡 / 黏土 / 极简）与 12 款饰品自由搭配，也支持一键导入 [`@mofli/studio`](https://www.npmjs.com/package/@mofli/studio) 导出的宠物 JSON。
- **会跟着你敲字点鼠标的桌面工位**
  - **2.5D 迷你机械键盘**：40 键独立下压高亮与垫片微弹；敲击时弹出清晰的立体漂浮键帽，大小可在 **0%–180%** 之间自由调节，也可开关字符显示。
  - **无线鼠标与软毡垫**：实时同步全局光标移动、左右键点击波纹与滚轮刻度。
  - **毛绒猫爪自动接力**：爪子自动同步猫猫毛色与材质，抬爪时露出粉色小肉垫；右爪会在敲键盘和扶鼠标之间自然切换。
- **安静陪伴，不打扰工作**
  眼神会轻轻追随你的指针，连续打字会开心回应，闲置一会儿就自动打盹；支持透明无边框置顶、自由拖动定位、**点击穿透模式**与系统托盘快捷控制。
- **隐私优先，本地原生监听**
  仅监听物理键位码与鼠标坐标用于驱动动画，**绝不记录、存储或上传任何输入内容**。在 macOS 密码输入框等安全输入场景下会自动静默。

## 下载安装

前往 [GitHub Releases](https://github.com/iHeyTang/mofli-deskpet/releases) 下载对应系统的安装包：

| 系统 | 推荐安装包 |
| --- | --- |
| **macOS (Apple Silicon / M 系列)** | `Mofli.Deskpet_*_aarch64.dmg` |
| **macOS (Intel)** | `Mofli.Deskpet_*_x64.dmg` |
| **Windows (x64)** | `Mofli.Deskpet_*_x64-setup.exe`（或 `.msi`） |

<details>
<summary><strong>macOS 首次启动与全局键鼠权限说明</strong></summary>

1. **未公证提示处理**：当前早期版本尚未接入 Apple 开发者公证，将 `Mofli Deskpet.app` 拖入「应用程序」后，如系统提示“已损坏”或“无法验证开发者”，在终端执行一次：
   ```bash
   xattr -cr "/Applications/Mofli Deskpet.app"
   ```
2. **开启全局键鼠联动**：如希望切换到其他软件时猫猫也能跟着敲键盘，请在 **系统设置 → 隐私与安全性 → 输入监控** 中勾选 **Mofli Deskpet** 并重启应用。未授权时仍可正常显示并跟随鼠标移动。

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

# 浏览器快速预览
npm run dev

# 启动 Tauri 桌面宠窗口
npm run tauri:dev
```

## 致谢与协议

- 宠物驱动引擎与毛绒猫形象基于 [`@mofli/core`](https://www.npmjs.com/package/@mofli/core) 与 [`@mofli/grove`](https://www.npmjs.com/package/@mofli/grove)。
- 本项目以 [MIT License](LICENSE) 开源，第三方依赖及 Bloub 原始 MIT 署名声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
