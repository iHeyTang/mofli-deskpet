import {
  DEFAULT_SURFACE_PARAMS,
  PetRegistry,
  sanitizeCreatureBundle,
  sanitizeSkinSurfaceStyle,
  type Attachment,
  type AttachmentInstance,
  type CreatureBundle,
  type PetConfig,
  type PetEngine,
  type RigConfig,
  type Skin,
  type SkinSurfaceStyle,
  type SurfaceGradient,
  type SurfaceMark,
  type SurfaceParams,
} from "@mofli/core";
import {
  DESK_PROP_THEMES,
  beanSkin,
  bloubSkin,
  characterPresets,
  customEyes,
  declarativeAttachments,
  defineDeskLaptop,
  defineDeskSetup,
  deskProps,
  doughSkin,
  grovePack,
  parts,
  stoneSkin,
  validateBloubDesign,
  type DeskPropThemeId,
} from "@mofli/grove";
import {
  colorOptions,
  shapeOptions,
  type BodyMaterial,
} from "@mofli/grove/rigs/bloub";
import type {
  AttachmentColorMap,
  AttachmentParamMap,
  BaseSkinId,
  BuddyProfile,
  CharacterPreset,
  DeclarativeContourDesign,
  DeskPropId,
  DeskSettings,
  EyeStyle,
  SavedAppearancePreset,
} from "../types.js";
import {
  compileSyncedVaultAttachment,
  findSyncedVaultAttachment,
  registerSyncedVaultIntoRegistry,
} from "./vault.js";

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

export interface DeclarativeShapeOption {
  id: string;
  label: string;
  design: DeclarativeContourDesign;
}

/** Mofli 0.5.0 declarative silhouette shapes compiled via BloubContourSpec. */
export const DECLARATIVE_SHAPE_OPTIONS: readonly DeclarativeShapeOption[] = [
  {
    id: "cloud",
    label: "云朵软团",
    design: { version: 1, motion: "mellow", shapeSpec: { base: "cloud" } },
  },
  {
    id: "onigiri",
    label: "饭团",
    design: { version: 1, motion: "steady", shapeSpec: { base: "onigiri" } },
  },
  {
    id: "toast",
    label: "吐司",
    design: { version: 1, motion: "mellow", shapeSpec: { base: "toast" } },
  },
  {
    id: "ghost",
    label: "小幽灵",
    design: { version: 1, motion: "spry", shapeSpec: { base: "ghost" } },
  },
  {
    id: "cat-mochi",
    label: "猫耳团",
    design: {
      version: 1,
      motion: "spry",
      shapeSpec: {
        base: "oval",
        flatBottom: 0.14,
        smooth: 0,
        features: [{ angle: -54, height: 0.44, width: 10, mirror: true }],
      },
    },
  },
  {
    id: "star",
    label: "毛绒星",
    design: { version: 1, motion: "spry", shapeSpec: { base: "star" } },
  },
];

export function matchDeclarativeShapeId(
  design: DeclarativeContourDesign | null | undefined,
): string | null {
  if (!design?.shapeSpec) return null;
  const sig = JSON.stringify(design.shapeSpec);
  const found = DECLARATIVE_SHAPE_OPTIONS.find(
    (opt) => JSON.stringify(opt.design.shapeSpec) === sig,
  );
  return found?.id ?? null;
}

export const EYE_STYLE_OPTIONS: readonly { id: EyeStyle; label: string }[] = [
  { id: "solid", label: "实心眼" },
  { id: "socket", label: "眼眶眼" },
  { id: "none", label: "无原生眼" },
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

export interface SurfaceGradientPreset {
  id: string;
  label: string;
  gradient: SurfaceGradient;
  previewCss: string;
}

/** Curated Mofli 0.6.0 multi-stop linear & radial body gradients (work on matte SVG + WebGL2 materials + paws). */
export const SURFACE_GRADIENT_PRESETS: readonly SurfaceGradientPreset[] = [
  {
    id: "peach-cream",
    label: "蜜桃奶盖",
    gradient: {
      kind: "linear",
      angle: 115,
      stops: [
        { offset: 0, color: "#ff9e9e" },
        { offset: 1, color: "#fff0d6" },
      ],
    },
    previewCss: "linear-gradient(135deg, #ff9e9e, #fff0d6)",
  },
  {
    id: "sunset-citrus",
    label: "落日橘糖",
    gradient: {
      kind: "linear",
      angle: 130,
      stops: [
        { offset: 0, color: "#f59e0b" },
        { offset: 1, color: "#ec4899" },
      ],
    },
    previewCss: "linear-gradient(135deg, #f59e0b, #ec4899)",
  },
  {
    id: "aurora-sky",
    label: "极光晴空",
    gradient: {
      kind: "linear",
      angle: 135,
      stops: [
        { offset: 0, color: "#60a5fa" },
        { offset: 1, color: "#a78bfa" },
      ],
    },
    previewCss: "linear-gradient(135deg, #60a5fa, #a78bfa)",
  },
  {
    id: "mint-soda",
    label: "薄荷苏打",
    gradient: {
      kind: "linear",
      angle: 120,
      stops: [
        { offset: 0, color: "#34d399" },
        { offset: 1, color: "#38bdf8" },
      ],
    },
    previewCss: "linear-gradient(135deg, #34d399, #38bdf8)",
  },
  {
    id: "matcha-milk",
    label: "抹茶牛奶",
    gradient: {
      kind: "linear",
      angle: 90,
      stops: [
        { offset: 0, color: "#549e67" },
        { offset: 1, color: "#eaf4d3" },
      ],
    },
    previewCss: "linear-gradient(180deg, #549e67, #eaf4d3)",
  },
  {
    id: "berry-velvet",
    label: "莓果奶霜",
    gradient: {
      kind: "radial",
      center: { x: 0, y: -0.16 },
      radius: 1.15,
      stops: [
        { offset: 0, color: "#f9a8d4" },
        { offset: 1, color: "#9333ea" },
      ],
    },
    previewCss: "radial-gradient(circle at 45% 35%, #f9a8d4, #9333ea)",
  },
  {
    id: "midnight-nebula",
    label: "午夜星云",
    gradient: {
      kind: "radial",
      center: { x: -0.1, y: -0.18 },
      radius: 1.2,
      stops: [
        { offset: 0, color: "#4f46e5" },
        { offset: 0.6, color: "#1e1b4b" },
        { offset: 1, color: "#0f172a" },
      ],
    },
    previewCss: "radial-gradient(circle at 40% 32%, #4f46e5, #1e1b4b 62%, #0f172a)",
  },
  {
    id: "caramel-latte",
    label: "焦糖拿铁",
    gradient: {
      kind: "linear",
      angle: 90,
      stops: [
        { offset: 0, color: "#c97b42" },
        { offset: 1, color: "#f5e3cc" },
      ],
    },
    previewCss: "linear-gradient(180deg, #c97b42, #f5e3cc)",
  },
];

export const ACCESSORY_COLOR_SWATCHES: readonly { hex: string; label: string }[] = [
  { hex: "#6ca6ff", label: "星河蓝" },
  { hex: "#f7c244", label: "琥珀金" },
  { hex: "#fb7185", label: "草莓粉" },
  { hex: "#a78bfa", label: "星云紫" },
  { hex: "#34d399", label: "薄荷绿" },
  { hex: "#38e8ff", label: "赛博青" },
  { hex: "#f08a4b", label: "落日橘" },
  { hex: "#23252c", label: "炭墨黑" },
];

const OFFICIAL_PRESET_ZH_NAMES: Record<string, string> = {
  "cloud-boba": "云朵奶茶",
  onigiri: "饭团君",
  "cozy-toast": "暖烘吐司",
  "little-ghost": "小幽灵",
  "cat-mochi": "猫团子",
  "plush-star": "星星团",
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
  "star-halo": "星光环",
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
  "kitsune-tail": "摇摆狐狸尾",
  "flowing-ribbon": "飘逸双丝带",
  "signal-antenna": "信号能量天线",
  "eyes-sparkle": "果冻星眸",
  "eyes-cat": "琥珀猫眼",
  "eyes-button": "毛绒纽扣眼",
  "eyes-star": "闪耀星星眼",
  "eyes-visor": "赛博 LED 目镜",
  "eyes-kaomoji": "颜文字线眼",
};

export type AccessoryCategoryId =
  | "all"
  | "custom-eyes"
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
  { id: "custom-eyes", label: "眼眸" },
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
  defaultColor?: string;
}

export function categoryForMount(mount: string): Exclude<AccessoryCategoryId, "all"> {
  if (mount === "face.eyes") return "custom-eyes";
  if (mount === "body.pattern") return "pattern";
  if (mount === "head.crown") return "crown";
  if (mount === "head.sides") return "sides";
  if (mount === "head.eyes") return "eyes";
  if (mount === "head.lower.front") return "neck";
  if (mount === "character.orbit") return "orbit";
  return "face";
}

const ALL_WEARABLE_ENTRIES = [
  ...customEyes,
  ...parts,
  ...declarativeAttachments.filter(
    (entry) => entry.attachment.mount !== "character.prop",
  ),
];

/** All 63 wearable accessories from @mofli/grove@0.6.0 (6 custom eyes + 53 classic + 4 declarative wearables). */
export const ALL_ACCESSORIES: readonly ToggleableAccessory[] =
  ALL_WEARABLE_ENTRIES.map((entry) => ({
    id: entry.attachment.id,
    label: ACCESSORY_NAMES[entry.attachment.id] ?? entry.name,
    mount: entry.attachment.mount,
    category: categoryForMount(entry.attachment.mount),
    ...(entry.attachment.defaultColor
      ? { defaultColor: entry.attachment.defaultColor }
      : {}),
  }));

const accessoryMetaById = new Map(ALL_ACCESSORIES.map((a) => [a.id, a]));

export function getAccessoryMeta(id: string): ToggleableAccessory | undefined {
  return accessoryMetaById.get(id);
}

export const PROP_STATE_ZH_NAMES: Record<string, string> = {
  idle: "静置待机",
  slow: "稳健输入",
  rapid: "疾速连打",
  browse: "鼠标浏览",
  sketch: "随手涂鸦",
  detail: "精细勾线",
  gentle: "轻扫和弦",
  solo: "激情独奏",
  casual: "休闲游玩",
  combo: "搓招连打",
  melody: "舒缓旋律",
  arpeggio: "急速琶音",
  read: "静心阅读",
  skim: "飞速翻阅",
  warm: "捧杯暖手",
  sip: "惬意品尝",
  standby: "静候开播",
  talking: "热情开麦",
  calm: "静心敲木鱼",
  frenzy: "功德暴击",
  aim: "举镜取景",
  burst: "咔嚓连拍",
  shake: "欢快摇珍珠",
  swish: "轻挥魔杖",
  cast: "施放星咒",
};

export function labelForPropState(id: string, fallback?: string): string {
  return PROP_STATE_ZH_NAMES[id] ?? fallback ?? id;
}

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
    hint: "机械键盘 + 鼠标 + 立体漂浮键帽，支持慢敲/疾走/浏览态",
    supportsKeycaps: true,
    supportsWorkstationParts: true,
  },
  {
    id: "desk-laptop",
    label: "迷你笔电",
    hint: "小爪藏在屏幕后敲代码，背面发光脉冲",
    supportsKeycaps: true,
  },
  { id: "desk-tablet", label: "数位板", hint: "跟随鼠标挥笔涂鸦与精细勾线" },
  { id: "prop-guitar", label: "木吉他", hint: "敲键扫弦，疾走进入激情独奏" },
  { id: "prop-gamepad", label: "复古手柄", hint: "按方向键与 AB 键连打搓招" },
  { id: "prop-synth", label: "合成器", hint: "黑白琴键随敲击弹奏旋律与琶音" },
  { id: "prop-muyu", label: "电子木鱼", hint: "敲键或点击木鱼积功德 +1" },
  { id: "prop-camera", label: "复古相机", hint: "举镜取景或连拍抓拍闪光" },
  { id: "prop-boba", label: "珍珠奶茶", hint: "慢品吸珍珠或欢快晃动奶杯" },
  { id: "prop-magic-wand", label: "魔法棒", hint: "轻挥魔杖或施放星光法阵" },
  { id: "prop-book", label: "翻开的书", hint: "伴随阅读翻页点头与速读" },
  { id: "prop-mug", label: "热饮杯", hint: "捧着暖杯冒热气、时不时喝一口" },
  { id: "prop-mic", label: "播客麦", hint: "桌面录音麦伴聊开播" },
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

const deskPropById = new Map<string, Attachment>([
  ...deskProps.map((entry) => [entry.attachment.id, entry.attachment] as const),
  ...declarativeAttachments
    .filter((entry) => entry.attachment.mount === "character.prop")
    .map((entry) => [entry.attachment.id, entry.attachment] as const),
]);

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

  const builtin = deskPropById.get(settings.propId);
  if (builtin) return builtin;

  const synced = findSyncedVaultAttachment(settings.propId);
  if (synced && synced.kind === "prop") {
    if (synced.mode === "declarative") {
      return compileSyncedVaultAttachment(synced);
    }
    if (synced.builtinId) {
      return deskPropById.get(synced.builtinId) ?? null;
    }
  }
  return null;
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

const wearableMountById = new Map(
  ALL_WEARABLE_ENTRIES.map((entry) => [
    entry.attachment.id,
    entry.attachment.mount,
  ]),
);

/** Deduplicate wearable accessories so at most one occupies each exclusive mount. */
export function resolveExclusiveAttachments(ids: readonly string[]): string[] {
  const usedMounts = new Set<string>();
  const kept: string[] = [];
  for (let i = ids.length - 1; i >= 0; i--) {
    const id = ids[i]!;
    const mount =
      wearableMountById.get(id) ?? findSyncedVaultAttachment(id)?.mount;
    if (!mount || mount === "character.prop" || usedMounts.has(mount)) continue;
    usedMounts.add(mount);
    kept.unshift(id);
  }
  return kept;
}

/** All 24 official curated multi-color, multi-material & declarative presets directly from @mofli/grove@0.5.0. */
export const MOFLI_OFFICIAL_PRESETS: readonly CharacterPreset[] =
  characterPresets.map((preset) => {
    const skinId = normalizeBaseSkinId(preset.skinId);
    const material: BodyMaterial =
      (preset.variants?.material as BodyMaterial | undefined) ?? "velvet";
    const bodyColor = preset.colors?.body ?? "#20231f";
    const paperColor = preset.colors?.paper ?? "#fffdf9";
    const eyeStyle: EyeStyle =
      preset.variants?.eyes === "socket"
        ? "socket"
        : preset.variants?.eyes === "solid"
          ? "solid"
          : defaultEyeStyleForSkin(skinId);
    const matLabel =
      MATERIAL_OPTIONS.find((m) => m.id === material)?.label ?? "哑光";
    const params: AttachmentParamMap = {};
    const wearables: string[] = [];
    let recommendedPropId: DeskPropId | undefined;
    for (const att of preset.attachments) {
      if (att.parameters && Object.keys(att.parameters).length > 0) {
        params[att.type] = { ...att.parameters };
      }
      if (VALID_PROP_IDS.has(att.type) && att.type !== "none") {
        recommendedPropId = att.type as DeskPropId;
      } else if (wearableMountById.has(att.type)) {
        wearables.push(att.type);
      }
    }
    return {
      id: `mofli-${preset.id}`,
      name: OFFICIAL_PRESET_ZH_NAMES[preset.id] ?? preset.name,
      subtitle: preset.design ? `新轮廓 · ${matLabel}` : matLabel,
      group: "mofli",
      skinId,
      shape: null,
      ...(preset.design ? { design: structuredClone(preset.design) } : {}),
      ...(preset.markings?.length
        ? { markings: structuredClone(preset.markings) }
        : {}),
      ...(preset.rigConfig ? { rigConfig: structuredClone(preset.rigConfig) } : {}),
      ...(recommendedPropId ? { recommendedPropId } : {}),
      eyeStyle,
      bodyColor,
      paperColor,
      material,
      attachments: wearables,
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
  design: null,
  markings: undefined,
  presetRigConfig: undefined,
  eyeStyle: "solid",
  material: "fluffy",
  bodyColor: "#d97a43",
  surfaceStyle: null,
  propId: "desk-workstation",
  deskTheme: "retro",
  propSize: 1.0,
  showKeyboard: true,
  showMouse: true,
  showPaws: true,
  showKeyLabels: true,
  trackGaze: true,
  gazeStrength: 0.78,
  autonomousLife: true,
  visualCues: true,
  scale: 1,
  idleSleepSeconds: 60,
  clickThrough: false,
  autoCheckUpdates: true,
  attachments: ["cat-ears", "whiskers", "bell-collar"],
  attachmentParams: {},
  attachmentColors: {},
  customConfig: null,
  customBundle: null,
  savedPresets: [],
};

const STORAGE_KEY = "mofli.deskpet.settings.v1";

export function createDeskRegistry(): PetRegistry {
  const registry = new PetRegistry().registerPacks(grovePack);
  registerSyncedVaultIntoRegistry(registry);
  return registry;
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

export function hasCustomImport(settings: DeskSettings): boolean {
  return Boolean(settings.customBundle || settings.customConfig);
}

export function isPropAttachmentId(
  id: string,
  customBundle?: CreatureBundle | null,
): boolean {
  if (VALID_PROP_IDS.has(id) || deskPropById.has(id)) return true;
  const synced = findSyncedVaultAttachment(id);
  if (synced) return synced.mount === "character.prop" || synced.kind === "prop";
  const inline = customBundle?.attachments?.find((a) => a.id === id);
  if (inline) return inline.mount === "character.prop";
  return false;
}

export function getAttachmentMountForSettings(
  id: string,
  customBundle?: CreatureBundle | null,
): string | null {
  const builtinMount = wearableMountById.get(id);
  if (builtinMount) return builtinMount;
  const synced = findSyncedVaultAttachment(id);
  if (synced) return synced.mount;
  const inline = customBundle?.attachments?.find((a) => a.id === id);
  if (inline) return inline.mount;
  if (VALID_PROP_IDS.has(id) || deskPropById.has(id)) return "character.prop";
  return null;
}

/** Return active non-prop wearable attachment IDs for both built-in and imported custom pets. */
export function getActiveWearableIds(settings: DeskSettings): string[] {
  const customConfig = settings.customBundle?.config ?? settings.customConfig;
  if (!customConfig) {
    return settings.attachments;
  }
  const seen = new Set<string>();
  const list: string[] = [];
  for (const ref of customConfig.attachments ?? []) {
    const id = ref.type || ref.id;
    if (!id || isPropAttachmentId(id, settings.customBundle)) continue;
    if (!seen.has(id)) {
      seen.add(id);
      list.push(id);
    }
  }
  return list;
}

/** Return the inline prop ID inside customBundle/customConfig when overriding settings.propId. */
export function getImportedInlinePropId(settings: DeskSettings): string | null {
  const customConfig = settings.customBundle?.config ?? settings.customConfig;
  if (!customConfig) return null;
  for (const ref of customConfig.attachments ?? []) {
    const id = ref.type || ref.id;
    if (id && isPropAttachmentId(id, settings.customBundle)) {
      return id;
    }
  }
  return null;
}

/**
 * Promote known built-in props in an imported CreatureBundle to `settings.propId`
 * (unlocking desk theme, keyboard/mouse toggles, and prop switching) while preserving
 * unique inline custom props, custom wearables, silhouette, and markings.
 */
export function normalizeImportedBundleForSettings(
  bundle: CreatureBundle,
  baseSettings: DeskSettings,
): {
  bundle: CreatureBundle;
  propId: DeskPropId;
  attachments: string[];
  attachmentColors: AttachmentColorMap;
  bodyColor: string;
  material: BodyMaterial;
  eyeStyle: EyeStyle;
  surfaceStyle: SkinSurfaceStyle | null;
} {
  const nextBundle = structuredClone(bundle);
  const skin = nextBundle.config.skin;
  const inlineIds = new Set((nextBundle.attachments ?? []).map((a) => a.id));

  let resolvedPropId: DeskPropId = baseSettings.propId;
  const keptRefs: PetConfig["attachments"] = [];
  const wearableIds: string[] = [];
  const wearableColors: AttachmentColorMap = {};

  for (const ref of nextBundle.config.attachments ?? []) {
    const id = ref.type || ref.id;
    if (!id) continue;

    const isKnownBuiltinProp =
      (VALID_PROP_IDS.has(id) || deskPropById.has(id)) && !inlineIds.has(id);
    if (isKnownBuiltinProp) {
      resolvedPropId = id;
      continue;
    }

    keptRefs.push(ref);
    if (!isPropAttachmentId(id, nextBundle)) {
      wearableIds.push(id);
      if (typeof ref.color === "string" && ref.color.trim()) {
        wearableColors[id] = ref.color.trim();
      }
    }
  }

  nextBundle.config.attachments = keptRefs;

  const rawEyes = skin?.variants?.eyes;
  const resolvedEyeStyle: EyeStyle =
    rawEyes === "socket" || rawEyes === "none" ? rawEyes : "solid";
  const resolvedSurface = skin?.surface
    ? (sanitizeSkinSurfaceStyle(skin.surface, skin?.colors?.body || baseSettings.bodyColor).surface ?? null)
    : null;

  return {
    bundle: nextBundle,
    propId: resolvedPropId,
    attachments: wearableIds,
    attachmentColors: wearableColors,
    bodyColor: skin?.colors?.body || baseSettings.bodyColor,
    material:
      (skin?.variants?.material as BodyMaterial | undefined) ||
      baseSettings.material,
    eyeStyle: resolvedEyeStyle,
    surfaceStyle: resolvedSurface,
  };
}

function mutateCustomAttachments(
  settings: DeskSettings,
  mutate: (
    refs: PetConfig["attachments"],
    bundle: CreatureBundle | null,
  ) => PetConfig["attachments"],
): DeskSettings {
  if (settings.customBundle) {
    const nextBundle = structuredClone(settings.customBundle);
    nextBundle.config.attachments = mutate(
      nextBundle.config.attachments ?? [],
      nextBundle,
    );
    const next: DeskSettings = {
      ...settings,
      customBundle: nextBundle,
    };
    return {
      ...next,
      attachments: getActiveWearableIds(next),
    };
  }
  if (settings.customConfig) {
    const nextConfig = structuredClone(settings.customConfig);
    nextConfig.attachments = mutate(nextConfig.attachments ?? [], null);
    const next: DeskSettings = {
      ...settings,
      customConfig: nextConfig,
    };
    return {
      ...next,
      attachments: getActiveWearableIds(next),
    };
  }
  return settings;
}

/** Toggle a wearable accessory while preserving any imported custom pet body/design/prop. */
export function toggleAccessoryOnSettings(
  settings: DeskSettings,
  accId: string,
  forceEquip = false,
): DeskSettings {
  if (hasCustomImport(settings)) {
    return mutateCustomAttachments(settings, (refs, bundle) => {
      const exists = refs.some((r) => (r.type || r.id) === accId);
      if (exists && !forceEquip) {
        return refs.filter((r) => (r.type || r.id) !== accId);
      }
      const targetMount = getAttachmentMountForSettings(accId, bundle);
      const filtered = refs.filter((r) => {
        const id = r.type || r.id;
        if (!id || id === accId) return false;
        if (!targetMount) return true;
        const m = getAttachmentMountForSettings(id, bundle);
        return !m || m === "character.prop" || m !== targetMount;
      });
      const synced = findSyncedVaultAttachment(accId);
      if (
        bundle &&
        synced &&
        synced.mode === "declarative" &&
        synced.attachment
      ) {
        const inlineList = [...(bundle.attachments ?? [])].filter(
          (a) => a.id !== synced.attachment!.id,
        );
        inlineList.push(structuredClone(synced.attachment));
        bundle.attachments = inlineList;
      }
      filtered.push({ id: accId, type: accId, version: 1 });
      return filtered;
    });
  }

  const exists = settings.attachments.includes(accId);
  const nextList =
    exists && !forceEquip
      ? settings.attachments.filter((id) => id !== accId)
      : resolveExclusiveAttachments([
          ...settings.attachments.filter((id) => id !== accId),
          accId,
        ]);
  return {
    ...settings,
    presetId: "custom",
    attachments: nextList,
  };
}

/** Clear all wearable accessories while preserving an imported custom pet's body & desk prop. */
export function clearAccessoriesOnSettings(
  settings: DeskSettings,
): DeskSettings {
  if (hasCustomImport(settings)) {
    const next = mutateCustomAttachments(settings, (refs, bundle) =>
      refs.filter((r) => {
        const id = r.type || r.id;
        return Boolean(id && isPropAttachmentId(id, bundle));
      }),
    );
    return { ...next, attachments: [], attachmentParams: {} };
  }
  return {
    ...settings,
    presetId: "custom",
    attachments: [],
    attachmentParams: {},
  };
}

/** Switch desk prop cleanly on both built-in and imported custom pets. */
export function setDeskPropOnSettings(
  settings: DeskSettings,
  propId: DeskPropId,
): DeskSettings {
  if (hasCustomImport(settings)) {
    const stripped = mutateCustomAttachments(settings, (refs, bundle) =>
      refs.filter((r) => {
        const id = r.type || r.id;
        return !(id && isPropAttachmentId(id, bundle));
      }),
    );
    return { ...stripped, propId };
  }
  return { ...settings, propId };
}

/** Read the effective Mofli 0.6.0 SkinSurfaceStyle for either built-in or imported custom pets. */
export function getActiveSurfaceStyle(
  settings: DeskSettings,
): SkinSurfaceStyle | null {
  const customSkin =
    settings.customBundle?.config?.skin ?? settings.customConfig?.skin;
  const raw = customSkin ? customSkin.surface : settings.surfaceStyle;
  return raw ? structuredClone(raw) : null;
}

/** Read effective per-attachment accent color overrides for either built-in or imported pets. */
export function getActiveAttachmentColors(
  settings: DeskSettings,
): AttachmentColorMap {
  const customConfig = settings.customBundle?.config ?? settings.customConfig;
  if (!customConfig) {
    return { ...(settings.attachmentColors ?? {}) };
  }
  const out: AttachmentColorMap = {};
  for (const ref of customConfig.attachments ?? []) {
    const id = ref.type || ref.id;
    if (id && typeof ref.color === "string" && ref.color.trim()) {
      out[id] = ref.color.trim();
    }
  }
  return out;
}

function cleanSurfaceStyle(
  style: SkinSurfaceStyle | null | undefined,
): SkinSurfaceStyle | null {
  if (!style) return null;
  const out: SkinSurfaceStyle = {};
  if (style.gradient && style.gradient.stops.length >= 2) {
    out.gradient = structuredClone(style.gradient);
  }
  if (style.params) {
    const p: SurfaceParams = {};
    if (
      typeof style.params.detail === "number" &&
      Math.abs(style.params.detail - DEFAULT_SURFACE_PARAMS.detail) > 0.01
    ) {
      p.detail = Math.round(style.params.detail * 100) / 100;
    }
    if (
      typeof style.params.fluff === "number" &&
      Math.abs(style.params.fluff - DEFAULT_SURFACE_PARAMS.fluff) > 0.01
    ) {
      p.fluff = Math.round(style.params.fluff * 100) / 100;
    }
    if (
      typeof style.params.sheen === "number" &&
      Math.abs(style.params.sheen - DEFAULT_SURFACE_PARAMS.sheen) > 0.01
    ) {
      p.sheen = Math.round(style.params.sheen * 100) / 100;
    }
    if (
      typeof style.params.shading === "number" &&
      Math.abs(style.params.shading - DEFAULT_SURFACE_PARAMS.shading) > 0.01
    ) {
      p.shading = Math.round(style.params.shading * 100) / 100;
    }
    if (
      typeof style.params.outlineWidth === "number" &&
      style.params.outlineWidth > 0.05
    ) {
      p.outlineWidth = Math.round(style.params.outlineWidth * 10) / 10;
      if (style.params.outlineColor) {
        p.outlineColor = style.params.outlineColor;
      }
    }
    if (Object.keys(p).length > 0) out.params = p;
  }
  return out.gradient || out.params ? out : null;
}

/** Set or clear per-attachment accent color (e.g. custom eye iris / ribbon / tail). */
export function setAttachmentColorOnSettings(
  settings: DeskSettings,
  accId: string,
  color: string | null,
): DeskSettings {
  const cleanColor =
    typeof color === "string" && /^#[0-9a-fA-F]{6}$/.test(color.trim())
      ? color.trim().toLowerCase()
      : null;

  if (hasCustomImport(settings)) {
    const next = mutateCustomAttachments(settings, (refs) =>
      refs.map((ref) => {
        if ((ref.type || ref.id) !== accId) return ref;
        const copy = { ...ref };
        if (cleanColor) copy.color = cleanColor;
        else delete copy.color;
        return copy;
      }),
    );
    const nextColors = { ...(next.attachmentColors ?? {}) };
    if (cleanColor) nextColors[accId] = cleanColor;
    else delete nextColors[accId];
    return { ...next, attachmentColors: nextColors };
  }

  const nextColors = { ...(settings.attachmentColors ?? {}) };
  if (cleanColor) nextColors[accId] = cleanColor;
  else delete nextColors[accId];
  return {
    ...settings,
    presetId: "custom",
    attachmentColors: nextColors,
  };
}

/** Set or clear Mofli 0.6.0 body gradient while preserving surface material sliders. */
export function setSurfaceGradientOnSettings(
  settings: DeskSettings,
  gradient: SurfaceGradient | null,
): DeskSettings {
  const prevSurf = getActiveSurfaceStyle(settings);
  const nextSurf = cleanSurfaceStyle({
    ...(prevSurf?.params ? { params: prevSurf.params } : {}),
    ...(gradient ? { gradient: structuredClone(gradient) } : {}),
  });
  const leadColor = gradient?.stops?.[0]?.color;
  return setStyleTraitOnSettings(settings, {
    ...(leadColor ? { bodyColor: leadColor } : {}),
    surfaceStyle: nextSurf,
    preserveGradientOnBodyColor: Boolean(gradient),
  });
}

/** Update or reset Mofli 0.6.0 parametric surface sliders (fluff/detail/sheen/shading/outline). */
export function setSurfaceParamsOnSettings(
  settings: DeskSettings,
  patch: Partial<SurfaceParams> | null,
): DeskSettings {
  const prevSurf = getActiveSurfaceStyle(settings);
  const nextParams =
    patch === null
      ? undefined
      : { ...(prevSurf?.params ?? {}), ...patch };
  const nextSurf = cleanSurfaceStyle({
    ...(prevSurf?.gradient ? { gradient: prevSurf.gradient } : {}),
    ...(nextParams ? { params: nextParams } : {}),
  });
  return setStyleTraitOnSettings(settings, { surfaceStyle: nextSurf });
}

/** Tweak color, material, eye style, or 0.6.0 surface styling without discarding an imported custom pet. */
export function setStyleTraitOnSettings(
  settings: DeskSettings,
  patch: {
    bodyColor?: string;
    material?: BodyMaterial;
    eyeStyle?: EyeStyle;
    surfaceStyle?: SkinSurfaceStyle | null;
    preserveGradientOnBodyColor?: boolean;
  },
): DeskSettings {
  const computeNextSurface = (
    current: SkinSurfaceStyle | null | undefined,
  ): SkinSurfaceStyle | null | undefined => {
    if ("surfaceStyle" in patch) {
      return cleanSurfaceStyle(patch.surfaceStyle);
    }
    if (patch.bodyColor && !patch.preserveGradientOnBodyColor && current?.gradient) {
      return cleanSurfaceStyle({
        ...(current.params ? { params: current.params } : {}),
      });
    }
    return undefined;
  };

  if (settings.customBundle) {
    const nextBundle = structuredClone(settings.customBundle);
    const skin = nextBundle.config.skin;
    if (patch.bodyColor) {
      skin.colors = {
        ...(skin.colors ?? {}),
        body: patch.bodyColor,
        paper: paperColorForBody(patch.bodyColor),
      };
    }
    if (patch.material || patch.eyeStyle) {
      skin.variants = {
        ...(skin.variants ?? {}),
        ...(patch.material ? { material: patch.material } : {}),
        ...(patch.eyeStyle ? { eyes: patch.eyeStyle } : {}),
      };
    }
    const nextSurf = computeNextSurface(skin.surface);
    if (nextSurf !== undefined) {
      if (nextSurf) skin.surface = nextSurf;
      else delete skin.surface;
    }
    return {
      ...settings,
      ...(patch.bodyColor ? { bodyColor: patch.bodyColor } : {}),
      ...(patch.material ? { material: patch.material } : {}),
      ...(patch.eyeStyle ? { eyeStyle: patch.eyeStyle } : {}),
      ...(nextSurf !== undefined ? { surfaceStyle: nextSurf } : {}),
      customBundle: nextBundle,
    };
  }
  if (settings.customConfig) {
    const nextConfig = structuredClone(settings.customConfig);
    const skin = nextConfig.skin;
    if (patch.bodyColor) {
      skin.colors = {
        ...(skin.colors ?? {}),
        body: patch.bodyColor,
        paper: paperColorForBody(patch.bodyColor),
      };
    }
    if (patch.material || patch.eyeStyle) {
      skin.variants = {
        ...(skin.variants ?? {}),
        ...(patch.material ? { material: patch.material } : {}),
        ...(patch.eyeStyle ? { eyes: patch.eyeStyle } : {}),
      };
    }
    const nextSurf = computeNextSurface(skin.surface);
    if (nextSurf !== undefined) {
      if (nextSurf) skin.surface = nextSurf;
      else delete skin.surface;
    }
    return {
      ...settings,
      ...(patch.bodyColor ? { bodyColor: patch.bodyColor } : {}),
      ...(patch.material ? { material: patch.material } : {}),
      ...(patch.eyeStyle ? { eyeStyle: patch.eyeStyle } : {}),
      ...(nextSurf !== undefined ? { surfaceStyle: nextSurf } : {}),
      customConfig: nextConfig,
    };
  }

  const nextSurf = computeNextSurface(settings.surfaceStyle);
  const { preserveGradientOnBodyColor: _ignore, ...restPatch } = patch;
  return {
    ...settings,
    presetId: "custom",
    ...restPatch,
    ...(nextSurf !== undefined ? { surfaceStyle: nextSurf } : {}),
  };
}

export function getImportedSkinName(settings: DeskSettings): string | null {
  if (settings.customBundle) {
    return settings.customBundle.config.skin?.name || "自定义包";
  }
  if (settings.customConfig) {
    return settings.customConfig.skin?.name || "Studio 形象";
  }
  return null;
}

export function buildPetConfig(settings: DeskSettings): PetConfig {
  const customSource = settings.customBundle?.config ?? settings.customConfig;
  if (customSource) {
    const cloned = structuredClone(customSource);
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

  const rigConfig: RigConfig = {
    ...structuredClone(base.rigConfig ?? {}),
    ...(settings.presetRigConfig
      ? structuredClone(settings.presetRigConfig)
      : {}),
  };

  let validatedDesign: unknown;
  if (settings.design) {
    try {
      validatedDesign = validateBloubDesign(settings.design);
      rigConfig.shape = -1;
    } catch {
      validatedDesign = undefined;
    }
  } else if (settings.shape !== null && Number.isInteger(settings.shape)) {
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
    ...(validatedDesign ? { design: validatedDesign } : {}),
    ...(settings.markings?.length
      ? { markings: structuredClone(settings.markings) }
      : {}),
    ...(() => {
      const cleanSurf = settings.surfaceStyle
        ? sanitizeSkinSurfaceStyle(settings.surfaceStyle, bodyColor).surface
        : undefined;
      return cleanSurf ? { surface: cleanSurf } : {};
    })(),
    rigConfig,
  };

  const uniqueAttachments = resolveExclusiveAttachments(settings.attachments);
  const paramMap = settings.attachmentParams ?? {};
  const colorMap = settings.attachmentColors ?? {};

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
      ...(colorMap[id] ? { color: colorMap[id] } : {}),
    })),
  };
}

/**
 * Resolve DeskSettings into a validated PetEngine + wearable AttachmentInstances,
 * supporting built-in presets, declarative 0.5.0 silhouettes, Studio PetConfigs,
 * AND pure-JSON CreatureBundles (with inline custom accessories/props).
 */
export function resolveSettingsEngine(
  settings: DeskSettings,
  registry: PetRegistry,
): {
  config: PetConfig;
  engine: PetEngine;
  instances: AttachmentInstance[];
} {
  if (settings.customBundle) {
    const bundle = structuredClone(settings.customBundle);
    bundle.config.skin.variants = {
      ...(bundle.config.skin.variants ?? {}),
      hands: settings.showPaws ? "paws" : "none",
    };
    const resolved = registry.resolveBundle(bundle, {
      register: true,
      replace: true,
    });
    return {
      config: resolved.config,
      engine: resolved.engine,
      instances: resolved.instances,
    };
  }
  const config = buildPetConfig(settings);
  return registry.resolve(config);
}

export function suggestPresetName(settings: DeskSettings): string {
  const importedName = getImportedSkinName(settings);
  if (importedName) return importedName;
  const declId = matchDeclarativeShapeId(settings.design);
  const declLabel = declId
    ? DECLARATIVE_SHAPE_OPTIONS.find((d) => d.id === declId)?.label
    : undefined;
  const skinLabel =
    declLabel ??
    BASE_SKIN_OPTIONS.find((s) => s.id === settings.skinId)?.label ??
    "棉团";
  const matLabel =
    MATERIAL_OPTIONS.find((m) => m.id === settings.material)?.label ?? "毛绒";
  const count = settings.savedPresets.length + 1;
  return `${matLabel}${skinLabel} ${count}`;
}

export function upsertSavedPreset(
  settings: DeskSettings,
  rawName: string,
  vaultItemId?: string,
): { next: DeskSettings; saved: SavedAppearancePreset; updated: boolean } {
  const name = rawName.trim() || suggestPresetName(settings);
  const vaultPresetPrefix = "vault-";
  const vaultPresetId = vaultItemId ? `${vaultPresetPrefix}${vaultItemId}` : undefined;
  const existing = settings.savedPresets.find((preset) =>
    vaultPresetId
      ? preset.id === vaultPresetId
      : preset.name === name && !preset.id.startsWith(vaultPresetPrefix),
  );
  const saved: SavedAppearancePreset = {
    id: existing?.id ?? vaultPresetId ?? `user-${Date.now().toString(36)}`,
    name,
    skinId: settings.skinId,
    shape: settings.shape,
    eyeStyle: settings.eyeStyle,
    bodyColor: settings.bodyColor,
    material: settings.material,
    surfaceStyle: settings.surfaceStyle
      ? structuredClone(settings.surfaceStyle)
      : null,
    attachments: [...settings.attachments],
    attachmentParams: settings.attachmentParams
      ? structuredClone(settings.attachmentParams)
      : {},
    attachmentColors: settings.attachmentColors
      ? structuredClone(settings.attachmentColors)
      : {},
    design: settings.design ? structuredClone(settings.design) : null,
    markings: settings.markings?.length
      ? structuredClone(settings.markings)
      : undefined,
    presetRigConfig: settings.presetRigConfig
      ? structuredClone(settings.presetRigConfig)
      : undefined,
    customConfig: settings.customConfig
      ? structuredClone(settings.customConfig)
      : null,
    customBundle: settings.customBundle
      ? structuredClone(settings.customBundle)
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
  const base: DeskSettings = {
    ...settings,
    presetId: preset.id,
    skinId: normalizeBaseSkinId(preset.skinId),
    shape: preset.shape ?? null,
    design: preset.design ? structuredClone(preset.design) : null,
    markings: preset.markings?.length
      ? structuredClone(preset.markings)
      : undefined,
    presetRigConfig: preset.presetRigConfig
      ? structuredClone(preset.presetRigConfig)
      : undefined,
    eyeStyle: preset.eyeStyle ?? defaultEyeStyleForSkin(preset.skinId),
    bodyColor: preset.bodyColor,
    material: preset.material,
    surfaceStyle: preset.surfaceStyle
      ? structuredClone(preset.surfaceStyle)
      : null,
    attachments: resolveExclusiveAttachments(preset.attachments),
    attachmentParams: preset.attachmentParams
      ? structuredClone(preset.attachmentParams)
      : {},
    attachmentColors: preset.attachmentColors
      ? structuredClone(preset.attachmentColors)
      : {},
    customConfig: preset.customConfig
      ? structuredClone(preset.customConfig)
      : null,
    customBundle: preset.customBundle
      ? structuredClone(preset.customBundle)
      : null,
  };
  if (base.customBundle) {
    const norm = normalizeImportedBundleForSettings(base.customBundle, base);
    return {
      ...base,
      propId: norm.propId,
      attachments: norm.attachments,
      attachmentColors: norm.attachmentColors,
      bodyColor: norm.bodyColor,
      material: norm.material,
      eyeStyle: norm.eyeStyle,
      surfaceStyle: norm.surfaceStyle,
      customBundle: norm.bundle,
    };
  }
  return base;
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
      eyeStyle:
        p.eyeStyle === "socket" || p.eyeStyle === "none" ? p.eyeStyle : "solid",
      bodyColor: typeof p.bodyColor === "string" ? p.bodyColor : "#d97a43",
      material: (p.material as BodyMaterial | undefined) ?? "fluffy",
      surfaceStyle: p.surfaceStyle
        ? (sanitizeSkinSurfaceStyle(p.surfaceStyle).surface ?? null)
        : null,
      attachments: Array.isArray(p.attachments)
        ? resolveExclusiveAttachments(
            p.attachments.filter((v): v is string => typeof v === "string"),
          )
        : [],
      attachmentParams:
        p.attachmentParams && typeof p.attachmentParams === "object"
          ? (p.attachmentParams as AttachmentParamMap)
          : {},
      attachmentColors:
        p.attachmentColors && typeof p.attachmentColors === "object"
          ? (p.attachmentColors as AttachmentColorMap)
          : {},
      design: p.design ?? null,
      markings: Array.isArray(p.markings)
        ? (p.markings as SurfaceMark[])
        : undefined,
      presetRigConfig:
        p.presetRigConfig && typeof p.presetRigConfig === "object"
          ? (p.presetRigConfig as RigConfig)
          : undefined,
      customConfig: p.customConfig ?? null,
      customBundle: p.customBundle ?? null,
      createdAt: typeof p.createdAt === "number" ? p.createdAt : Date.now(),
    });
  }
  return valid;
}

export const MAX_CROWD_PETS = 5;
export const BUDDY_SLOT_IDS = ["pet-1", "pet-2", "pet-3", "pet-4"] as const;

const BUDDIES_STORAGE_KEY = "mofli.deskpet.buddies.v1";

const DEFAULT_BUDDY_PRESET_LINEUP: readonly {
  presetId: string;
  propId?: DeskPropId;
}[] = [
  { presetId: "mofli-cloud-boba", propId: "prop-boba" },
  { presetId: "mofli-onigiri", propId: "prop-muyu" },
  { presetId: "mofli-cozy-toast", propId: "prop-magic-wand" },
  { presetId: "mofli-little-ghost", propId: "prop-guitar" },
  { presetId: "cat-calico", propId: "prop-gamepad" },
  { presetId: "mofli-plush-star", propId: "prop-synth" },
  { presetId: "cat-matcha", propId: "prop-mug" },
  { presetId: "cat-sakura", propId: "prop-camera" },
];

export function sanitizeSettingsObject(
  parsed: Partial<DeskSettings>,
): DeskSettings {
  const matchedPreset =
    typeof parsed.presetId === "string"
      ? findPreset(parsed.presetId)
      : undefined;
  const skinId = parsed.skinId
    ? normalizeBaseSkinId(parsed.skinId)
    : matchedPreset?.skinId ?? DEFAULT_SETTINGS.skinId;
  const eyeStyle: EyeStyle =
    parsed.eyeStyle === "socket" ||
    parsed.eyeStyle === "solid" ||
    parsed.eyeStyle === "none"
      ? parsed.eyeStyle
      : matchedPreset?.eyeStyle ?? defaultEyeStyleForSkin(skinId);
  const propId: DeskPropId =
    typeof parsed.propId === "string" &&
    (VALID_PROP_IDS.has(parsed.propId) ||
      Boolean(findSyncedVaultAttachment(parsed.propId)?.kind === "prop"))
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

  const result: DeskSettings = {
    ...structuredClone(DEFAULT_SETTINGS),
    ...parsed,
    skinId,
    shape: typeof parsed.shape === "number" ? parsed.shape : null,
    design: parsed.design ?? matchedPreset?.design ?? null,
    markings: Array.isArray(parsed.markings)
      ? (parsed.markings as SurfaceMark[])
      : matchedPreset?.markings
        ? structuredClone([...matchedPreset.markings])
        : undefined,
    presetRigConfig:
      parsed.presetRigConfig && typeof parsed.presetRigConfig === "object"
        ? (parsed.presetRigConfig as RigConfig)
        : matchedPreset?.rigConfig
          ? structuredClone(matchedPreset.rigConfig)
          : undefined,
    eyeStyle,
    surfaceStyle: parsed.surfaceStyle
      ? (sanitizeSkinSurfaceStyle(parsed.surfaceStyle).surface ?? null)
      : matchedPreset?.surfaceStyle
        ? structuredClone(matchedPreset.surfaceStyle)
        : null,
    propId,
    deskTheme,
    propSize,
    autonomousLife:
      typeof parsed.autonomousLife === "boolean"
        ? parsed.autonomousLife
        : DEFAULT_SETTINGS.autonomousLife,
    visualCues:
      typeof parsed.visualCues === "boolean"
        ? parsed.visualCues
        : DEFAULT_SETTINGS.visualCues,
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
    attachmentColors:
      parsed.attachmentColors && typeof parsed.attachmentColors === "object"
        ? (parsed.attachmentColors as AttachmentColorMap)
        : {},
    customConfig: parsed.customConfig ?? null,
    customBundle: parsed.customBundle ?? null,
    savedPresets: sanitizeSavedPresets(parsed.savedPresets),
  };
  if (result.customBundle) {
    const norm = normalizeImportedBundleForSettings(result.customBundle, result);
    return {
      ...result,
      propId: norm.propId,
      attachments: norm.attachments,
      attachmentColors: norm.attachmentColors,
      bodyColor: norm.bodyColor,
      material: norm.material,
      eyeStyle: norm.eyeStyle,
      surfaceStyle: norm.surfaceStyle,
      customBundle: norm.bundle,
    };
  }
  return result;
}

export function loadSettings(): DeskSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    return sanitizeSettingsObject(JSON.parse(raw) as Partial<DeskSettings>);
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

export function getPetDisplayName(settings: DeskSettings): string {
  const imported = getImportedSkinName(settings);
  if (imported) return imported;
  const saved = settings.savedPresets.find((p) => p.id === settings.presetId);
  if (saved) return saved.name;
  const preset = findPreset(settings.presetId);
  if (preset) return preset.name;
  const declId = matchDeclarativeShapeId(settings.design);
  if (declId) {
    const label = DECLARATIVE_SHAPE_OPTIONS.find((d) => d.id === declId)?.label;
    if (label) return label;
  }
  return (
    BASE_SKIN_OPTIONS.find((s) => s.id === settings.skinId)?.label ?? "毛绒伙伴"
  );
}

export function mergeSharedGlobalSettings(
  target: DeskSettings,
  source: DeskSettings,
): DeskSettings {
  return {
    ...target,
    scale: source.scale,
    clickThrough: source.clickThrough,
    autoCheckUpdates: source.autoCheckUpdates,
    idleSleepSeconds: source.idleSleepSeconds,
    autonomousLife: source.autonomousLife,
    visualCues: source.visualCues,
    trackGaze: source.trackGaze,
    gazeStrength: source.gazeStrength,
    savedPresets: structuredClone(source.savedPresets),
  };
}

export function loadBuddies(): BuddyProfile[] {
  try {
    const raw = localStorage.getItem(BUDDIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: BuddyProfile[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const b = item as Partial<BuddyProfile>;
      if (
        typeof b.id !== "string" ||
        !(BUDDY_SLOT_IDS as readonly string[]).includes(b.id) ||
        seen.has(b.id)
      ) {
        continue;
      }
      seen.add(b.id);
      const settings = sanitizeSettingsObject(
        (b.settings ?? {}) as Partial<DeskSettings>,
      );
      out.push({
        id: b.id,
        name:
          typeof b.name === "string" && b.name.trim()
            ? b.name.trim()
            : getPetDisplayName(settings),
        settings,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function saveBuddies(buddies: readonly BuddyProfile[]): void {
  try {
    const clean = buddies
      .filter((b) => (BUDDY_SLOT_IDS as readonly string[]).includes(b.id))
      .slice(0, MAX_CROWD_PETS - 1)
      .map((b) => ({
        id: b.id,
        name: b.name || getPetDisplayName(b.settings),
        settings: { ...b.settings, clickThrough: false },
      }));
    localStorage.setItem(BUDDIES_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

export function allocateNextBuddySlot(
  buddies: readonly BuddyProfile[],
): string | null {
  const used = new Set(buddies.map((b) => b.id));
  for (const slot of BUDDY_SLOT_IDS) {
    if (!used.has(slot)) return slot;
  }
  return null;
}

export function createDefaultBuddyProfile(
  slotId: string,
  usedPresetIds: readonly string[],
  baseSettings: DeskSettings,
): BuddyProfile {
  const usedSet = new Set(usedPresetIds);
  const pick =
    DEFAULT_BUDDY_PRESET_LINEUP.find((c) => !usedSet.has(c.presetId)) ??
    DEFAULT_BUDDY_PRESET_LINEUP[
      usedPresetIds.length % DEFAULT_BUDDY_PRESET_LINEUP.length
    ]!;
  const preset = findPreset(pick.presetId) ?? ALL_BUILTIN_PRESETS[0]!;
  const settings: DeskSettings = {
    ...structuredClone(DEFAULT_SETTINGS),
    ...mergeSharedGlobalSettings(DEFAULT_SETTINGS, baseSettings),
    presetId: preset.id,
    skinId: preset.skinId,
    shape: preset.shape,
    design: preset.design ? structuredClone(preset.design) : null,
    markings: preset.markings
      ? structuredClone([...preset.markings])
      : undefined,
    presetRigConfig: preset.rigConfig
      ? structuredClone(preset.rigConfig)
      : undefined,
    eyeStyle: preset.eyeStyle,
    bodyColor: preset.bodyColor,
    material: preset.material,
    attachments: [...preset.attachments],
    attachmentParams: preset.attachmentParams
      ? structuredClone(preset.attachmentParams)
      : {},
    propId: pick.propId ?? preset.recommendedPropId ?? "prop-boba",
    deskTheme: baseSettings.deskTheme,
    propSize: baseSettings.propSize,
    showPaws: true,
    customConfig: null,
    customBundle: null,
  };
  return {
    id: slotId,
    name: preset.name,
    settings,
  };
}

/**
 * Parse either a classic `@mofli/studio` PetConfig JSON or a Mofli 0.5.0 pure-JSON
 * CreatureBundle (including inline declarative accessories & interactive props).
 */
export function parseImportedCreature(
  jsonText: string,
  registry: PetRegistry,
): { bundle: CreatureBundle; warnings: string[]; customAttachmentCount: number } {
  const parsed = JSON.parse(jsonText) as unknown;
  const sanitized = sanitizeCreatureBundle(parsed, registry);
  const resolved = registry.resolveBundle(sanitized.bundle, {
    register: true,
    replace: true,
  });
  return {
    bundle: resolved.bundle,
    warnings: sanitized.warnings,
    customAttachmentCount: resolved.customAttachments.length,
  };
}

export function parseStudioPetConfig(
  jsonText: string,
  registry: PetRegistry,
): PetConfig {
  return parseImportedCreature(jsonText, registry).bundle.config;
}
