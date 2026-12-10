import {
  PetEngine,
  composeAttachments,
  headMounts,
  type Attachment,
  type PetConfig,
} from "@mofli/core";
import { createSvgRenderer } from "@mofli/core/browser";
import { bloubRig, doughSkin, grovePack } from "@mofli/grove";
import type { CharacterPreset, SavedAppearancePreset } from "../types.js";
import {
  DEFAULT_SETTINGS,
  buildPetConfig,
  createDeskRegistry,
} from "./presets.js";

const attachmentById = new Map<string, Attachment>(
  grovePack.attachments.map((entry) => [entry.attachment.id, entry.attachment]),
);

const accessoryThumbCache = new Map<string, string>();
const presetThumbCache = new Map<string, string>();
const thumbRegistry = createDeskRegistry();

let measureHost: HTMLDivElement | null = null;
function getMeasureHost(): HTMLDivElement {
  if (!measureHost || !document.body.contains(measureHost)) {
    measureHost = document.createElement("div");
    measureHost.style.cssText =
      "position:fixed;left:-9999px;top:-9999px;width:140px;height:140px;visibility:hidden;pointer-events:none;overflow:visible;";
    document.body.append(measureHost);
  }
  return measureHost;
}

/**
 * Render and cache a crisp standalone SVG illustration for any Grove accessory.
 * Uses upright neutral headMounts + tight getBBox() viewBox crop (zero WebGL contexts).
 */
export function getAccessoryThumbnailSvg(attachmentId: string): string {
  const cached = accessoryThumbCache.get(attachmentId);
  if (cached !== undefined) return cached;

  const attachment = attachmentById.get(attachmentId);
  if (!attachment) return "";

  const host = getMeasureHost();
  const wrapper = document.createElement("div");
  wrapper.style.cssText = "width:120px;height:120px;";
  host.append(wrapper);

  try {
    const renderer = createSvgRenderer(wrapper);
    const previewSkin = {
      ...structuredClone(doughSkin),
      colors: { body: "#26231f", paper: "#fffdf9" },
      variants: { ...(doughSkin.variants ?? {}), material: "matte" },
    };
    const frame = new PetEngine(bloubRig, previewSkin, {
      rigConfig: structuredClone(doughSkin.rigConfig ?? {}),
      pose: { state: 0, expression: -1 },
    }).sample(1, true);

    if (frame.mounts?.[attachment.mount]) {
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
      if (attachment.mount !== "head.eyes") {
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
    mounted.shapes = mounted.shapes.filter((s) =>
      s.id.startsWith("attachment-preview-"),
    );

    if (attachment.mount === "character.orbit") {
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

    renderer.render(mounted);

    const box = renderer.svg.getBBox();
    if (box.width > 0.5 && box.height > 0.5) {
      const pad = Math.max(box.width, box.height) * 0.16 + 3;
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
 * Render and cache a pure-SVG character portrait for preset cards (uses matte vector
 * rendering so we never spawn extra WebGL2 contexts, while faithfully showing skin shape,
 * eye style, color, and all equipped accessories).
 */
export function getPresetThumbnailSvg(
  preset: CharacterPreset | SavedAppearancePreset,
): string {
  const customConfig =
    "customConfig" in preset ? preset.customConfig : null;
  const sig = customConfig
    ? `custom:${preset.id}:${JSON.stringify(customConfig.skin?.colors)}:${customConfig.attachments?.length ?? 0}`
    : `${preset.skinId}|${preset.shape ?? "d"}|${preset.eyeStyle}|${preset.bodyColor}|${preset.attachments.join(",")}`;

  const cached = presetThumbCache.get(sig);
  if (cached !== undefined) return cached;

  const host = getMeasureHost();
  const wrapper = document.createElement("div");
  wrapper.style.cssText = "width:120px;height:120px;";
  host.append(wrapper);

  try {
    let config: PetConfig;
    if (customConfig) {
      config = structuredClone(customConfig);
      if (config.skin?.variants) {
        config.skin.variants = { ...config.skin.variants, material: "matte" };
      }
    } else {
      config = buildPetConfig({
        ...DEFAULT_SETTINGS,
        presetId: preset.id,
        skinId: preset.skinId,
        shape: preset.shape,
        eyeStyle: preset.eyeStyle,
        bodyColor: preset.bodyColor,
        material: "matte",
        attachments: [...preset.attachments],
        attachmentParams: preset.attachmentParams ?? {},
        customConfig: null,
      });
    }

    const resolved = thumbRegistry.resolve(config);
    const frame = resolved.engine.sample(1, true);
    const composed = composeAttachments(frame, resolved.instances, 1);

    const renderer = createSvgRenderer(wrapper);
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
