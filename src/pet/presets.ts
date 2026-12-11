import {
  PetRegistry,
  type Attachment,
  type PetConfig,
  type Skin,
} from "@mofli/core";
import {
  DESK_PROP_THEMES,
  beanSkin,
  bloubSkin,
  characterPresets,
  defineDeskLaptop,
  defineDeskSetup,
  deskProps,
  doughSkin,
  grovePack,
  parts,
  stoneSkin,
  type DeskPropThemeId,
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
  DeskPropId,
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

const OFFICIAL_PRESET_ZH_NAMES: Record<string, string> = {
  gentleman: "绅士",
  scholar: "学者",
  artist: "画家",
  cool: "酷盖",
  royal: "小国王",
  sprout: "萌芽",
  angel: "光环",
  "dapper-cat": "绅士猫",
  bunny: "萌兔",
  puppy: "乖乖狗",
  wizard: "小巫师",
  dj: "音乐家",
  imp: "小恶魔",
  cherub: "小天使",
  pirate: "小海盗",
  chef: "小厨师",
  baby: "奶团子",
  kitsune: "小狐仙",
};

const ACCESSORY_NAMES: Record<string, string> = {
  "belly-patch": "奶油肚皮",
  "calico-coat": "三花毛色",
  "panda-face": "熊猫眼圈",
  "tabby-stripes": "虎斑条纹",
  "ombre-coat": "渐变毛色",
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
  "forehead-crescent": "额头弯月",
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
  "soft-blush": "柔雾腮红",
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
  | "pattern"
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
  { id: "pattern", label: "花纹" },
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
  if (mount === "body.pattern") return "pattern";
  if (mount === "head.crown") return "crown";
  if (mount === "head.sides") return "sides";
  if (mount === "head.eyes") return "eyes";
  if (mount === "head.lower.front") return "neck";
  if (mount === "character.orbit") return "orbit";
  return "face";
}

/** All 53 wearable accessories from @mofli/grove@0.4.0 (excluding interactive stage props). */
export const ALL_ACCESSORIES: readonly ToggleableAccessory[] = parts.map(
  (entry) => ({
    id: entry.attachment.id,
    label: ACCESSORY_NAMES[entry.attachment.id] ?? entry.name,
    mount: entry.attachment.mount,
    category: categoryForMount(entry.attachment.mount),
  }),
);

export interface DeskPropOption {
  id: DeskPropId;
  label: string;
  hint: string;
  supportsKeycaps?: boolean;
  supportsWorkstationParts?: boolean;
}

export const DESK_PROP_OPTIONS: readonly DeskPropOption[] = [
  {
    id: "desk-workstation",
    label: "键鼠桌搭",
    hint: "机械键盘 + 鼠标 + 立体漂浮键帽",
    supportsKeycaps: true,
    supportsWorkstationParts: true,
  },
  {
    id: "desk-laptop",
    label: "迷你笔电",
    hint: "小爪藏在屏幕后敲代码，背面发光脉冲",
    supportsKeycaps: true,
  },
  { id: "desk-tablet", label: "数位板", hint: "跟随鼠标挥笔涂鸦" },
  { id: "prop-guitar", label: "木吉他", hint: "敲键扫弦，音孔荡出声波" },
  { id: "prop-gamepad", label: "复古手柄", hint: "按方向键与 AB 键连打" },
  { id: "prop-synth", label: "合成器", hint: "黑白琴键随敲击弹奏" },
  { id: "prop-muyu", label: "电子木鱼", hint: "敲键积功德，木鱼咚咚响" },
  { id: "prop-camera", label: "复古相机", hint: "敲键举起相机咔嚓抓拍" },
  { id: "prop-book", label: "翻开的书", hint: "伴随阅读翻页点头" },
  { id: "prop-mug", label: "热饮杯", hint: "捧着暖杯冒热气" },
  { id: "prop-mic", label: "播客麦", hint: "桌面录音麦伴聊" },
  { id: "none", label: "纯享桌宠", hint: "收起桌面道具，只留 3D 小爪" },
];

export const DESK_THEME_OPTIONS: readonly {
  id: DeskPropThemeId;
  label: string;
  swatch: string;
}[] = [
  { id: "retro", label: "复古奶油", swatch: "#f4e9d6" },
  { id: "studio", label: "极简素描", swatch: "#ffffff" },
  { id: "midnight", label: "午夜石墨", swatch: "#2a2f36" },
];

const deskPropById = new Map<string, Attachment>(
  deskProps.map((entry) => [entry.attachment.id, entry.attachment]),
);

const VALID_PROP_IDS = new Set<string>(DESK_PROP_OPTIONS.map((p) => p.id));
const VALID_THEME_IDS = new Set<string>(DESK_THEME_OPTIONS.map((t) => t.id));

/**
 * Resolve the active Mofli 0.4.0 interactive stage prop attachment (`character.prop`),
 * dynamically applying workstation theme / keyboard / mouse / floating-keycap options.
 */
export function resolveDeskPropAttachment(
  settings: DeskSettings,
): Attachment | null {
  if (settings.propId === "none") return null;

  if (settings.propId === "desk-workstation") {
    if (!settings.showKeyboard && !settings.showMouse) return null;
    const theme =
      DESK_PROP_THEMES[settings.deskTheme] ?? DESK_PROP_THEMES.retro;
    return defineDeskSetup({
      id: "desk-workstation",
      theme,
      keyboard: settings.showKeyboard,
      mouse: settings.showMouse,
      floatingKeys: settings.showKeyLabels,
    });
  }

  if (settings.propId === "desk-laptop") {
    return defineDeskLaptop({
      id: "desk-laptop",
      floatingKeys: settings.showKeyLabels,
    });
  }

  return deskPropById.get(settings.propId) ?? null;
}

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
    material: "fluffy",
    attachments: ["cat-ears", "whiskers", "bell-collar"],
  },
  {
    id: "tabby-cat",
    name: "虎斑橘猫",
    subtitle: "毛绒虎斑",
    group: "cat",
    skinId: "mofli-dough",
    shape: null,
    eyeStyle: "solid",
    bodyColor: "#e0824a",
    paperColor: "#fffdf9",
    material: "fluffy",
    attachments: ["tabby-stripes", "cat-ears", "whiskers", "bell-collar"],
  },
  {
    id: "calico-cat",
    name: "三花猫",
    subtitle: "奶油三花",
    group: "cat",
    skinId: "mofli-dough",
    shape: null,
    eyeStyle: "solid",
    bodyColor: "#f3ece0",
    paperColor: "#221f1b",
    material: "fluffy",
    attachments: ["calico-coat", "cat-ears", "soft-blush", "bell-collar"],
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
    material: "fluffy",
    attachments: ["belly-patch", "cat-ears", "soft-blush", "bell-collar"],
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
    material: "velvet",
    attachments: ["belly-patch", "cat-ears", "whiskers", "soft-blush"],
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
    material: "felt",
    attachments: ["cat-ears", "sprout", "whiskers"],
  },
  {
    id: "panda-cat",
    name: "滚滚熊猫",
    subtitle: "毛绒国宝",
    group: "cat",
    skinId: "mofli-dough",
    shape: null,
    eyeStyle: "solid",
    bodyColor: "#f2efe8",
    paperColor: "#221f1b",
    material: "fluffy",
    attachments: ["panda-face", "bear-ears", "leaf-whistle"],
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

/** All 18 official curated multi-color & multi-material presets directly from @mofli/grove@0.4.0. */
export const MOFLI_OFFICIAL_PRESETS: readonly CharacterPreset[] =
  characterPresets.map((preset) => {
    const skinId = normalizeBaseSkinId(preset.skinId);
    const material: BodyMaterial =
      (preset.variants?.material as BodyMaterial | undefined) ?? "velvet";
    const bodyColor = preset.colors?.body ?? "#20231f";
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
      name: OFFICIAL_PRESET_ZH_NAMES[preset.id] ?? preset.name,
      subtitle: matLabel,
      group: "mofli",
      skinId,
      shape: null,
      eyeStyle: defaultEyeStyleForSkin(skinId),
      bodyColor,
      paperColor: "#fffdf9",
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
  propId: "desk-workstation",
  deskTheme: "retro",
  propSize: 1.0,
  showKeyboard: true,
  showMouse: true,
  showPaws: true,
  showKeyLabels: true,
  trackGaze: true,
  gazeStrength: 0.78,
  scale: 1,
  idleSleepSeconds: 60,
  clickThrough: false,
  autoCheckUpdates: true,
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

const wearableMountById = new Map(
  parts.map((entry) => [entry.attachment.id, entry.attachment.mount]),
);

/** Deduplicate wearable accessories so at most one occupies each exclusive mount. */
export function resolveExclusiveAttachments(ids: readonly string[]): string[] {
  const usedMounts = new Set<string>();
  const kept: string[] = [];
  for (let i = ids.length - 1; i >= 0; i--) {
    const id = ids[i]!;
    const mount = wearableMountById.get(id);
    if (!mount || usedMounts.has(mount)) continue;
    usedMounts.add(mount);
    kept.unshift(id);
  }
  return kept;
}

export function buildPetConfig(settings: DeskSettings): PetConfig {
  if (settings.customConfig) {
    const cloned = structuredClone(settings.customConfig);
    cloned.skin.variants = {
      ...(cloned.skin.variants ?? {}),
      hands: settings.showPaws ? "paws" : "none",
    };
    return cloned;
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
      hands: settings.showPaws ? "paws" : "none",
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
    const propId: DeskPropId =
      typeof parsed.propId === "string" && VALID_PROP_IDS.has(parsed.propId)
        ? (parsed.propId as DeskPropId)
        : DEFAULT_SETTINGS.propId;
    const deskTheme: DeskPropThemeId =
      typeof parsed.deskTheme === "string" &&
      VALID_THEME_IDS.has(parsed.deskTheme)
        ? (parsed.deskTheme as DeskPropThemeId)
        : DEFAULT_SETTINGS.deskTheme;
    const propSize =
      typeof parsed.propSize === "number" && Number.isFinite(parsed.propSize)
        ? Math.max(0.75, Math.min(1.25, parsed.propSize))
        : DEFAULT_SETTINGS.propSize;

    return {
      ...structuredClone(DEFAULT_SETTINGS),
      ...parsed,
      skinId,
      shape: typeof parsed.shape === "number" ? parsed.shape : null,
      eyeStyle,
      propId,
      deskTheme,
      propSize,
      // Always start unlocked so the user can never get locked out on launch
      clickThrough: false,
      autoCheckUpdates:
        typeof parsed.autoCheckUpdates === "boolean"
          ? parsed.autoCheckUpdates
          : DEFAULT_SETTINGS.autoCheckUpdates,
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
