<div align="center">
  <a href="https://github.com/iHeyTang/mofli-deskpet/releases">
    <img src="docs/images/hero-banner.png" alt="Mofli Deskpet — Cross-platform interactive desktop pet built on Mofli" width="100%" />
  </a>

  <p>
    <a href="README.md">简体中文</a> ·
    <strong>English</strong> ·
    <a href="https://github.com/iHeyTang/mofli-deskpet/releases">Download</a> ·
    <a href="https://github.com/iHeyTang/Mofli">Mofli Engine</a> ·
    <a href="https://mofli.superun.yun">Website</a>
  </p>

  <p>
    <a href="https://github.com/iHeyTang/mofli-deskpet/releases">
      <img src="https://img.shields.io/badge/Download-GitHub%20Releases-37664c?style=flat-square&logo=github" alt="Download on GitHub Releases" />
    </a>
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-20231f?style=flat-square" alt="macOS and Windows" />
    <img src="https://img.shields.io/badge/Powered%20by-Mofli%200.4%20%2B%20Tauri%20v2-d97a43?style=flat-square" alt="Powered by Mofli 0.4 and Tauri v2" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-726b60?style=flat-square" alt="MIT License" />
    </a>
  </p>
</div>

**Mofli Deskpet** is a lightweight cross-platform desktop pet for **macOS** and **Windows**, built on the [Mofli 0.4](https://github.com/iHeyTang/Mofli) interactive pet engine and **Tauri v2**. Perched quietly in the corner of your screen, it reacts in real time to your keyboard and mouse with native **3D material-shaded paws** and **11 interactive stage props**.

## Highlights

- **Native 3D Material Paws + 11 Interactive Stage Props**
  - **Articulated 3D Paws**: Powered directly by Mofli 0.4 with spherical depth occlusion, secondary spring physics, and **real-time WebGL2 fur / velvet / felt / clay shading** matching the pet's body.
  - **11 Reactive Props**: Switch anytime between the **Mechanical Desk** (`Retro Cream`, `Studio`, `Midnight Slate` themes + 3D floating keycaps + independent keyboard/mouse toggles), **Mini Laptop** (paws reach behind the open lid!), **Drawing Tablet**, **Acoustic Guitar** (strums with acoustic wave rings), **Retro Gamepad**, **Mini Synth**, **Wooden Fish** (`+1` karma on every tap), **Retro Camera**, **Open Book**, **Warm Mug**, **Studio Mic**, or a clean paws-only mode.
- **Standalone Mofli Workshop Window**
  - Opens cleanly in a separate centered two-column window (`860×620`, resizable) while your desktop pet stays undisturbed in place.
  - Full Mofli 0.4 Grove catalog built in: **26 curated multi-color, multi-material presets** (8 cozy cats including **Tabby**, **Calico**, and **Panda** + 18 official Mofli characters), **4 base skins, 11 body contours, 8 artistic materials**, and **all 53 illustrated vector accessories** (including 5 shader-dyed coat markings).
  - Save unlimited **custom presets** with one click, or import any pet JSON exported from [`@mofli/studio`](https://www.npmjs.com/package/@mofli/studio).
- **Privacy-First Automatic Eye-Covering Shield**
  - Native read-only OS listeners map physical key positions only — **no typed text or passwords are ever recorded or uploaded**.
  - Automatically detects sensitive/password inputs on macOS (`IsSecureEventInputEnabled` — password fields, terminal `sudo`, Keychain, 1Password, etc.) and Windows (`ES_PASSWORD`, `EM_GETPASSWORDCHAR`, Windows Security & password managers): immediately halts keystroke listening, clears floating caps, and **raises both 3D paws to cover its eyes** until you finish.
- **Built for Everyday Desktop Companionship**
  - Native **launch at login** toggle, single-instance guard on Windows, frameless always-on-top transparency, click-through lock mode, continuous head petting, idle dozing, and system tray controls.

## Workshop Preview

<table>
  <tr>
    <td align="center" width="33.3%">
      <img src="docs/images/showcase-workshop.png" alt="Mofli Workshop — 26 curated presets and live preview studio" width="100%" />
      <br />
      <sub><strong>Appearance Workshop</strong><br />26 curated presets + custom saved outfits</sub>
    </td>
    <td align="center" width="33.3%">
      <img src="docs/images/showcase-props.png" alt="Mofli Workshop — 11 interactive stage props" width="100%" />
      <br />
      <sub><strong>11 Interactive Props</strong><br />Keyboard, laptop, guitar, wooden fish +1 &amp; more</sub>
    </td>
    <td align="center" width="33.3%">
      <img src="docs/images/showcase-accessories.png" alt="Mofli Workshop — All 53 illustrated vector accessories and coat markings" width="100%" />
      <br />
      <sub><strong>53 Illustrated Accessories</strong><br />Including 5 shader-dyed coat markings</sub>
    </td>
  </tr>
</table>

## Download & Install

Grab the installer for your platform from [GitHub Releases](https://github.com/iHeyTang/mofli-deskpet/releases):

| Platform | Recommended Installer |
| --- | --- |
| **macOS (Apple Silicon)** | `Mofli.Deskpet_*_aarch64.dmg` |
| **macOS (Intel)** | `Mofli.Deskpet_*_x64.dmg` |
| **Windows (x64)** | `Mofli.Deskpet_*_x64-setup.exe` (or `.msi`) |

<details>
<summary><strong>macOS first-launch & Input Monitoring notes</strong></summary>

1. **Unsigned prototype notice**: Early open-source releases are not Apple-notarized yet. After dragging `Mofli Deskpet.app` into Applications, if Gatekeeper warns about an unverified developer, run once in Terminal:
   ```bash
   xattr -cr "/Applications/Mofli Deskpet.app"
   ```
2. **Global keyboard reactivity**: Enable **Mofli Deskpet** under **System Settings → Privacy & Security → Input Monitoring** and relaunch. Without it, the pet still displays and tracks your cursor smoothly.

</details>

<details>
<summary><strong>Windows first-launch notes</strong></summary>

Early releases are not yet Authenticode-signed. If Microsoft Defender SmartScreen appears, choose **More info → Run anyway**.

</details>

## Run from Source

Requires Node.js >= 22 and Rust >= 1.90:

```bash
git clone https://github.com/iHeyTang/mofli-deskpet.git
cd mofli-deskpet
npm install

# Browser preview mode
npm run dev

# Native Tauri desktop app
npm run tauri:dev
```

## Credits & License

- Built on [Mofli](https://github.com/iHeyTang/Mofli) (`@mofli/core` and `@mofli/grove`). Visit [mofli.superun.yun](https://mofli.superun.yun) to learn more about the engine.
- Licensed under [MIT](LICENSE). Third-party notices and Bloub MIT attributions are preserved in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
