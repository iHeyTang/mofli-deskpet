<div align="center">
  <a href="https://github.com/iHeyTang/mofli-deskpet/releases">
    <img src="docs/images/hero-banner.png" alt="Mofli — 把你的桌宠请上工位" width="100%" />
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
    <img src="https://img.shields.io/badge/Powered%20by-Mofli%200.6%20%2B%20Tauri%20v2-d97a43?style=flat-square" alt="Powered by Mofli 0.6 and Tauri v2" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-726b60?style=flat-square" alt="MIT License" />
    </a>
  </p>
</div>

**Mofli** 是基于 [Mofli 0.6](https://github.com/iHeyTang/Mofli) 互动宠物引擎与 **Tauri v2** 打造的跨平台桌面宠物（macOS / Windows，安装包不到 7MB）。它安静地蹲在你的屏幕角落，伸出与毛发同材质的原生 3D 小爪，搭配 **13 款可交互桌面道具**、**63 款饰品与自定义眼眸**、**多色渐变材质**与**桌面插件系统**，实时回应你的每一次敲击与工作节奏。

## 核心亮点

- **Mofli 0.6 引擎：自定义眼眸、多色渐变材质、柔性骨骼链与 13 款交互道具**
  - **6 款自定义声明式眼眸**：内置果冻星眸、琥珀猫眼、毛绒纽扣眼、闪耀星星眼、赛博 LED 目镜、颜文字线眼，支持自动眨眼、瞳孔跟随与主题色微调，可与眼镜叠加佩戴。
  - **多色渐变 & 质感精调**：内置 8 款多色线性/径向渐变与自定义双色，覆盖毛茸茸 / 丝绒 / 羊毛毡 / 软陶等全材质及 3D 小爪，支持实时微调毛绒蓬松度、柔光光泽、立体阴影与轮廓描边。
  - **13 款桌搭交互道具 & 63 款穿戴饰品**：涵盖 **键鼠桌搭**、**迷你笔电**、**数位板**、**木吉他**、**复古手柄**、**合成器**、**电子木鱼（+1）**、**复古相机**、**珍珠奶茶**、**魔法棒**、**翻开的书**、**热饮杯**、**播客麦**，以及 **摇摆狐狸尾 / 飘逸双丝带 / 信号能量天线** 等动态骨骼链饰品。
- **独立的「Mofli 桌宠工坊」与多宠软体互动**
  - 内置 **32 款多色多材质预设**（8 款毛绒猫 + 24 款 Mofli 官方角色）、**6 款创意轮廓**（云朵/饭团/吐司/小幽灵/猫耳团/毛绒星）、**11 种经典轮廓**与**8 种艺术材质**；支持最多 **5 只桌面伙伴**同屏贴贴挤压与主动跳跃打招呼。
  - 与 [Mofli 官网 AI 捏宠工坊](https://mofli.superun.yun/studio) 及云端仓库无缝联动，支持一键导入原创角色、饰品与道具。
- **轻量插件中心 & 本地 HTTP / MCP 网关**
  - 客户端默认纯净无冗余，可从 [Mofli 创作者社区](https://mofli.superun.yun/community) 一键安装下班倒计时、番茄专注、喝水护眼、轻便签、发薪日计薪、AI Agent（Claude Code / Gemini CLI / Codex / Cursor）状态联动等桌面小插件。
- **密码与敏感输入自动捂眼防窥**
  - 本地原生监听仅映射物理键位码与坐标，**绝不记录、存储或上传任何输入文本**。
  - 在 macOS（`IsSecureEventInputEnabled` 密码框、终端 `sudo`、钥匙串、1Password 等）与 Windows（密码输入框、系统安全窗口与常见密码管理器）触发敏感输入时，底层**立刻停止监听键盘事件**、清空漂浮键帽，小宠会平滑抬起两只 3D 小爪**牢牢捂住眼睛**，直到你离开密码框才悄悄放下。
- **为长期桌面陪伴打磨的细节**
  - 支持 **macOS / Windows 原生开机自启动**、单实例防多开、应用内自动检测更新、透明无边框置顶、点击穿透锁定、眼神追随、连续抚摸反馈与闲置自动打盹。

## 独立桌宠工坊预览

<table>
  <tr>
    <td align="center" width="33.3%">
      <img src="docs/images/showcase-workshop.png" alt="Mofli 桌宠工坊 — 26 款多色多材质预设与实时预览画室" width="100%" />
      <br />
      <sub><strong>外观工坊 · 预设库</strong><br />26 款多色多材质角色 + 个人预设保存</sub>
    </td>
    <td align="center" width="33.3%">
      <img src="docs/images/showcase-props.png" alt="Mofli 桌宠工坊 — 11 款可交互桌面道具自由切换" width="100%" />
      <br />
      <sub><strong>桌搭道具 · 11 款交互道具</strong><br />键鼠 / 笔电 / 吉他 / 电子木鱼 +1 等</sub>
    </td>
    <td align="center" width="33.3%">
      <img src="docs/images/showcase-accessories.png" alt="Mofli 桌宠工坊 — 全部 53 款矢量饰品与毛色花纹" width="100%" />
      <br />
      <sub><strong>全部饰品 · 53 款矢量图示</strong><br />含三花/虎斑/熊猫等 5 款毛色花纹</sub>
    </td>
  </tr>
</table>

## 下载安装

前往 [GitHub Releases](https://github.com/iHeyTang/mofli-deskpet/releases) 下载对应系统的安装包：

| 平台 | 推荐安装包 |
| --- | --- |
| **macOS (Apple Silicon / M 系列)** | `Mofli_*_aarch64.dmg` |
| **macOS (Intel)** | `Mofli_*_x64.dmg` |
| **Windows (x64)** | `Mofli_*_x64-setup.exe`（或 `.msi`） |

<details>
<summary><strong>macOS 首次启动与输入监控权限说明</strong></summary>

1. **未公证提示处理**：当前早期开源版本尚未接入 Apple 开发者公证，将 `Mofli.app` 拖入「应用程序」后，如通过 Safari / Chrome 下载遇到“已损坏”或“无法验证开发者”提示，在终端执行一次：
   ```bash
   xattr -cr "/Applications/Mofli.app"
   ```
2. **开启全局敲键联动**：如需在切换到其他软件时桌宠也跟着敲键盘，请在 **系统设置 → 隐私与安全性 → 输入监控** 勾选 **Mofli** 并重启应用。未授权时仍可正常显示、拖动并跟随鼠标移动。

</details>

<details>
<summary><strong>Windows 首次启动说明</strong></summary>

当前早期版本尚未接入商业代码签名证书，如安装或首次运行时弹出 Microsoft Defender SmartScreen 提示，点击「更多信息」→「仍要运行」即可。

</details>

## 从源码运行

需要 Node.js >= 22 与 Rust >= 1.92：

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

- 驱动引擎、3D 小爪、11 款交互道具与全套互动形象基于 [Mofli](https://github.com/iHeyTang/Mofli)（[`@mofli/core`](https://www.npmjs.com/package/@mofli/core) 与 [`@mofli/grove`](https://www.npmjs.com/package/@mofli/grove)），欢迎访问 [Mofli 官网](https://mofli.superun.yun) 了解更多。
- 本项目基于 [MIT License](LICENSE) 开源，第三方依赖及 Bloub 原始 MIT 署名声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
