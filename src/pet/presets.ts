import { PetRegistry, type PetConfig, type Skin } from "@mofli/core";
import { beanSkin, doughSkin, grovePack, stoneSkin } from "@mofli/grove";
import type { BodyMaterial } from "@mofli/grove/rigs/bloub";
import type { DeskSettings, FluffyCatPreset } from "../types.js";

export const FLUFFY_CAT_PRESETS: readonly FluffyCatPreset[] = [
  {
    id: "ginger-fluffy",
    name: "橘团猫",
    subtitle: "暖橘毛绒 · 默认",
    skinBase: "dough",
    bodyColor: "#d97a43",
    paperColor: "#fffdf9",
    pawPadColor: "#f6b2b8",
    material: "fluffy",
    attachments: ["cat-ears", "whiskers", "bell-collar"],
  },
  {
    id: "peach-mochi",
    name: "粉团猫",
    subtitle: "草莓奶绒",
    skinBase: "dough",
    bodyColor: "#d8629c",
    paperColor: "#fffdfd",
    pawPadColor: "#ffd0dc",
    material: "fluffy",
    attachments: ["cat-ears", "cheek-blush", "bell-collar"],
  },
  {
    id: "ink-cat",
    name: "煤球猫",
    subtitle: "炭黑毛球",
    skinBase: "dough",
    bodyColor: "#242629",
    paperColor: "#f9f9f6",
    pawPadColor: "#e898a6",
    material: "fluffy",
    attachments: ["cat-ears", "whiskers", "bell-collar"],
  },
  {
    id: "oat-cat",
    name: "燕麦猫",
    subtitle: "奶茶软绒",
    skinBase: "dough",
    bodyColor: "#b89674",
    paperColor: "#fffdf8",
    pawPadColor: "#f2aeb6",
    material: "fluffy",
    attachments: ["cat-ears", "whiskers", "cheek-blush"],
  },
  {
    id: "matcha-cat",
    name: "薄荷猫",
    subtitle: "青团小芽",
    skinBase: "dough",
    bodyColor: "#489b6b",
    paperColor: "#fbfffb",
    pawPadColor: "#f4b8c0",
    material: "fluffy",
    attachments: ["cat-ears", "sprout", "whiskers"],
  },
  {
    id: "berry-dj",
    name: "蓝莓猫",
    subtitle: "音乐绒球",
    skinBase: "bean",
    bodyColor: "#467dd4",
    paperColor: "#f9fbff",
    pawPadColor: "#f4b5c4",
    material: "fluffy",
    attachments: ["cat-ears", "round-glasses", "whiskers"],
  },
];

export const MATERIAL_OPTIONS: readonly { id: BodyMaterial; label: string }[] = [
  { id: "fluffy", label: "毛绒" },
  { id: "velvet", label: "丝绒" },
  { id: "felt", label: "羊毛毡" },
  { id: "clay", label: "黏土" },
  { id: "matte", label: "极简" },
];

export interface ToggleableAccessory {
  id: string;
  label: string;
  mount: string;
}

export const QUICK_ACCESSORIES: readonly ToggleableAccessory[] = [
  { id: "cat-ears", label: "猫耳", mount: "head.sides" },
  { id: "fox-ears", label: "狐耳", mount: "head.sides" },
  { id: "headphones", label: "耳机", mount: "head.sides" },
  { id: "whiskers", label: "胡须", mount: "head.cheeks" },
  { id: "cheek-blush", label: "腮红", mount: "head.cheeks" },
  { id: "bell-collar", label: "铃铛", mount: "head.lower.front" },
  { id: "bow", label: "领结", mount: "head.lower.front" },
  { id: "round-glasses", label: "圆眼镜", mount: "head.eyes" },
  { id: "sunglasses", label: "墨镜", mount: "head.eyes" },
  { id: "sprout", label: "小芽", mount: "head.crown" },
  { id: "crown", label: "皇冠", mount: "head.crown" },
  { id: "halo", label: "光环", mount: "head.crown" },
];

export const DEFAULT_SETTINGS: DeskSettings = {
  presetId: "ginger-fluffy",
  material: "fluffy",
  bodyColor: "#d97a43",
  showKeyboard: true,
  showMouse: true,
  showPaws: true,
  showDeskEdge: true,
  showKeyLabels: true,
  floatingKeyScale: 1,
  trackGaze: true,
  gazeStrength: 0.78,
  scale: 1,
  idleSleepSeconds: 60,
  clickThrough: false,
  attachments: ["cat-ears", "whiskers", "bell-collar"],
  customConfig: null,
};

const STORAGE_KEY = "mofli.deskpet.settings.v1";

export function createDeskRegistry(): PetRegistry {
  return new PetRegistry().registerPacks(grovePack);
}

export function findPreset(id: string): FluffyCatPreset {
  return (
    FLUFFY_CAT_PRESETS.find((p) => p.id === id) ?? FLUFFY_CAT_PRESETS[0]!
  );
}

function baseSkinFor(kind: FluffyCatPreset["skinBase"]): Skin {
  if (kind === "bean") return structuredClone(beanSkin);
  if (kind === "stone") return structuredClone(stoneSkin);
  return structuredClone(doughSkin);
}

/** Deduplicate attachments so at most one attachment occupies each exclusive mount. */
export function resolveExclusiveAttachments(ids: readonly string[]): string[] {
  const mountById = new Map(
    grovePack.attachments.map((entry) => [
      entry.attachment.id,
      entry.attachment.mount,
    ]),
  );
  const usedMounts = new Set<string>();
  const kept: string[] = [];
  // Iterate from end so the most recently toggled accessory on a mount wins
  for (let i = ids.length - 1; i >= 0; i--) {
    const id = ids[i]!;
    const mount = mountById.get(id);
    if (!mount || usedMounts.has(mount)) continue;
    usedMounts.add(mount);
    kept.unshift(id);
  }
  return kept;
}

export function buildPetConfig(settings: DeskSettings): PetConfig {
  if (settings.customConfig) {
    return structuredClone(settings.customConfig);
  }
  const preset = findPreset(settings.presetId);
  const base = baseSkinFor(preset.skinBase);
  const skin: Skin = {
    ...base,
    id: `desk-${preset.id}`,
    name: preset.name,
    colors: {
      ...base.colors,
      body: settings.bodyColor || preset.bodyColor,
      paper: preset.paperColor,
    },
    variants: {
      ...(base.variants ?? {}),
      material: settings.material,
    },
  };
  const uniqueAttachments = resolveExclusiveAttachments(settings.attachments);
  return {
    version: 1,
    skin,
    rigConfig: structuredClone(skin.rigConfig ?? {}),
    pose: { state: 0, expression: -1 },
    attachments: uniqueAttachments.map((id) => ({
      id,
      type: id,
      version: 1 as const,
    })),
  };
}

export function loadSettings(): DeskSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    const parsed = JSON.parse(raw) as Partial<DeskSettings>;
    return {
      ...structuredClone(DEFAULT_SETTINGS),
      ...parsed,
      // Always start unlocked so the user can never get locked out on launch
      clickThrough: false,
      attachments: Array.isArray(parsed.attachments)
        ? resolveExclusiveAttachments(
            parsed.attachments.filter((v): v is string => typeof v === "string"),
          )
        : [...DEFAULT_SETTINGS.attachments],
    };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(settings: DeskSettings): void {
  try {
    const toStore: DeskSettings = { ...settings, clickThrough: false };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
  } catch {
    // Ignore storage quota errors in restricted webviews
  }
}

export function parseStudioPetConfig(
  jsonText: string,
  registry: PetRegistry,
): PetConfig {
  const parsed = JSON.parse(jsonText) as unknown;
  const resolved = registry.resolve(parsed);
  return resolved.config;
}
