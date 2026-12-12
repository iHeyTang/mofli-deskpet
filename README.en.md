<div align="center">
  <a href="https://github.com/iHeyTang/mofli-deskpet/releases">
    <img src="docs/images/hero-banner.png" alt="Mofli — Cross-platform interactive desktop pet" width="100%" />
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
    <img src="https://img.shields.io/badge/Powered%20by-Mofli%200.6%20%2B%20Tauri%20v2-d97a43?style=flat-square" alt="Powered by Mofli 0.6 and Tauri v2" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-726b60?style=flat-square" alt="MIT License" />
    </a>
  </p>
</div>

**Mofli** is a lightweight (<7 MB) cross-platform desktop pet for **macOS** and **Windows**, built on the [Mofli 0.6](https://github.com/iHeyTang/Mofli) interactive pet engine and **Tauri v2**. Perched quietly in the corner of your screen, it reacts in real time to your keyboard, mouse, and desktop plugins with native **3D material-shaded paws**, **custom declarative eyes**, **multi-stop body gradients**, and **13 interactive stage props**.

## Highlights

- **Powered by Mofli 0.6: Custom Eyes, Multi-Stop Gradients, Bone Chains & 13 Props**
  - **6 Declarative Custom Eyes**: Sparkle Eyes, Cat Slit Eyes, Plush Button Eyes, Starlight Eyes, Cyber LED Visor, and Kaomoji Line Eyes — with automatic curtain/squash blinking, gaze tracking, accent tinting, and full glasses stacking.
  - **Body Gradients & Parametric Surface Sliders**: 8 curated linear/radial gradients + custom dual-stop picker across fluffy, velvet, felt, clay, vinyl, ceramic, paper, and matte shaders (synced onto 3D paws), plus live `fluff`, `sheen`, `shading`, and `outlineWidth` tuning.
  - **13 Reactive Props & 63 Wearables**: Switch anytime between Mechanical Desk, Mini Laptop, Drawing Tablet, Acoustic Guitar, Retro Gamepad, Mini Synth, Wooden Fish (`+1`), Retro Camera, Bubble Tea, Magic Wand, Open Book, Warm Mug, Studio Mic, or paws-only mode — plus flexible bone-chain accessories (`kitsune-tail`, `flowing-ribbon`, `signal-antenna`).
- **Standalone Mofli Workshop & Multi-Pet Crowd**
  - Includes **32 curated presets** (8 fluffy cats + 24 official Mofli characters), **6 declarative silhouettes**, **11 classic contours**, and up to **5 simultaneous desktop buddies** with soft-body squish physics and active hop greetings.
  - One-click sync with the [Mofli AI Pet Studio](https://mofli.superun.yun/studio) and personal Cloud Vault.
- **Desktop Plugin Center & Local HTTP / MCP Gateway**
  - Ships clean and plugin-free out of the box; one-click install official or community plugins (Off-work Countdown, Pomodoro Focus, Hydration & Eye-Care, Quick Reminders, Payday Tracker, AI Agent Status Monitor for Claude Code / Gemini CLI / Codex / Cursor) with Mofli 0.6 `hop` & custom runtime signal APIs.
- **Privacy-First Automatic Eye-Covering Shield**
  - Native read-only OS listeners map physical key positions only — **no typed text or passwords are ever recorded or uploaded**.
  - Automatically detects sensitive/password inputs on macOS (`IsSecureEventInputEnabled`) and Windows (`ES_PASSWORD`, `EM_GETPASSWORDCHAR`, Windows Security & password managers), immediately halting keystroke listening and raising both 3D paws to cover its eyes.
- **Built for Everyday Desktop Companionship**
  - Native launch-at-login, in-app update checks, single-instance guard, frameless always-on-top transparency, click-through lock mode, continuous head petting, idle dozing, and system tray controls.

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
| **macOS (Apple Silicon)** | `Mofli_*_aarch64.dmg` |
| **macOS (Intel)** | `Mofli_*_x64.dmg` |
| **Windows (x64)** | `Mofli_*_x64-setup.exe` (or `.msi`) |

<details>
<summary><strong>macOS first-launch & Input Monitoring notes</strong></summary>

1. **Unsigned prototype notice**: Early open-source releases are not Apple-notarized yet. After dragging `Mofli.app` into Applications, if Gatekeeper warns about an unverified developer, run once in Terminal:
   ```bash
   xattr -cr "/Applications/Mofli.app"
   ```
2. **Global keyboard reactivity**: Enable **Mofli** under **System Settings → Privacy & Security → Input Monitoring** and relaunch. Without it, the pet still displays and tracks your cursor smoothly.

</details>

<details>
<summary><strong>Windows first-launch notes</strong></summary>

Early releases are not yet Authenticode-signed. If Microsoft Defender SmartScreen appears, choose **More info → Run anyway**.

</details>

## Run from Source

Requires Node.js >= 22 and Rust >= 1.92:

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
