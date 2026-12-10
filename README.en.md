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
    <img src="https://img.shields.io/badge/Powered%20by-Mofli%20%2B%20Tauri%20v2-d97a43?style=flat-square" alt="Powered by Mofli and Tauri v2" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-726b60?style=flat-square" alt="MIT License" />
    </a>
  </p>
</div>

**Mofli Deskpet** is a lightweight cross-platform desktop pet for **macOS** and **Windows**, built on the [Mofli](https://github.com/iHeyTang/Mofli) interactive pet engine and **Tauri v2**. Perched quietly in the corner of your screen, it reacts in real time to your keyboard and mouse with a miniature mechanical keyboard, wireless mouse, and expressive plush paws.

## Highlights

- **Reactive Miniature Desk Setup**
  - **2.5D Mechanical Keyboard**: 40 individually animated keys with subtle gasket bounce and scalable **3D floating keycaps** (0%–180%, with an optional privacy-dot mode).
  - **Wireless Mouse & Felt Pad**: Smooth global cursor tracking, click ripples, and scrolling wheel notches.
  - **Color-Matched Plush Paws**: Automatically adapts to your pet's coat color and material, revealing soft pink toe beans when raised and seamlessly switching between keyboard and mouse.
- **Standalone Mofli Workshop Window**
  - Opens cleanly in a separate centered two-column window (`860×620`, resizable) while your desktop pet stays undisturbed in place.
  - Full Mofli Grove catalog built in: **24 multi-color, multi-material presets** (6 cozy cats + 18 Mofli characters), **4 base skins, 11 body contours, 8 artistic materials** (fluffy, velvet, felt, clay, vinyl, ceramic, paper, matte), and **all 46 illustrated vector accessories**.
  - Save unlimited **custom presets** with one click, or import any pet JSON exported from [`@mofli/studio`](https://www.npmjs.com/package/@mofli/studio).
- **Privacy-First Automatic Eye-Covering Shield**
  - Native read-only OS listeners map physical key positions only — **no typed text or passwords are ever recorded or uploaded**.
  - Automatically detects sensitive/password inputs on macOS (`IsSecureEventInputEnabled` — password fields, terminal `sudo`, Keychain, 1Password, etc.) and Windows (`ES_PASSWORD`, `EM_GETPASSWORDCHAR`, Windows Security & password managers): immediately halts keystroke listening, clears floating caps, and **covers its eyes with both fluffy paws** until you finish.
- **Built for Everyday Desktop Companionship**
  - Native **launch at login** toggle, single-instance guard on Windows, frameless always-on-top transparency, click-through lock mode, idle dozing, head petting, and system tray controls.

## Workshop Preview

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/showcase-workshop.png" alt="Mofli Workshop — Multi-color multi-material presets and live preview rail" width="100%" />
      <br />
      <sub><strong>Appearance Workshop</strong>: 24 curated presets + saved custom outfits</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/showcase-accessories.png" alt="Mofli Workshop — All 46 illustrated vector accessory cards" width="100%" />
      <br />
      <sub><strong>46 Illustrated Accessories</strong>: Live vector previews organized by mount</sub>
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
