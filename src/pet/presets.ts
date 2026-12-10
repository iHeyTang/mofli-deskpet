import { PetRegistry, type PetConfig, type Skin } from "@mofli/core";
import {
  beanSkin,
  bloubSkin,
  doughSkin,
  grovePack,
  monochromePresets,
  stoneSkin,
} from "@mofli/grove";
import {
  colorOptions,
  shapeOptions,
  type BodyMaterial,
} from "@mofli/grove/rigs/bloub";
import type {
  AttachmentParamMap,
  BaseSkinId,
  CharacterPreset,
  DeskSettings,
  EyeStyle,
  SavedAppearancePreset,
} from "../types.js";

export const BASE_SKIN_OPTIONS: readonly {
  id: BaseSkinId;
  label: string;
  defaultEyes: EyeStyle;
}[] = [
  { id: "mofli-dough", label: "棉团", defaultEyes: "solid" },
  { id: "mofli-bean", label: "豆豆", defaultEyes: "solid" },
  { id: "mofli-stone", label: "卵石", defaultEyes: "socket" },
  { id: "bloub-reference", label: "Bloub", defaultEyes: "solid" },
];

const SHAPE_NAMES: readonly string[] = [
  "圆形",
  "鹅卵石",
  "圆角方",
  "胶囊",
  "三角",
  "六边形",
  "云朵",
  "水滴",
  "棉团原形",
  "豆豆原形",
  "卵石原形",
];

export const SHAPE_OPTIONS: readonly {
  index: number | null;
  label: string;
}[] = [
  { index: null, label: "默认" },
  ...shapeOptions.map((s) => ({
    index: s.index,
    label: SHAPE_NAMES[s.index] ?? s.name,
  })),
];

export const EYE_STYLE_OPTIONS: readonly { id: EyeStyle; label: string }[] = [
  { id: "solid", label: "实心眼" },
  { id: "socket", label: "眼眶眼" },
];

export const MATERIAL_OPTIONS: readonly { id: BodyMaterial; label: string }[] = [
  { id: "fluffy", label: "毛茸茸" },
  { id: "velvet", label: "丝绒" },
  { id: "felt", label: "羊毛毡" },
  { id: "clay", label: "软陶" },
  { id: "vinyl", label: "磨砂" },
  { id: "ceramic", label: "素陶" },
  { id: "paper", label: "版画" },
  { id: "matte", label: "哑光" },
];

const COLOR_ZH_NAMES: Record<string, string> = {
  encre: "墨黑",
  brun: "焦糖",
  rouge: "朱红",
  orange: "明橙",
  ambre: "琥珀",
  vert: "翠绿",
  turquoise: "青碧",
  bleu: "晴蓝",
  violet: "紫罗兰",
  rose: "桃粉",
  gris: "雾灰",
  creme: "奶白",
};

export const BODY_COLOR_SWATCHES: readonly { hex: string; label: string }[] = [
  { hex: "#d97a43", label: "暖橘" },
  ...colorOptions.map((c) => ({
    hex: c.hex,
    label: COLOR_ZH_NAMES[c.id] ?? c.name,
  })),
];

const OFFICIAL_PRESET_STYLES: Record<
  string,
  { name: string; bodyColor: string; material: BodyMaterial; pawPadColor?: string }
> = {
  gentleman: { name: "绅士", bodyColor: "#1f2226", material: "velvet" },
  scholar: { name: "学者", bodyColor: "#7f5539", material: "felt" },
  artist: { name: "画家", bodyColor: "#3b76d4", material: "paper" },
  cool: { name: "酷盖", bodyColor: "#181a1f", material: "vinyl" },
  royal: { name: "小国王", bodyColor: "#7c4dff", material: "velvet" },
  sprout: { name: "萌芽", bodyColor: "#45a86d", material: "fluffy" },
  angel: { name: "光环", bodyColor: "#f1efe9", material: "ceramic", pawPadColor: "#f5b8c2" },
  "dapper-cat": { name: "绅士猫", bodyColor: "#c96f3b", material: "fluffy" },
  bunny: { name: "萌兔", bodyColor: "#e06da8", material: "fluffy", pawPadColor: "#ffd0dc" },
  puppy: { name: "乖乖狗", bodyColor: "#b88655", material: "felt" },
  wizard: { name: "小巫师", bodyColor: "#5c46c9", material: "velvet" },
  dj: { name: "音乐家", bodyColor: "#25a898", material: "vinyl" },
  imp: { name: "小恶魔", bodyColor: "#d94440", material: "clay" },
  cherub: { name: "小天使", bodyColor: "#5ca4ea", material: "fluffy" },
  pirate: { name: "小海盗", bodyColor: "#2f5d6b", material: "paper" },
  chef: { name: "小厨师", bodyColor: "#e8b23b", material: "ceramic" },
  baby: { name: "奶团子", bodyColor: "#efb29a", material: "clay", pawPadColor: "#f9c6cf" },
  kitsune: { name: "小狐仙", bodyColor: "#df6236", material: "fluffy" },
};

const ACCESSORY_NAMES: Record<string, string> = {
  hat: "礼帽",
  beret: "贝雷帽",
  crown: "小皇冠",
  halo: "光环",
  sprout: "小芽",
  "witch-hat": "巫师帽",
  beanie: "针织帽",
  cap: "棒球帽",
  "chef-hat": "厨师帽",
  "straw-hat": "草帽",
  "headband-bow": "蝴蝶结",
  antenna: "天线呆毛",
  "cat-ears": "猫耳",
  "bunny-ears": "兔耳",
  "bear-ears": "熊耳",
  "floppy-ears": "垂耳",
  "fox-ears": "狐狸耳",
  "devil-horns": "恶魔角",
  "angel-wings": "小翅膀",
  headphones: "头戴耳机",
  "forehead-star": "额头星印",
  "sleep-mask": "睡眠眼罩",
  headband: "运动头带",
  "square-glasses": "方框眼镜",
  "round-glasses": "圆框眼镜",
  sunglasses: "墨镜",
  monocle: "单片眼镜",
  "star-glasses": "星星墨镜",
  "heart-glasses": "爱心眼镜",
  "eye-patch": "海盗眼罩",
  "cheek-blush": "害羞腮红",
  "band-aid": "创可贴",
  whiskers: "猫咪胡须",
  mustache: "小胡子",
  pacifier: "奶嘴",
  "leaf-whistle": "叼草小枝",
  "face-mask": "极简口罩",
  bow: "领结",
  necktie: "领带",
  scarf: "围巾",
  "bell-collar": "铃铛项圈",
  "cape-collar": "小披风领",
  "pearl-necklace": "珍珠项链",
  "orbit-stars": "星光环绕",
  "music-notes": "飘浮音符",
  "orbit-hearts": "爱心环绕",
};

export type AccessoryCategoryId =
  | "all"
  | "crown"
  | "sides"
  | "eyes"
  | "face"
  | "neck"
  | "orbit";

export const ACCESSORY_CATEGORIES: readonly {
  id: AccessoryCategoryId;
  label: string;
}[] = [
  { id: "all", label: "全部" },
  { id: "crown", label: "头顶" },
  { id: "sides", label: "耳翼" },
  { id: "eyes", label: "眼镜" },
  { id: "face", label: "面部" },
  { id: "neck", label: "颈饰" },
  { id: "orbit", label: "特效" },
];

export interface ToggleableAccessory {
  id: string;
  label: string;
  mount: string;
  category: Exclude<AccessoryCategoryId, "all">;
}

function categoryForMount(mount: string): Exclude<AccessoryCategoryId, "all"> {
  if (mount === "head.crown") return "crown";
  if (mount === "head.sides") return "sides";
  if (mount === "head.eyes") return "eyes";
  if (mount === "head.lower.front") return "neck";
  if (mount === "character.orbit") return "orbit";
  return "face";
}

export const ALL_ACCESSORIES: readonly ToggleableAccessory[] =
  grovePack.attachments.map((entry) => ({
    id: entry.attachment.id,
    label: ACCESSORY_NAMES[entry.attachment.id] ?? entry.name,
    mount: entry.attachment.mount,
    category: categoryForMount(entry.attachment.mount),
  }));

export const FLUFFY_CAT_PRESETS: readonly CharacterPreset[] = [
  {
    id: "ginger-fluffy",
    name: "橘团猫",
    subtitle: "暖橘毛绒 · 默认",
    group: "cat",
    skinId: "mofli-dough",
    shape: null,
    eyeStyle: "solid",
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
    group: "cat",
    skinId: "mofli-dough",
    shape: null,
    eyeStyle: "solid",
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
    group: "cat",
    skinId: "mofli-dough",
    shape: null,
    eyeStyle: "solid",
    bodyColor: "#242629",
    paperColor: "#f9f9f6",
    pawPadColor: "#e898a6",
    material: "fluffy",
    attachments: ["cat-ears", "whiskers", "bell-collar"],
  },
  {
    id: "oat-cat",
    name: "燕麦猫",
    subtitle: "奶茶丝绒",
    group: "cat",
    skinId: "mofli-dough",
    shape: null,
    eyeStyle: "solid",
    bodyColor: "#b89674",
    paperColor: "#fffdf8",
    pawPadColor: "#f2aeb6",
    material: "velvet",
    attachments: ["cat-ears", "whiskers", "cheek-blush"],
  },
  {
    id: "matcha-cat",
    name: "薄荷猫",
    subtitle: "青团毛毡",
    group: "cat",
    skinId: "mofli-dough",
    shape: null,
    eyeStyle: "solid",
    bodyColor: "#489b6b",
    paperColor: "#fbfffb",
    pawPadColor: "#f4b8c0",
    material: "felt",
    attachments: ["cat-ears", "sprout", "whiskers"],
  },
  {
    id: "berry-dj",
    name: "蓝莓猫",
    subtitle: "软陶绒球",
    group: "cat",
    skinId: "mofli-bean",
    shape: null,
    eyeStyle: "solid",
    bodyColor: "#467dd4",
    paperColor: "#f9fbff",
    pawPadColor: "#f4b5c4",
    material: "clay",
    attachments: ["cat-ears", "round-glasses", "whiskers"],
  },
];

function normalizeBaseSkinId(skinId: string | undefined): BaseSkinId {
  if (
    skinId === "mofli-dough" ||
    skinId === "mofli-bean" ||
    skinId === "mofli-stone" ||
    skinId === "bloub-reference"
  ) {
    return skinId;
  }
  return "mofli-dough";
}

function defaultEyeStyleForSkin(skinId: BaseSkinId): EyeStyle {
  return skinId === "mofli-stone" ? "socket" : "solid";
}

export const MOFLI_OFFICIAL_PRESETS: readonly CharacterPreset[] =
  monochromePresets.map((preset) => {
    const skinId = normalizeBaseSkinId(preset.skinId);
    const curated = OFFICIAL_PRESET_STYLES[preset.id];
    const material: BodyMaterial = curated?.material ?? "velvet";
    const bodyColor = curated?.bodyColor ?? "#20231f";
    const matLabel =
      MATERIAL_OPTIONS.find((m) => m.id === material)?.label ?? "哑光";
    const params: AttachmentParamMap = {};
    for (const att of preset.attachments) {
      if (att.parameters && Object.keys(att.parameters).length > 0) {
        params[att.type] = { ...att.parameters };
      }
    }
    return {
      id: `mofli-${preset.id}`,
      name: curated?.name ?? preset.name,
      subtitle: matLabel,
      group: "mofli",
      skinId,
      shape: null,
      eyeStyle: defaultEyeStyleForSkin(skinId),
      bodyColor,
      paperColor: "#fffdf9",
      pawPadColor: curated?.pawPadColor ?? "#f2aeb6",
      material,
      attachments: preset.attachments.map((a) => a.type),
      attachmentParams: Object.keys(params).length > 0 ? params : undefined,
    };
  });

export const ALL_BUILTIN_PRESETS: readonly CharacterPreset[] = [
  ...FLUFFY_CAT_PRESETS,
  ...MOFLI_OFFICIAL_PRESETS,
];

export const DEFAULT_SETTINGS: DeskSettings = {
  presetId: "ginger-fluffy",
  skinId: "mofli-dough",
  shape: null,
  eyeStyle: "solid",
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
  attachmentParams: {},
  customConfig: null,
  savedPresets: [],
};

const STORAGE_KEY = "mofli.deskpet.settings.v1";

export function createDeskRegistry(): PetRegistry {
  return new PetRegistry().registerPacks(grovePack);
}

export function findPreset(id: string): CharacterPreset | undefined {
  return ALL_BUILTIN_PRESETS.find((p) => p.id === id);
}

export function pawPadColorForPreset(id: string): string {
  return findPreset(id)?.pawPadColor ?? "#f4b0b8";
}

function baseSkinFor(skinId: BaseSkinId): Skin {
  if (skinId === "mofli-bean") return structuredClone(beanSkin);
  if (skinId === "mofli-stone") return structuredClone(stoneSkin);
  if (skinId === "bloub-reference") return structuredClone(bloubSkin);
  return structuredClone(doughSkin);
}

/** Pick dark or light paper/eye accent color based on body luminance so light coats stay legible. */
function paperColorForBody(hex: string, fallback = "#fffdf9"): string {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.72 ? "#221f1b" : fallback;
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
  const skinId = normalizeBaseSkinId(settings.skinId);
  const preset = findPreset(settings.presetId);
  const base = baseSkinFor(skinId);
  const bodyColor = settings.bodyColor || preset?.bodyColor || "#d97a43";
  const paperColor = paperColorForBody(
    bodyColor,
    preset?.paperColor ?? "#fffdf9",
  );

  const rigConfig = structuredClone(base.rigConfig ?? {});
  if (settings.shape !== null && Number.isInteger(settings.shape)) {
    rigConfig.shape = settings.shape;
  }

  const skin: Skin = {
    ...base,
    id: `desk-${skinId}-${settings.presetId || "custom"}`,
    name: preset?.name ?? base.name,
    colors: {
      ...base.colors,
      body: bodyColor,
      paper: paperColor,
    },
    variants: {
      ...(base.variants ?? {}),
      eyes: settings.eyeStyle ?? defaultEyeStyleForSkin(skinId),
      material: settings.material,
    },
    rigConfig,
  };

  const uniqueAttachments = resolveExclusiveAttachments(settings.attachments);
  const paramMap = settings.attachmentParams ?? {};

  return {
    version: 1,
    skin,
    rigConfig,
    pose: { state: 0, expression: -1 },
    attachments: uniqueAttachments.map((id) => ({
      id,
      type: id,
      version: 1 as const,
      ...(paramMap[id] ? { parameters: structuredClone(paramMap[id]) } : {}),
    })),
  };
}

export function suggestPresetName(settings: DeskSettings): string {
  if (settings.customConfig) {
    return settings.customConfig.skin?.name || "导入形象";
  }
  const skinLabel =
    BASE_SKIN_OPTIONS.find((s) => s.id === settings.skinId)?.label ?? "棉团";
  const matLabel =
    MATERIAL_OPTIONS.find((m) => m.id === settings.material)?.label ?? "毛绒";
  const count = settings.savedPresets.length + 1;
  return `${matLabel}${skinLabel} ${count}`;
}

export function upsertSavedPreset(
  settings: DeskSettings,
  rawName: string,
): { next: DeskSettings; saved: SavedAppearancePreset; updated: boolean } {
  const name = rawName.trim() || suggestPresetName(settings);
  const existing = settings.savedPresets.find((p) => p.name === name);
  const saved: SavedAppearancePreset = {
    id: existing?.id ?? `user-${Date.now().toString(36)}`,
    name,
    skinId: settings.skinId,
    shape: settings.shape,
    eyeStyle: settings.eyeStyle,
    bodyColor: settings.bodyColor,
    material: settings.material,
    attachments: [...settings.attachments],
    attachmentParams: settings.attachmentParams
      ? structuredClone(settings.attachmentParams)
      : {},
    customConfig: settings.customConfig
      ? structuredClone(settings.customConfig)
      : null,
    createdAt: Date.now(),
  };

  const savedPresets = existing
    ? settings.savedPresets.map((p) => (p.id === existing.id ? saved : p))
    : [saved, ...settings.savedPresets];

  return {
    saved,
    updated: Boolean(existing),
    next: {
      ...settings,
      presetId: saved.id,
      savedPresets,
    },
  };
}

export function applySavedPreset(
  settings: DeskSettings,
  preset: SavedAppearancePreset,
): DeskSettings {
  return {
    ...settings,
    presetId: preset.id,
    skinId: normalizeBaseSkinId(preset.skinId),
    shape: preset.shape ?? null,
    eyeStyle: preset.eyeStyle ?? defaultEyeStyleForSkin(preset.skinId),
    bodyColor: preset.bodyColor,
    material: preset.material,
    attachments: resolveExclusiveAttachments(preset.attachments),
    attachmentParams: preset.attachmentParams
      ? structuredClone(preset.attachmentParams)
      : {},
    customConfig: preset.customConfig
      ? structuredClone(preset.customConfig)
      : null,
  };
}

export function deleteSavedPreset(
  settings: DeskSettings,
  presetId: string,
): DeskSettings {
  const savedPresets = settings.savedPresets.filter((p) => p.id !== presetId);
  return {
    ...settings,
    presetId: settings.presetId === presetId ? "custom" : settings.presetId,
    savedPresets,
  };
}

function sanitizeSavedPresets(raw: unknown): SavedAppearancePreset[] {
  if (!Array.isArray(raw)) return [];
  const valid: SavedAppearancePreset[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const p = item as Partial<SavedAppearancePreset>;
    if (typeof p.id !== "string" || typeof p.name !== "string") continue;
    const skinId = normalizeBaseSkinId(p.skinId);
    valid.push({
      id: p.id,
      name: p.name,
      skinId,
      shape: typeof p.shape === "number" ? p.shape : null,
      eyeStyle: p.eyeStyle === "socket" ? "socket" : "solid",
      bodyColor: typeof p.bodyColor === "string" ? p.bodyColor : "#d97a43",
      material: (p.material as BodyMaterial | undefined) ?? "fluffy",
      attachments: Array.isArray(p.attachments)
        ? resolveExclusiveAttachments(
            p.attachments.filter((v): v is string => typeof v === "string"),
          )
        : [],
      attachmentParams:
        p.attachmentParams && typeof p.attachmentParams === "object"
          ? (p.attachmentParams as AttachmentParamMap)
          : {},
      customConfig: p.customConfig ?? null,
      createdAt: typeof p.createdAt === "number" ? p.createdAt : Date.now(),
    });
  }
  return valid;
}

export function loadSettings(): DeskSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    const parsed = JSON.parse(raw) as Partial<DeskSettings>;
    const matchedPreset =
      typeof parsed.presetId === "string"
        ? findPreset(parsed.presetId)
        : undefined;
    const skinId = parsed.skinId
      ? normalizeBaseSkinId(parsed.skinId)
      : matchedPreset?.skinId ?? DEFAULT_SETTINGS.skinId;
    const eyeStyle: EyeStyle =
      parsed.eyeStyle === "socket" || parsed.eyeStyle === "solid"
        ? parsed.eyeStyle
        : matchedPreset?.eyeStyle ?? defaultEyeStyleForSkin(skinId);

    return {
      ...structuredClone(DEFAULT_SETTINGS),
      ...parsed,
      skinId,
      shape: typeof parsed.shape === "number" ? parsed.shape : null,
      eyeStyle,
      // Always start unlocked so the user can never get locked out on launch
      clickThrough: false,
      attachments: Array.isArray(parsed.attachments)
        ? resolveExclusiveAttachments(
            parsed.attachments.filter((v): v is string => typeof v === "string"),
          )
        : [...DEFAULT_SETTINGS.attachments],
      attachmentParams:
        parsed.attachmentParams && typeof parsed.attachmentParams === "object"
          ? parsed.attachmentParams
          : {},
      savedPresets: sanitizeSavedPresets(parsed.savedPresets),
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
