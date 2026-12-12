import {
  PetEngine,
  composeAttachments,
  headMounts,
  type Attachment,
  type PetConfig,
} from "@mofli/core";
import { createSvgRenderer } from "@mofli/core/browser";
import {
  DESK_PROP_THEMES,
  bloubRig,
  customEyes,
  declarativeAttachments,
  defineDeskSetup,
  deskProps,
  doughSkin,
  parts,
  type DeskPropThemeId,
} from "@mofli/grove";
import type {
  CharacterPreset,
  DeskPropId,
  SavedAppearancePreset,
} from "../types.js";
import {
  DEFAULT_SETTINGS,
  createDeskRegistry,
  resolveSettingsEngine,
} from "./presets.js";
import {
  compileSyncedVaultAttachment,
  findSyncedVaultAttachment,
} from "./vault.js";

const attachmentById = new Map<string, Attachment>([
  ...customEyes.map((entry) => [entry.attachment.id, entry.attachment] as const),
  ...parts.map((entry) => [entry.attachment.id, entry.attachment] as const),
  ...declarativeAttachments
    .filter((entry) => entry.attachment.mount !== "character.prop")
    .map((entry) => [entry.attachment.id, entry.attachment] as const),
]);

const propById = new Map<string, Attachment>([
  ...deskProps.map((entry) => [entry.attachment.id, entry.attachment] as const),
  ...declarativeAttachments
    .filter((entry) => entry.attachment.mount === "character.prop")
    .map((entry) => [entry.attachment.id, entry.attachment] as const),
]);

const accessoryThumbCache = new Map<string, string>();
const presetThumbCache = new Map<string, string>();
const propThumbCache = new Map<string, string>();
const thumbRegistry = createDeskRegistry();

let measureHost: HTMLDivElement | null = null;
function getMeasureHost(): HTMLDivElement {
  if (!measureHost || !document.body.contains(measureHost)) {
    measureHost = document.createElement("div");
    measureHost.style.cssText =
      "position:fixed;left:-9999px;top:-9999px;width:160px;height:160px;visibility:hidden;pointer-events:none;overflow:visible;";
    document.body.append(measureHost);
  }
  return measureHost;
}

/**
 * Render and cache a crisp standalone SVG illustration for any of the 53 Grove wearables.
 * Body-surface markings (calico, tabby, panda, belly, ombre) render directly on a dough body;
 * all other accessories use upright neutral headMounts + tight getBBox() crop (zero WebGL contexts).
 */
export function getAccessoryThumbnailSvg(attachmentId: string): string {
  const cached = accessoryThumbCache.get(attachmentId);
  if (cached !== undefined) return cached;

  let attachment = attachmentById.get(attachmentId);
  if (!attachment) {
    const synced = findSyncedVaultAttachment(attachmentId);
    if (synced && synced.kind === "accessory") {
      attachment =
        synced.mode === "declarative"
          ? (compileSyncedVaultAttachment(synced) ?? undefined)
          : synced.builtinId
            ? attachmentById.get(synced.builtinId)
            : undefined;
    }
  }
  if (!attachment) return "";

  const host = getMeasureHost();
  const wrapper = document.createElement("div");
  wrapper.style.cssText = "width:120px;height:120px;";
  host.append(wrapper);

  try {
    const renderer = createSvgRenderer(wrapper, { surfaceMode: "none" });
    const isSurfaceDecal = attachment.slot === "body.surface";
    const decalBodyColor =
      attachmentId === "calico-coat" || attachmentId === "panda-face"
        ? "#ede6da"
        : attachmentId === "tabby-stripes"
          ? "#e0824a"
          : "#c97948";
    const previewSkin = {
      ...structuredClone(doughSkin),
      colors: {
        body: isSurfaceDecal ? decalBodyColor : "#26231f",
        paper:
          attachmentId === "calico-coat" || attachmentId === "panda-face"
            ? "#26231f"
            : "#fffdf9",
      },
      variants: {
        ...(doughSkin.variants ?? {}),
        material: "matte",
        hands: "none",
      },
    };
    const frame = new PetEngine(bloubRig, previewSkin, {
      rigConfig: structuredClone(doughSkin.rigConfig ?? {}),
      pose: { state: 0, expression: -1 },
    }).sample(1, true);

    if (!isSurfaceDecal && frame.mounts?.[attachment.mount]) {
      const neutral = headMounts({
        center: { x: 0, y: 0 },
        radius: 100,
        top: 95,
        bottom: 95,
        visibility: 1,
        gaze: { yaw: 0, pitch: 4, roll: 0 },
        eyeSplit: 21,
      });
      if (neutral[attachment.mount]) {
        frame.mounts = {
          ...frame.mounts,
          [attachment.mount]: neutral[attachment.mount]!,
        };
      }
      if (attachment.mount !== "head.eyes" && attachment.mount !== "face.eyes") {
        const members = frame.mounts?.[attachment.mount]?.members;
        if (members) {
          const values = Object.values(members);
          const center =
            values.reduce((sum, m) => sum + (m.volume?.origin.x ?? 0), 0) /
            Math.max(1, values.length);
          for (const member of values) {
            if (member.volume) {
              const x = center + (member.volume.origin.x - center) * 0.66;
              member.volume.origin.x = x;
              const [a, b, c, d, , y] = member.matrix;
              member.matrix = [a, b, c, d, x, y];
            }
          }
        }
      }
    }

    const mounted = composeAttachments(
      frame,
      [{ id: "preview", attachment }],
      1,
    );

    if (!isSurfaceDecal) {
      mounted.shapes = mounted.shapes.filter((s) =>
        s.id.startsWith("attachment-preview-"),
      );
      if (attachment.mount === "face.eyes") {
        // Soft warm dark face disc so light highlights, LED glow & white kaomoji lines pop clearly
        mounted.shapes.unshift({
          id: "eyes-preview-backdrop",
          kind: "ellipse",
          attrs: {
            cx: 0,
            cy: -4,
            rx: 68,
            ry: 46,
            fill: "#2f2b27",
            opacity: 0.92,
          },
        });
      } else if (attachment.mount === "character.orbit") {
        mounted.shapes.unshift({
          id: "orbit-preview-guide",
          kind: "ellipse",
          attrs: {
            cx: 0,
            cy: -10,
            rx: 56,
            ry: 48,
            fill: "#26231f",
            opacity: 0.12,
          },
        });
      }
    }

    renderer.render(mounted);

    const boxTarget = isSurfaceDecal
      ? ((renderer.svg.querySelector("path") as SVGGraphicsElement | null) ??
          renderer.svg)
      : renderer.svg;
    const box = boxTarget.getBBox();
    if (box.width > 0.5 && box.height > 0.5) {
      const pad =
        Math.max(box.width, box.height) * (isSurfaceDecal ? 0.14 : 0.16) + 3;
      renderer.svg.setAttribute(
        "viewBox",
        `${(box.x - pad).toFixed(2)} ${(box.y - pad).toFixed(2)} ${(box.width + pad * 2).toFixed(2)} ${(box.height + pad * 2).toFixed(2)}`,
      );
    }
    renderer.svg.setAttribute("class", "thumb-svg");
    renderer.svg.removeAttribute("style");

    const html = renderer.svg.outerHTML;
    renderer.destroy();
    accessoryThumbCache.set(attachmentId, html);
    return html;
  } catch {
    return "";
  } finally {
    wrapper.remove();
  }
}

/**
 * Render and cache a crisp standalone SVG illustration for any of the 11 Mofli 0.4.0
 * interactive stage props (or a paws-only mini pet for "none").
 */
export function getPropThumbnailSvg(
  propId: DeskPropId,
  deskTheme: DeskPropThemeId = "retro",
): string {
  const sig = propId === "desk-workstation" ? `${propId}:${deskTheme}` : propId;
  const cached = propThumbCache.get(sig);
  if (cached !== undefined) return cached;

  const host = getMeasureHost();
  const wrapper = document.createElement("div");
  wrapper.style.cssText = "width:140px;height:140px;";
  host.append(wrapper);

  try {
    const renderer = createSvgRenderer(wrapper, { surfaceMode: "none" });
    const previewSkin = {
      ...structuredClone(doughSkin),
      colors: { body: "#26231f", paper: "#fffdf9" },
      variants: {
        ...(doughSkin.variants ?? {}),
        material: "matte",
        hands: propId === "none" ? "paws" : "none",
      },
    };
    const engine = new PetEngine(bloubRig, previewSkin, {
      rigConfig: structuredClone(doughSkin.rigConfig ?? {}),
      pose: { state: 0, expression: -1 },
    });
    const frame = engine.sample(1, true);

    if (propId === "none") {
      renderer.render(frame);
      const box = renderer.svg.getBBox();
      if (box.width > 1 && box.height > 1) {
        const pad = Math.max(box.width, box.height) * 0.16 + 4;
        renderer.svg.setAttribute(
          "viewBox",
          `${(box.x - pad).toFixed(2)} ${(box.y - pad).toFixed(2)} ${(box.width + pad * 2).toFixed(2)} ${(box.height + pad * 2).toFixed(2)}`,
        );
      }
    } else {
      let attachment =
        propId === "desk-workstation"
          ? defineDeskSetup({
              id: "desk-workstation",
              theme: DESK_PROP_THEMES[deskTheme] ?? DESK_PROP_THEMES.retro,
              floatingKeys: false,
            })
          : propById.get(propId);
      if (!attachment) {
        const synced = findSyncedVaultAttachment(propId);
        if (synced && synced.kind === "prop") {
          attachment =
            synced.mode === "declarative"
              ? (compileSyncedVaultAttachment(synced) ?? undefined)
              : synced.builtinId
                ? propById.get(synced.builtinId)
                : undefined;
        }
      }
      if (!attachment) {
        renderer.destroy();
        return "";
      }

      const mounted = composeAttachments(
        frame,
        [{ id: "preview", attachment, parameters: { size: 1 } }],
        1,
      );
      mounted.shapes = mounted.shapes.filter((s) =>
        s.id.startsWith("attachment-preview-"),
      );
      renderer.render(mounted);

      const box = renderer.svg.getBBox();
      if (box.width > 0.5 && box.height > 0.5) {
        const pad = Math.max(box.width, box.height) * 0.14 + 3;
        renderer.svg.setAttribute(
          "viewBox",
          `${(box.x - pad).toFixed(2)} ${(box.y - pad).toFixed(2)} ${(box.width + pad * 2).toFixed(2)} ${(box.height + pad * 2).toFixed(2)}`,
        );
      }
    }

    renderer.svg.setAttribute("class", "thumb-svg prop-thumb-svg");
    renderer.svg.removeAttribute("style");

    const html = renderer.svg.outerHTML;
    renderer.destroy();
    propThumbCache.set(sig, html);
    return html;
  } catch {
    return "";
  } finally {
    wrapper.remove();
  }
}

/**
 * Render and cache a pure-SVG character portrait for preset cards (matte vector rendering,
 * zero extra WebGL2 contexts, faithfully showing skin shape, markings, color, and accessories).
 */
export function getPresetThumbnailSvg(
  preset: CharacterPreset | SavedAppearancePreset,
): string {
  const customBundle =
    "customBundle" in preset ? (preset.customBundle ?? null) : null;
  const customConfig =
    "customConfig" in preset ? preset.customConfig : null;
  const designSig = preset.design ? JSON.stringify(preset.design.shapeSpec) : "";
  const markingSig = preset.markings?.length
    ? preset.markings.map((m) => m.id).join(",")
    : "";
  const surfaceSig = preset.surfaceStyle
    ? JSON.stringify(preset.surfaceStyle)
    : "";
  const colorSig = preset.attachmentColors
    ? JSON.stringify(preset.attachmentColors)
    : "";
  const sig = customBundle
    ? `bundle:${preset.id}:${JSON.stringify(customBundle.config.skin?.colors)}:${JSON.stringify(customBundle.config.skin?.surface ?? null)}:${customBundle.config.attachments?.length ?? 0}`
    : customConfig
      ? `custom:${preset.id}:${JSON.stringify(customConfig.skin?.colors)}:${JSON.stringify(customConfig.skin?.surface ?? null)}:${customConfig.attachments?.length ?? 0}`
      : `${preset.skinId}|${preset.shape ?? "d"}|${designSig}|${markingSig}|${surfaceSig}|${colorSig}|${preset.eyeStyle}|${preset.bodyColor}|${preset.attachments.join(",")}`;

  const cached = presetThumbCache.get(sig);
  if (cached !== undefined) return cached;

  const host = getMeasureHost();
  const wrapper = document.createElement("div");
  wrapper.style.cssText = "width:120px;height:120px;";
  host.append(wrapper);

  try {
    let resolved: ReturnType<typeof resolveSettingsEngine>;
    if (customBundle) {
      const cloned = structuredClone(customBundle);
      if (cloned.config.skin?.variants) {
        cloned.config.skin.variants = {
          ...cloned.config.skin.variants,
          material: "matte",
          hands: "none",
        };
      }
      resolved = resolveSettingsEngine(
        {
          ...DEFAULT_SETTINGS,
          showPaws: false,
          customBundle: cloned,
          customConfig: null,
        },
        thumbRegistry,
      );
    } else if (customConfig) {
      const config: PetConfig = structuredClone(customConfig);
      if (config.skin?.variants) {
        config.skin.variants = {
          ...config.skin.variants,
          material: "matte",
          hands: "none",
        };
      }
      resolved = thumbRegistry.resolve(config);
    } else {
      const presetRigConfig =
        "rigConfig" in preset
          ? preset.rigConfig
          : "presetRigConfig" in preset
            ? preset.presetRigConfig
            : undefined;
      resolved = resolveSettingsEngine(
        {
          ...DEFAULT_SETTINGS,
          presetId: preset.id,
          skinId: preset.skinId,
          shape: preset.shape,
          design: preset.design ? structuredClone(preset.design) : null,
          markings: preset.markings?.length
            ? structuredClone([...preset.markings])
            : undefined,
          presetRigConfig: presetRigConfig
            ? structuredClone(presetRigConfig)
            : undefined,
          eyeStyle: preset.eyeStyle,
          bodyColor: preset.bodyColor,
          surfaceStyle: preset.surfaceStyle
            ? structuredClone(preset.surfaceStyle)
            : null,
          material: "matte",
          showPaws: false,
          attachments: [...preset.attachments],
          attachmentParams: preset.attachmentParams ?? {},
          attachmentColors: preset.attachmentColors ?? {},
          customConfig: null,
          customBundle: null,
        },
        thumbRegistry,
      );
    }

    const frame = resolved.engine.sample(1, true);
    const composed = composeAttachments(frame, resolved.instances, 1);

    const renderer = createSvgRenderer(wrapper, { surfaceMode: "none" });
    renderer.render(composed);

    const box = renderer.svg.getBBox();
    if (box.width > 1 && box.height > 1) {
      const side = Math.max(box.width, box.height);
      const pad = side * 0.14 + 4;
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      const vw = side + pad * 2;
      renderer.svg.setAttribute(
        "viewBox",
        `${(cx - vw / 2).toFixed(2)} ${(cy - vw / 2).toFixed(2)} ${vw.toFixed(2)} ${vw.toFixed(2)}`,
      );
    }
    renderer.svg.setAttribute("class", "thumb-svg");
    renderer.svg.removeAttribute("style");

    const html = renderer.svg.outerHTML;
    renderer.destroy();
    presetThumbCache.set(sig, html);
    return html;
  } catch {
    return "";
  } finally {
    wrapper.remove();
  }
}
