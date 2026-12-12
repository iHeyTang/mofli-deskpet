import type {
  BodyLocomotionSignal,
  CueSignal,
  HopSignal,
  PetSequence,
  PhysicsImpulse,
  PropStateSignal,
  SemanticIntent,
} from "@mofli/core";

export type PluginPermission =
  | "pet:perform"
  | "pet:observe"
  | "overlay:render"
  | "storage:local"
  | "timer:schedule"
  | "gateway:route"
  | "system:clipboard"
  | "system:config-assist";

export const PLUGIN_PERMISSION_LABELS: Record<PluginPermission, string> = {
  "pet:perform": "桌宠动效",
  "pet:observe": "状态感知",
  "overlay:render": "桌面浮层",
  "storage:local": "本地配置",
  "timer:schedule": "定时调度",
  "gateway:route": "本地网关/MCP",
  "system:clipboard": "剪贴板复制",
  "system:config-assist": "配置写入助手",
};

export type PluginCategory = "work" | "health" | "fun" | "dev" | "other";

export const PLUGIN_CATEGORY_LABELS: Record<PluginCategory, string> = {
  work: "职场效率",
  health: "健康养生",
  fun: "摸鱼解压",
  dev: "开发者",
  other: "其他",
};

export type PluginIconId =
  | "bot"
  | "clock"
  | "puzzle"
  | "sparkles"
  | "bell"
  | "terminal"
  | "music"
  | "water"
  | "food"
  | "pin"
  | "tomato"
  | "coin";

export type PluginSettingField =
  | {
      key: string;
      type: "toggle";
      label: string;
      description?: string;
      default: boolean;
    }
  | {
      key: string;
      type: "time";
      label: string;
      description?: string;
      default: string;
    }
  | {
      key: string;
      type: "number";
      label: string;
      description?: string;
      min: number;
      max: number;
      step?: number;
      unit?: string;
      default: number;
    }
  | {
      key: string;
      type: "slider";
      label: string;
      description?: string;
      min: number;
      max: number;
      step?: number;
      unit?: string;
      default: number;
    }
  | {
      key: string;
      type: "select";
      label: string;
      description?: string;
      options: readonly { value: string; label: string }[];
      default: string;
    }
  | {
      key: string;
      type: "text";
      label: string;
      description?: string;
      placeholder?: string;
      default: string;
    }
  | {
      key: string;
      type: "weekdays";
      label: string;
      description?: string;
      /** Day indices matching JS Date.getDay() (0 = Sun, 1 = Mon ... 6 = Sat) */
      default: readonly number[];
    };

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  category?: PluginCategory;
  tags?: readonly string[];
  homepage?: string;
  minAppVersion?: string;
  icon?: PluginIconId;
  defaultEnabled?: boolean;
  permissions: readonly PluginPermission[];
  settingsSchema?: readonly PluginSettingField[];
  entry?: string;
}

export interface PluginPackageBundle {
  format: "mofli-plugin-v1";
  manifest: PluginManifest;
  entryCode: string;
  packedAt?: string;
}

export type PluginTone = "neutral" | "active" | "warn" | "success" | "error";

export type OverlayStackItemStatus =
  | "thinking"
  | "working"
  | "tool"
  | "waiting"
  | "success"
  | "error"
  | "idle";

export interface OverlayStackItem {
  id: string;
  title: string;
  subtitle?: string;
  meta?: string;
  tag?: string;
  status: OverlayStackItemStatus;
  /** Optional progress ratio in 0..1 */
  progress?: number;
  actionLabel?: string;
  actionId?: string;
  secondaryActionLabel?: string;
  secondaryActionId?: string;
  dismissActionId?: string;
}

export type PluginOverlayCardInput =
  | {
      kind: "stack";
      priority?: number;
      header?: {
        title: string;
        subtitle?: string;
        badge?: string;
      };
      items: readonly OverlayStackItem[];
      overflowCount?: number;
    }
  | {
      kind: "countdown";
      priority?: number;
      title: string;
      countdownText: string;
      subtitle?: string;
      progress: number;
      phase: "ambient" | "warmup" | "sprint" | "final" | "celebrate";
      actionLabel?: string;
      actionId?: string;
      secondaryActionLabel?: string;
      secondaryActionId?: string;
      dismissActionId?: string;
    }
  | {
      kind: "pill";
      priority?: number;
      title: string;
      subtitle?: string;
      tone?: PluginTone;
      actionLabel?: string;
      actionId?: string;
      secondaryActionLabel?: string;
      secondaryActionId?: string;
      dismissActionId?: string;
    };

export type PluginOverlayCard = PluginOverlayCardInput & {
  pluginId: string;
  slotId: string;
  pluginIcon?: PluginIconId;
  updatedAt: number;
};

export interface InspectorActionButton {
  id: string;
  label: string;
  tone?: "default" | "primary" | "warn" | "danger";
  payload?: unknown;
  disabled?: boolean;
}

export type PluginInspectorSection =
  | {
      kind: "status";
      title?: string;
      items: readonly {
        label: string;
        value: string;
        tone?: PluginTone;
        copyValue?: string;
      }[];
    }
  | {
      kind: "actions";
      title?: string;
      description?: string;
      buttons: readonly InspectorActionButton[];
    }
  | {
      kind: "code";
      title: string;
      description?: string;
      code: string;
      copyLabel?: string;
      actionButtons?: readonly InspectorActionButton[];
    }
  | {
      kind: "list";
      title: string;
      emptyText?: string;
      items: readonly {
        id: string;
        title: string;
        subtitle?: string;
        meta?: string;
        badge?: string;
        tone?: PluginTone;
        actionLabel?: string;
        actionId?: string;
        payload?: unknown;
      }[];
    }
  | {
      kind: "form";
      title?: string;
      description?: string;
      submitLabel: string;
      actionId: string;
      fields: readonly {
        name: string;
        type: "text" | "time";
        placeholder?: string;
        defaultValue?: string;
        width?: "flex" | "short";
      }[];
    }
  | {
      kind: "notice";
      tone: "info" | "warn" | "success" | "error";
      text: string;
    };

export interface PluginPetSnapshot {
  kpm: number;
  sessionKeyCount: number;
  mode: string;
  privacyActive: boolean;
  propId: string;
}

export interface GatewayInfo {
  running: boolean;
  host: string;
  port: number;
  baseUrl: string;
  mcpUrl: string;
  error?: string;
}

export interface GatewayHttpRequest {
  requestId: string;
  pluginId: string;
  route: string;
  method: string;
  body: unknown;
  query: Record<string, string>;
}

export interface GatewayHttpResponse {
  status?: number;
  body: unknown;
}

export interface McpToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface GatewayMcpCallRequest {
  requestId: string;
  pluginId: string;
  toolName: string;
  arguments: Record<string, unknown>;
}

export interface GatewayMcpCallResponse {
  isError?: boolean;
  content: readonly { type: "text"; text: string }[];
}

export type GatewayRouteHandler = (
  req: GatewayHttpRequest,
) => GatewayHttpResponse | Promise<GatewayHttpResponse>;

export type McpToolHandler = (
  args: Record<string, unknown>,
) => GatewayMcpCallResponse | Promise<GatewayMcpCallResponse>;

export type ConfigAssistTarget = "claude-code" | "gemini-cli";

export interface ConfigAssistRequest {
  target: ConfigAssistTarget;
  action: "install" | "uninstall" | "status";
  endpointUrl: string;
}

export interface ConfigAssistResult {
  ok: boolean;
  installed: boolean;
  configPath: string;
  backupPath?: string;
  message: string;
}

export interface ExternalPluginRecord {
  id: string;
  dirPath: string;
  manifestJson: string;
  entryCode: string;
  error?: string;
}

export interface PluginQuickActionPrompt {
  placeholder: string;
  submitLabel?: string;
  presets?: readonly { label: string; value: string }[];
}

export interface PluginQuickAction {
  id: string;
  label: string;
  icon?: PluginIconId;
  badge?: string;
  tone?: PluginTone;
  priority?: number;
  prompt?: PluginQuickActionPrompt;
}

export interface PluginQuickActionItem extends PluginQuickAction {
  pluginId: string;
  pluginName: string;
}

export interface OverlayInteractionEvent {
  slotId: string;
  actionId: string;
  itemId?: string;
}

export interface PluginContext {
  readonly id: string;
  readonly manifest: PluginManifest;
  readonly isDesktop: boolean;

  pet: {
    react(
      intent: SemanticIntent,
      opts?: { duration?: number; priority?: number },
    ): void;
    emitCue(cue: CueSignal): void;
    impulse(signal: PhysicsImpulse): void;
    /** Trigger Mofli 0.6.0 active parabolic hop (crouch anticipation -> airborne stretch -> land squash). */
    hop(signal?: HopSignal): void;
    /** Drive Mofli 0.6.0 continuous active locomotion state (crouch/airborne/land/facing). */
    setLocomotion(signal: BodyLocomotionSignal | null): void;
    /** Set a Mofli 0.6.0 custom runtime signal (`custom.<name>`, e.g. `"energy"` for `signal-antenna`). */
    setSignal(name: string, value: number): void;
    /** Clear one custom runtime signal owned by this plugin (or all signals when `name` is omitted). */
    clearSignal(name?: string): void;
    setPropState(
      signal: PropStateSignal,
      opts?: { priority?: number },
    ): void;
    clearPropState(): void;
    playSequence(sequence: PetSequence): void;
    pulseTyping(opts?: {
      count?: number;
      intervalMs?: number;
      accent?: "normal" | "confirm";
    }): void;
    pushAccessory(attachmentId: string, ttlMs?: number): void;
    clearAccessory(attachmentId?: string): void;
    showToast(message: string): void;
  };

  overlay: {
    setCard(slotId: string, card: PluginOverlayCardInput | null): void;
    clearAll(): void;
  };

  config: {
    get<T extends Record<string, unknown>>(): T;
    update(patch: Record<string, unknown>): void;
    onChange(cb: (next: Record<string, unknown>) => void): () => void;
  };

  storage: {
    get<T>(key: string, fallback: T): T;
    set(key: string, value: unknown): void;
  };

  ui: {
    setInspectorSections(sections: readonly PluginInspectorSection[]): void;
    onAction(
      handler: (actionId: string, payload?: unknown) => void | Promise<void>,
    ): () => void;
    setSummary(badgeText: string | null, tone?: PluginTone): void;
    setQuickActions(actions: readonly PluginQuickAction[]): void;
  };

  gateway: {
    getInfo(): Promise<GatewayInfo>;
    registerHttpRoute(route: string, handler: GatewayRouteHandler): () => void;
    registerMcpTool(spec: McpToolSpec, handler: McpToolHandler): () => void;
  };

  timer: {
    setInterval(fn: () => void, ms: number): () => void;
    setTimeout(fn: () => void, ms: number): () => void;
  };

  events: {
    onPetSnapshot(cb: (snap: PluginPetSnapshot) => void): () => void;
    onOverlayInteraction(
      cb: (ev: OverlayInteractionEvent) => void,
    ): () => void;
  };

  system: {
    copyText(text: string): Promise<void>;
    applyConfigAssist(req: ConfigAssistRequest): Promise<ConfigAssistResult>;
  };
}

export interface MofliPluginModule {
  manifest?: PluginManifest;
  activate(ctx: PluginContext): void | Promise<void>;
  deactivate?(): void | Promise<void>;
}

export interface BuiltinPluginDefinition {
  manifest: PluginManifest;
  createModule(): MofliPluginModule;
}

export interface PluginRuntimeItem {
  id: string;
  source: "builtin" | "external" | "override";
  bundledVersion?: string;
  manifest: PluginManifest;
  enabled: boolean;
  active: boolean;
  summaryBadge: string | null;
  summaryTone: PluginTone;
  error: string | null;
  config: Record<string, unknown>;
  inspectorSections: readonly PluginInspectorSection[];
  dirPath?: string;
}

export interface PluginManagerSnapshot {
  plugins: readonly PluginRuntimeItem[];
  gateway: GatewayInfo;
  pluginsDir: string | null;
  isDesktop: boolean;
  updatedAt: number;
}

export type PluginIpcCommand =
  | { type: "request-snapshot" }
  | { type: "set-enabled"; pluginId: string; enabled: boolean }
  | {
      type: "update-config";
      pluginId: string;
      patch: Record<string, unknown>;
    }
  | {
      type: "invoke-action";
      pluginId: string;
      actionId: string;
      payload?: unknown;
    }
  | { type: "rescan-external" }
  | { type: "reload-external"; pluginId: string }
  | { type: "remove-external"; pluginId: string }
  | { type: "install-package"; bundleJson: string }
  | { type: "open-plugins-dir" };
