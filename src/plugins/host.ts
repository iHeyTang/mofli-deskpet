import type {
  BodyLocomotionSignal,
  CueSignal,
  HopSignal,
  PetSequence,
  PhysicsImpulse,
  PropStateSignal,
  SemanticIntent,
} from "@mofli/core";
import type { DeskPetController } from "../pet/controller.js";
import type {
  BuiltinPluginDefinition,
  ConfigAssistRequest,
  ConfigAssistResult,
  ExternalPluginRecord,
  GatewayHttpRequest,
  GatewayHttpResponse,
  GatewayInfo,
  GatewayMcpCallRequest,
  GatewayMcpCallResponse,
  GatewayRouteHandler,
  McpToolHandler,
  McpToolSpec,
  MofliPluginModule,
  OverlayInteractionEvent,
  PluginCategory,
  PluginContext,
  PluginInspectorSection,
  PluginIpcCommand,
  PluginManagerSnapshot,
  PluginManifest,
  PluginOverlayCard,
  PluginOverlayCardInput,
  PluginPackageBundle,
  PluginPermission,
  PluginPetSnapshot,
  PluginQuickAction,
  PluginQuickActionItem,
  PluginRuntimeItem,
  PluginSettingField,
  PluginTone,
} from "./types.js";

const ENABLED_STORAGE_KEY = "mofli.deskpet.plugins.enabled.v1";
const CONFIG_STORAGE_KEY = "mofli.deskpet.plugins.config.v1";
const KV_STORAGE_PREFIX = "mofli.deskpet.plugins.kv.v1.";

const VALID_PERMISSIONS = new Set<PluginPermission>([
  "pet:perform",
  "pet:observe",
  "overlay:render",
  "storage:local",
  "timer:schedule",
  "gateway:route",
  "system:clipboard",
  "system:config-assist",
]);

const VALID_CATEGORIES = new Set<PluginCategory>([
  "work",
  "health",
  "fun",
  "dev",
  "other",
]);

export interface PluginHostBridge {
  readonly isTauri: boolean;
  getGatewayInfo(): Promise<GatewayInfo>;
  syncGatewayRegistry(
    routes: readonly { pluginId: string; route: string }[],
    mcpTools: readonly { pluginId: string; spec: McpToolSpec }[],
  ): Promise<GatewayInfo>;
  onGatewayHttpRequest(cb: (req: GatewayHttpRequest) => void): () => void;
  respondGatewayHttp(requestId: string, response: GatewayHttpResponse): Promise<void>;
  onGatewayMcpCall(cb: (req: GatewayMcpCallRequest) => void): () => void;
  respondGatewayMcp(
    requestId: string,
    response: GatewayMcpCallResponse,
  ): Promise<void>;
  listExternalPlugins(): Promise<{
    pluginsDir: string | null;
    records: ExternalPluginRecord[];
  }>;
  installExternalPlugin(
    manifestJson: string,
    entryCode: string,
  ): Promise<{ id: string; dirPath: string }>;
  removeExternalPlugin(pluginId: string): Promise<void>;
  openPluginsDir(): Promise<void>;
  applyConfigAssist(req: ConfigAssistRequest): Promise<ConfigAssistResult>;
  syncPluginSnapshot(snapshot: PluginManagerSnapshot): Promise<void>;
}

interface PluginEntry {
  id: string;
  source: "builtin" | "external" | "override";
  bundledDef?: BuiltinPluginDefinition;
  manifest: PluginManifest;
  dirPath?: string;
  externalCode?: string;
  builtinFactory?: () => MofliPluginModule;
  enabled: boolean;
  active: boolean;
  module: MofliPluginModule | null;
  summaryBadge: string | null;
  summaryTone: PluginTone;
  error: string | null;
  config: Record<string, unknown>;
  inspectorSections: readonly PluginInspectorSection[];
  quickActions: readonly PluginQuickAction[];
  quickActionsSig: string;
  disposables: Set<() => void>;
  configListeners: Set<(next: Record<string, unknown>) => void>;
  actionHandlers: Set<
    (actionId: string, payload?: unknown) => void | Promise<void>
  >;
  petSnapshotListeners: Set<(snap: PluginPetSnapshot) => void>;
  overlayListeners: Set<(ev: OverlayInteractionEvent) => void>;
  overlayCards: Map<string, PluginOverlayCard>;
}

function loadJsonMap<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, T>;
  } catch {
    return {};
  }
}

function saveJsonMap(key: string, value: Record<string, unknown>) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues
  }
}

function defaultConfigFromSchema(
  schema: readonly PluginSettingField[] | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!schema) return out;
  for (const field of schema) {
    out[field.key] = structuredClone(field.default);
  }
  return out;
}

function sanitizeConfigWithSchema(
  raw: Record<string, unknown> | undefined,
  schema: readonly PluginSettingField[] | undefined,
): Record<string, unknown> {
  const base = defaultConfigFromSchema(schema);
  if (!raw || typeof raw !== "object") return base;
  if (!schema || schema.length === 0) {
    return { ...raw };
  }

  for (const field of schema) {
    const incoming = raw[field.key];
    if (incoming === undefined) continue;
    if (field.type === "toggle" && typeof incoming === "boolean") {
      base[field.key] = incoming;
    } else if (field.type === "time" && typeof incoming === "string") {
      if (/^\d{2}:\d{2}$/.test(incoming.trim())) {
        base[field.key] = incoming.trim();
      }
    } else if (
      (field.type === "number" || field.type === "slider") &&
      typeof incoming === "number" &&
      Number.isFinite(incoming)
    ) {
      base[field.key] = Math.max(field.min, Math.min(field.max, incoming));
    } else if (field.type === "select" && typeof incoming === "string") {
      if (field.options.some((o) => o.value === incoming)) {
        base[field.key] = incoming;
      }
    } else if (field.type === "text" && typeof incoming === "string") {
      base[field.key] = incoming;
    } else if (field.type === "weekdays" && Array.isArray(incoming)) {
      const cleaned = Array.from(
        new Set(
          incoming
            .map((d) => Number(d))
            .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
        ),
      ).sort((a, b) => a - b);
      base[field.key] = cleaned;
    }
  }
  return base;
}

function parseExternalManifest(
  record: ExternalPluginRecord,
): { manifest: PluginManifest } | { error: string } {
  if (record.error) return { error: record.error };
  try {
    const raw = JSON.parse(record.manifestJson) as Partial<PluginManifest>;
    if (!raw || typeof raw !== "object") {
      return { error: "manifest.json 必须是 JSON 对象" };
    }
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    if (!/^[a-z0-9][a-z0-9._-]{1,62}$/i.test(id)) {
      return { error: "manifest.id 格式无效（仅支持字母、数字、点、横线与下划线）" };
    }
    const name =
      typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : id;
    const version =
      typeof raw.version === "string" && raw.version.trim()
        ? raw.version.trim()
        : "0.1.0";
    const description =
      typeof raw.description === "string" ? raw.description.trim() : "";
    const author =
      typeof raw.author === "string" && raw.author.trim()
        ? raw.author.trim()
        : "第三方开发者";
    const permissions = Array.isArray(raw.permissions)
      ? raw.permissions.filter((p): p is PluginPermission =>
          VALID_PERMISSIONS.has(p as PluginPermission),
        )
      : [];
    const settingsSchema = Array.isArray(raw.settingsSchema)
      ? (raw.settingsSchema as PluginSettingField[])
      : undefined;

    const category: PluginCategory =
      typeof raw.category === "string" &&
      VALID_CATEGORIES.has(raw.category as PluginCategory)
        ? (raw.category as PluginCategory)
        : "other";
    const tags = Array.isArray(raw.tags)
      ? raw.tags.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
      : undefined;

    return {
      manifest: {
        id,
        name,
        version,
        description,
        author,
        category,
        tags,
        homepage: typeof raw.homepage === "string" ? raw.homepage : undefined,
        minAppVersion:
          typeof raw.minAppVersion === "string" ? raw.minAppVersion : undefined,
        icon: raw.icon ?? "puzzle",
        defaultEnabled: false,
        permissions,
        settingsSchema,
        entry: typeof raw.entry === "string" ? raw.entry : "index.mjs",
      },
    };
  } catch (err) {
    return {
      error: `解析 manifest.json 失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

async function importExternalEsmModule(
  code: string,
): Promise<MofliPluginModule> {
  const blob = new Blob([code], { type: "text/javascript" });
  const blobUrl = URL.createObjectURL(blob);
  try {
    const mod = (await import(/* @vite-ignore */ blobUrl)) as {
      default?: MofliPluginModule;
      activate?: MofliPluginModule["activate"];
      deactivate?: MofliPluginModule["deactivate"];
      manifest?: PluginManifest;
    };
    const resolved =
      mod.default && typeof mod.default.activate === "function"
        ? mod.default
        : typeof mod.activate === "function"
          ? {
              manifest: mod.manifest,
              activate: mod.activate,
              deactivate: mod.deactivate,
            }
          : null;
    if (!resolved) {
      throw new Error("外部插件入口模块未导出 activate(ctx) 函数");
    }
    return resolved;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

export interface PluginManagerCallbacks {
  onOverlayChange?: (cards: readonly PluginOverlayCard[]) => void;
  onQuickActionsChange?: (actions: readonly PluginQuickActionItem[]) => void;
  onSnapshotChange?: (snapshot: PluginManagerSnapshot) => void;
  onToast?: (message: string) => void;
}

/**
 * Single-authority Mofli Deskpet Plugin Host running inside the primary pet window ("main")
 * or Browser Playground. Manages builtin + local external plugins with explicit permissions,
 * auto-disposed resources, arbitrated pet control, declarative overlays, and local gateway routing.
 */
export class PluginManager {
  private controller: DeskPetController;
  private bridge: PluginHostBridge;
  private callbacks: PluginManagerCallbacks;

  private builtinDefs = new Map<string, BuiltinPluginDefinition>();
  private entries = new Map<string, PluginEntry>();
  private enabledMap: Record<string, boolean> = loadJsonMap<boolean>(
    ENABLED_STORAGE_KEY,
  );
  private configMap: Record<string, Record<string, unknown>> = loadJsonMap<
    Record<string, unknown>
  >(CONFIG_STORAGE_KEY);

  private httpRoutes = new Map<
    string,
    { pluginId: string; route: string; handler: GatewayRouteHandler }
  >();
  private mcpTools = new Map<
    string,
    { pluginId: string; spec: McpToolSpec; handler: McpToolHandler }
  >();

  private gatewayInfo: GatewayInfo = {
    running: false,
    host: "127.0.0.1",
    port: 27520,
    baseUrl: "http://127.0.0.1:27520",
    mcpUrl: "http://127.0.0.1:27520/mcp",
  };
  private pluginsDir: string | null = null;
  private gatewaySyncTimer: number | null = null;
  private snapshotTimer: number | null = null;
  private unlistenGatewayHttp: (() => void) | null = null;
  private unlistenGatewayMcp: (() => void) | null = null;
  private destroyed = false;

  constructor(
    controller: DeskPetController,
    bridge: PluginHostBridge,
    callbacks: PluginManagerCallbacks = {},
  ) {
    this.controller = controller;
    this.bridge = bridge;
    this.callbacks = callbacks;

    this.unlistenGatewayHttp = this.bridge.onGatewayHttpRequest((req) => {
      void this.dispatchGatewayHttp(req);
    });
    this.unlistenGatewayMcp = this.bridge.onGatewayMcpCall((req) => {
      void this.dispatchGatewayMcp(req);
    });
  }

  async init(builtins: readonly BuiltinPluginDefinition[]): Promise<void> {
    for (const def of builtins) {
      this.registerBuiltin(def);
    }

    await this.scanExternalPlugins(false);

    // Activate all enabled plugins cleanly
    for (const entry of this.entries.values()) {
      if (entry.enabled && !entry.error) {
        await this.activatePlugin(entry.id);
      }
    }

    this.scheduleGatewaySync();
    this.emitQuickActions();
    this.emitSnapshotNow();
  }

  private registerBuiltin(def: BuiltinPluginDefinition) {
    const id = def.manifest.id;
    this.builtinDefs.set(id, def);
    const enabled =
      id in this.enabledMap
        ? Boolean(this.enabledMap[id])
        : Boolean(def.manifest.defaultEnabled);
    const config = sanitizeConfigWithSchema(
      this.configMap[id],
      def.manifest.settingsSchema,
    );
    this.entries.set(id, {
      id,
      source: "builtin",
      bundledDef: def,
      manifest: def.manifest,
      builtinFactory: def.createModule,
      enabled,
      active: false,
      module: null,
      summaryBadge: null,
      summaryTone: "neutral",
      error: null,
      config,
      inspectorSections: [],
      quickActions: [],
      quickActionsSig: "",
      disposables: new Set(),
      configListeners: new Set(),
      actionHandlers: new Set(),
      petSnapshotListeners: new Set(),
      overlayListeners: new Set(),
      overlayCards: new Map(),
    });
  }

  async scanExternalPlugins(activateNewEnabled = true): Promise<void> {
    try {
      const { pluginsDir, records } = await this.bridge.listExternalPlugins();
      this.pluginsDir = pluginsDir;

      const seenExternalIds = new Set<string>();
      for (const record of records) {
        const parsed = parseExternalManifest(record);
        if ("error" in parsed) {
          const fallbackId = record.id || `invalid-${seenExternalIds.size + 1}`;
          seenExternalIds.add(fallbackId);
          const existing = this.entries.get(fallbackId);
          if (existing?.active) {
            await this.deactivatePlugin(fallbackId);
          }
          this.entries.set(fallbackId, {
            id: fallbackId,
            source: "external",
            bundledDef: this.builtinDefs.get(fallbackId),
            manifest: {
              id: fallbackId,
              name: fallbackId,
              version: "0.0.0",
              description: "插件清单解析失败，请检查 manifest.json",
              author: "本地目录",
              category: "other",
              icon: "puzzle",
              permissions: [],
            },
            dirPath: record.dirPath,
            enabled: false,
            active: false,
            module: null,
            summaryBadge: "配置异常",
            summaryTone: "error",
            error: parsed.error,
            config: {},
            inspectorSections: [],
            quickActions: [],
            quickActionsSig: "",
            disposables: new Set(),
            configListeners: new Set(),
            actionHandlers: new Set(),
            petSnapshotListeners: new Set(),
            overlayListeners: new Set(),
            overlayCards: new Map(),
          });
          continue;
        }

        const { manifest } = parsed;
        const bundledDef = this.builtinDefs.get(manifest.id);
        seenExternalIds.add(manifest.id);

        const prev = this.entries.get(manifest.id);
        const wasActive = prev?.active ?? false;
        if (wasActive) {
          await this.deactivatePlugin(manifest.id);
        }

        const enabled =
          manifest.id in this.enabledMap
            ? Boolean(this.enabledMap[manifest.id])
            : bundledDef
              ? Boolean(bundledDef.manifest.defaultEnabled)
              : false;
        const config = sanitizeConfigWithSchema(
          this.configMap[manifest.id],
          manifest.settingsSchema,
        );

        this.entries.set(manifest.id, {
          id: manifest.id,
          source: bundledDef ? "override" : "external",
          bundledDef,
          manifest,
          dirPath: record.dirPath,
          externalCode: record.entryCode,
          enabled,
          active: false,
          module: null,
          summaryBadge: null,
          summaryTone: "neutral",
          error: null,
          config,
          inspectorSections: [],
          quickActions: [],
          quickActionsSig: "",
          disposables: new Set(),
          configListeners: new Set(),
          actionHandlers: new Set(),
          petSnapshotListeners: new Set(),
          overlayListeners: new Set(),
          overlayCards: new Map(),
        });

        if (activateNewEnabled && enabled) {
          await this.activatePlugin(manifest.id);
        }
      }

      // Restore bundled version if an external override was removed; otherwise delete external entry
      for (const [id, entry] of Array.from(this.entries.entries())) {
        if (
          (entry.source === "external" || entry.source === "override") &&
          !seenExternalIds.has(id)
        ) {
          await this.deactivatePlugin(id);
          const bundled = this.builtinDefs.get(id);
          if (bundled) {
            this.registerBuiltin(bundled);
            if (activateNewEnabled && this.entries.get(id)?.enabled) {
              await this.activatePlugin(id);
            }
          } else {
            this.entries.delete(id);
          }
        }
      }
      this.scheduleSnapshotEmit();
    } catch (err) {
      console.warn("Failed to scan external plugins:", err);
    }
  }

  private assertPermission(entry: PluginEntry, perm: PluginPermission) {
    if (!entry.manifest.permissions.includes(perm)) {
      throw new Error(
        `插件「${entry.manifest.name}」未在 manifest.permissions 中声明「${perm}」权限`,
      );
    }
  }

  private buildPluginContext(entry: PluginEntry): PluginContext {
    const id = entry.id;
    const ensure = (perm: PluginPermission) => this.assertPermission(entry, perm);

    return {
      id,
      manifest: entry.manifest,
      isDesktop: this.bridge.isTauri,

      pet: {
        react: (
          intent: SemanticIntent,
          opts?: { duration?: number; priority?: number },
        ) => {
          ensure("pet:perform");
          if (!entry.active) return;
          this.controller.pluginReact(
            id,
            intent,
            opts?.duration ?? 2.4,
            opts?.priority ?? 40,
          );
        },
        emitCue: (cue: CueSignal) => {
          ensure("pet:perform");
          if (!entry.active) return;
          this.controller.pluginEmitCue(id, cue);
        },
        impulse: (signal: PhysicsImpulse) => {
          ensure("pet:perform");
          if (!entry.active) return;
          this.controller.pluginImpulse(id, signal);
        },
        hop: (signal?: HopSignal) => {
          ensure("pet:perform");
          if (!entry.active) return;
          this.controller.pluginHop(id, signal);
        },
        setLocomotion: (signal: BodyLocomotionSignal | null) => {
          ensure("pet:perform");
          if (!entry.active) return;
          this.controller.pluginSetLocomotion(id, signal);
        },
        setSignal: (name: string, value: number) => {
          ensure("pet:perform");
          if (!entry.active) return;
          this.controller.pluginSetSignal(id, name, value);
        },
        clearSignal: (name?: string) => {
          ensure("pet:perform");
          this.controller.pluginClearSignal(id, name);
        },
        setPropState: (
          signal: PropStateSignal,
          opts?: { priority?: number },
        ) => {
          ensure("pet:perform");
          if (!entry.active) return;
          this.controller.pluginSetPropState(id, signal, opts?.priority ?? 40);
        },
        clearPropState: () => {
          ensure("pet:perform");
          this.controller.pluginClearPropState(id);
        },
        playSequence: (sequence: PetSequence) => {
          ensure("pet:perform");
          if (!entry.active) return;
          this.controller.pluginPlaySequence(id, sequence);
        },
        pulseTyping: (opts) => {
          ensure("pet:perform");
          if (!entry.active) return;
          this.controller.pluginPulseTyping(id, opts);
        },
        pushAccessory: (attachmentId: string, ttlMs?: number) => {
          ensure("pet:perform");
          if (!entry.active) return;
          this.controller.pluginPushAccessory(id, attachmentId, ttlMs);
        },
        clearAccessory: (attachmentId?: string) => {
          ensure("pet:perform");
          this.controller.pluginClearAccessory(id, attachmentId);
        },
        showToast: (message: string) => {
          ensure("pet:perform");
          if (!entry.active) return;
          this.callbacks.onToast?.(message);
        },
      },

      overlay: {
        setCard: (slotId: string, card: PluginOverlayCardInput | null) => {
          ensure("overlay:render");
          if (!entry.active && card !== null) return;
          const cleanSlot = slotId.trim() || "default";
          if (!card) {
            if (entry.overlayCards.delete(cleanSlot)) {
              this.emitOverlayCards();
            }
            return;
          }
          entry.overlayCards.set(cleanSlot, {
            ...card,
            pluginId: id,
            slotId: cleanSlot,
            pluginIcon: entry.manifest.icon,
            updatedAt: Date.now(),
          });
          this.emitOverlayCards();
        },
        clearAll: () => {
          ensure("overlay:render");
          if (entry.overlayCards.size > 0) {
            entry.overlayCards.clear();
            this.emitOverlayCards();
          }
        },
      },

      config: {
        get: <T extends Record<string, unknown>>(): T =>
          structuredClone(entry.config) as T,
        update: (patch: Record<string, unknown>) => {
          this.updatePluginConfig(id, patch);
        },
        onChange: (cb) => {
          entry.configListeners.add(cb);
          const dispose = () => {
            entry.configListeners.delete(cb);
          };
          entry.disposables.add(dispose);
          return dispose;
        },
      },

      storage: {
        get: <T>(key: string, fallback: T): T => {
          ensure("storage:local");
          try {
            const raw = localStorage.getItem(`${KV_STORAGE_PREFIX}${id}.${key}`);
            return raw === null ? fallback : (JSON.parse(raw) as T);
          } catch {
            return fallback;
          }
        },
        set: (key: string, value: unknown) => {
          ensure("storage:local");
          try {
            localStorage.setItem(
              `${KV_STORAGE_PREFIX}${id}.${key}`,
              JSON.stringify(value),
            );
          } catch {
            // Ignore quota issues
          }
        },
      },

      ui: {
        setInspectorSections: (sections) => {
          entry.inspectorSections = structuredClone(sections);
          this.scheduleSnapshotEmit();
        },
        onAction: (handler) => {
          entry.actionHandlers.add(handler);
          const dispose = () => {
            entry.actionHandlers.delete(handler);
          };
          entry.disposables.add(dispose);
          return dispose;
        },
        setSummary: (badgeText, tone = "neutral") => {
          if (entry.summaryBadge === badgeText && entry.summaryTone === tone) {
            return;
          }
          entry.summaryBadge = badgeText;
          entry.summaryTone = tone;
          this.scheduleSnapshotEmit();
        },
        setQuickActions: (actions) => {
          const clean = Array.isArray(actions) ? structuredClone(actions) : [];
          const sig = JSON.stringify(clean);
          if (sig === entry.quickActionsSig) return;
          entry.quickActions = clean;
          entry.quickActionsSig = sig;
          this.emitQuickActions();
        },
      },

      gateway: {
        getInfo: async () => {
          ensure("gateway:route");
          if (this.bridge.isTauri) {
            try {
              this.gatewayInfo = await this.bridge.getGatewayInfo();
            } catch {
              // Keep cached info
            }
          }
          return structuredClone(this.gatewayInfo);
        },
        registerHttpRoute: (route: string, handler: GatewayRouteHandler) => {
          ensure("gateway:route");
          const cleanRoute = route.replace(/^\/+/, "").trim();
          const key = `${id}:${cleanRoute}`;
          this.httpRoutes.set(key, {
            pluginId: id,
            route: cleanRoute,
            handler,
          });
          this.scheduleGatewaySync();
          const dispose = () => {
            if (this.httpRoutes.delete(key)) {
              this.scheduleGatewaySync();
            }
          };
          entry.disposables.add(dispose);
          return dispose;
        },
        registerMcpTool: (spec: McpToolSpec, handler: McpToolHandler) => {
          ensure("gateway:route");
          const toolName = spec.name.trim();
          this.mcpTools.set(toolName, {
            pluginId: id,
            spec: { ...spec, name: toolName },
            handler,
          });
          this.scheduleGatewaySync();
          const dispose = () => {
            const cur = this.mcpTools.get(toolName);
            if (cur && cur.pluginId === id) {
              this.mcpTools.delete(toolName);
              this.scheduleGatewaySync();
            }
          };
          entry.disposables.add(dispose);
          return dispose;
        },
      },

      timer: {
        setInterval: (fn: () => void, ms: number) => {
          ensure("timer:schedule");
          const clampedMs = Math.max(100, Math.round(ms));
          const timerId = window.setInterval(() => {
            if (!entry.active) return;
            try {
              fn();
            } catch (err) {
              console.error(`[plugin:${id}] interval error:`, err);
            }
          }, clampedMs);
          const dispose = () => window.clearInterval(timerId);
          entry.disposables.add(dispose);
          return dispose;
        },
        setTimeout: (fn: () => void, ms: number) => {
          ensure("timer:schedule");
          const clampedMs = Math.max(0, Math.round(ms));
          const timerId = window.setTimeout(() => {
            entry.disposables.delete(dispose);
            if (!entry.active) return;
            try {
              fn();
            } catch (err) {
              console.error(`[plugin:${id}] timeout error:`, err);
            }
          }, clampedMs);
          const dispose = () => window.clearTimeout(timerId);
          entry.disposables.add(dispose);
          return dispose;
        },
      },

      events: {
        onPetSnapshot: (cb) => {
          ensure("pet:observe");
          entry.petSnapshotListeners.add(cb);
          const dispose = () => {
            entry.petSnapshotListeners.delete(cb);
          };
          entry.disposables.add(dispose);
          return dispose;
        },
        onOverlayInteraction: (cb) => {
          ensure("overlay:render");
          entry.overlayListeners.add(cb);
          const dispose = () => {
            entry.overlayListeners.delete(cb);
          };
          entry.disposables.add(dispose);
          return dispose;
        },
      },

      system: {
        copyText: async (text: string) => {
          ensure("system:clipboard");
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
          } else {
            const ta = document.createElement("textarea");
            ta.value = text;
            ta.style.cssText = "position:fixed;opacity:0;pointer-events:none;";
            document.body.append(ta);
            ta.select();
            document.execCommand("copy");
            ta.remove();
          }
        },
        applyConfigAssist: async (req: ConfigAssistRequest) => {
          ensure("system:config-assist");
          return this.bridge.applyConfigAssist(req);
        },
      },
    };
  }

  async activatePlugin(pluginId: string): Promise<void> {
    const entry = this.entries.get(pluginId);
    if (!entry || entry.active) return;

    entry.error = null;
    try {
      let mod: MofliPluginModule;
      if (entry.source === "builtin" && entry.builtinFactory) {
        mod = entry.builtinFactory();
      } else if (
        (entry.source === "external" || entry.source === "override") &&
        entry.externalCode
      ) {
        mod = await importExternalEsmModule(entry.externalCode);
      } else {
        throw new Error("插件模块入口缺失");
      }

      entry.module = mod;
      entry.active = true;
      const ctx = this.buildPluginContext(entry);
      await mod.activate(ctx);
      this.scheduleGatewaySync();
      this.scheduleSnapshotEmit();
    } catch (err) {
      entry.error = err instanceof Error ? err.message : String(err);
      entry.summaryBadge = "启动失败";
      entry.summaryTone = "error";
      await this.deactivatePlugin(pluginId, true);
    }
  }

  async deactivatePlugin(pluginId: string, keepError = false): Promise<void> {
    const entry = this.entries.get(pluginId);
    if (!entry) return;

    const wasActive = entry.active;
    entry.active = false;

    if (wasActive && entry.module?.deactivate) {
      try {
        await entry.module.deactivate();
      } catch (err) {
        console.warn(`[plugin:${pluginId}] deactivate error:`, err);
      }
    }
    entry.module = null;

    for (const dispose of Array.from(entry.disposables)) {
      try {
        dispose();
      } catch {
        // Ignore cleanup errors
      }
    }
    entry.disposables.clear();
    entry.configListeners.clear();
    entry.actionHandlers.clear();
    entry.petSnapshotListeners.clear();
    entry.overlayListeners.clear();

    if (entry.overlayCards.size > 0) {
      entry.overlayCards.clear();
      this.emitOverlayCards();
    }
    if (entry.quickActions.length > 0) {
      entry.quickActions = [];
      entry.quickActionsSig = "";
      this.emitQuickActions();
    }

    // Release any routes/tools owned by this plugin as a safety net
    let gatewayDirty = false;
    for (const [k, r] of Array.from(this.httpRoutes.entries())) {
      if (r.pluginId === pluginId) {
        this.httpRoutes.delete(k);
        gatewayDirty = true;
      }
    }
    for (const [k, t] of Array.from(this.mcpTools.entries())) {
      if (t.pluginId === pluginId) {
        this.mcpTools.delete(k);
        gatewayDirty = true;
      }
    }
    if (gatewayDirty) {
      this.scheduleGatewaySync();
    }

    this.controller.releasePluginLeases(pluginId);

    if (!keepError) {
      entry.error = null;
      entry.summaryBadge = null;
      entry.summaryTone = "neutral";
      entry.inspectorSections = [];
    }
    this.scheduleSnapshotEmit();
  }

  async setPluginEnabled(pluginId: string, enabled: boolean): Promise<void> {
    const entry = this.entries.get(pluginId);
    if (!entry) return;
    entry.enabled = enabled;
    this.enabledMap[pluginId] = enabled;
    saveJsonMap(ENABLED_STORAGE_KEY, this.enabledMap);

    if (enabled) {
      await this.activatePlugin(pluginId);
    } else {
      await this.deactivatePlugin(pluginId);
    }
    this.emitSnapshotNow();
  }

  updatePluginConfig(pluginId: string, patch: Record<string, unknown>) {
    const entry = this.entries.get(pluginId);
    if (!entry) return;
    const merged = sanitizeConfigWithSchema(
      { ...entry.config, ...patch },
      entry.manifest.settingsSchema,
    );
    entry.config = merged;
    this.configMap[pluginId] = merged;
    saveJsonMap(CONFIG_STORAGE_KEY, this.configMap);

    if (entry.active) {
      const snapshot = structuredClone(merged);
      for (const listener of entry.configListeners) {
        try {
          listener(snapshot);
        } catch (err) {
          console.error(`[plugin:${pluginId}] config listener error:`, err);
        }
      }
    }
    this.scheduleSnapshotEmit();
  }

  async invokePluginAction(
    pluginId: string,
    actionId: string,
    payload?: unknown,
  ): Promise<void> {
    const entry = this.entries.get(pluginId);
    if (!entry || !entry.active) return;
    for (const handler of Array.from(entry.actionHandlers)) {
      try {
        await handler(actionId, payload);
      } catch (err) {
        console.error(`[plugin:${pluginId}] action "${actionId}" failed:`, err);
        this.callbacks.onToast?.(
          `操作失败：${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  handleOverlayInteraction(
    pluginId: string,
    slotId: string,
    actionId: string,
    itemId?: string,
  ) {
    const entry = this.entries.get(pluginId);
    if (!entry || !entry.active) return;
    const ev: OverlayInteractionEvent = { slotId, actionId, itemId };
    for (const listener of Array.from(entry.overlayListeners)) {
      try {
        listener(ev);
      } catch (err) {
        console.error(`[plugin:${pluginId}] overlay interaction error:`, err);
      }
    }
  }

  notifyPetSnapshot(snap: PluginPetSnapshot) {
    for (const entry of this.entries.values()) {
      if (!entry.active || entry.petSnapshotListeners.size === 0) continue;
      for (const cb of entry.petSnapshotListeners) {
        try {
          cb(snap);
        } catch {
          // Isolate plugin snapshot listeners
        }
      }
    }
  }

  async handleIpcCommand(cmd: PluginIpcCommand): Promise<void> {
    if (cmd.type === "request-snapshot") {
      this.emitSnapshotNow();
      return;
    }
    if (cmd.type === "set-enabled") {
      await this.setPluginEnabled(cmd.pluginId, cmd.enabled);
      return;
    }
    if (cmd.type === "update-config") {
      this.updatePluginConfig(cmd.pluginId, cmd.patch);
      return;
    }
    if (cmd.type === "invoke-action") {
      await this.invokePluginAction(cmd.pluginId, cmd.actionId, cmd.payload);
      return;
    }
    if (cmd.type === "rescan-external") {
      await this.scanExternalPlugins(true);
      this.emitSnapshotNow();
      return;
    }
    if (cmd.type === "reload-external") {
      await this.scanExternalPlugins(true);
      this.emitSnapshotNow();
      return;
    }
    if (cmd.type === "remove-external") {
      const entry = this.entries.get(cmd.pluginId);
      if (entry && (entry.source === "external" || entry.source === "override")) {
        await this.deactivatePlugin(cmd.pluginId);
        await this.bridge.removeExternalPlugin(cmd.pluginId);
        const bundled = this.builtinDefs.get(cmd.pluginId);
        if (bundled) {
          this.registerBuiltin(bundled);
          if (this.entries.get(cmd.pluginId)?.enabled) {
            await this.activatePlugin(cmd.pluginId);
          }
          this.callbacks.onToast?.(`已还原内置版本「${bundled.manifest.name}」`);
        } else {
          this.entries.delete(cmd.pluginId);
          delete this.enabledMap[cmd.pluginId];
          saveJsonMap(ENABLED_STORAGE_KEY, this.enabledMap);
        }
        this.emitSnapshotNow();
      }
      return;
    }
    if (cmd.type === "install-package") {
      await this.installPackageBundle(cmd.bundleJson);
      return;
    }
    if (cmd.type === "open-plugins-dir") {
      await this.bridge.openPluginsDir();
    }
  }

  async installPackageBundle(
    bundleJson: string,
    options?: { rethrow?: boolean },
  ): Promise<void> {
    try {
      const parsed = JSON.parse(bundleJson) as Partial<PluginPackageBundle>;
      if (
        !parsed ||
        parsed.format !== "mofli-plugin-v1" ||
        !parsed.manifest ||
        typeof parsed.entryCode !== "string"
      ) {
        throw new Error(
          "无效的插件发布包格式（需要 .mofli-plugin.json 且 format 为 mofli-plugin-v1）",
        );
      }
      const manifestJson = JSON.stringify(parsed.manifest, null, 2);
      const installed = await this.bridge.installExternalPlugin(
        manifestJson,
        parsed.entryCode,
      );
      this.enabledMap[installed.id] = true;
      saveJsonMap(ENABLED_STORAGE_KEY, this.enabledMap);
      await this.scanExternalPlugins(true);
      this.emitSnapshotNow();
      this.callbacks.onToast?.(
        `已安装插件「${parsed.manifest.name || installed.id}」v${parsed.manifest.version || "1.0.0"}`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.callbacks.onToast?.(`导入插件包失败：${message}`);
      if (options?.rethrow) throw err;
    }
  }

  getOverlayCards(): PluginOverlayCard[] {
    const all: PluginOverlayCard[] = [];
    for (const entry of this.entries.values()) {
      if (!entry.active) continue;
      for (const card of entry.overlayCards.values()) {
        all.push(card);
      }
    }
    all.sort((a, b) => {
      const pa = a.priority ?? 50;
      const pb = b.priority ?? 50;
      if (pa !== pb) return pb - pa;
      return b.updatedAt - a.updatedAt;
    });
    return all;
  }

  private emitOverlayCards() {
    this.callbacks.onOverlayChange?.(this.getOverlayCards());
  }

  getQuickActions(): PluginQuickActionItem[] {
    const out: PluginQuickActionItem[] = [];
    for (const entry of this.entries.values()) {
      if (!entry.active || entry.quickActions.length === 0) continue;
      for (const act of entry.quickActions) {
        out.push({
          ...structuredClone(act),
          pluginId: entry.id,
          pluginName: entry.manifest.name,
        });
      }
    }
    out.sort((a, b) => (b.priority ?? 50) - (a.priority ?? 50));
    return out;
  }

  private emitQuickActions() {
    this.callbacks.onQuickActionsChange?.(this.getQuickActions());
  }

  getSnapshot(): PluginManagerSnapshot {
    const plugins: PluginRuntimeItem[] = [];
    for (const entry of this.entries.values()) {
      plugins.push({
        id: entry.id,
        source: entry.source,
        bundledVersion: entry.bundledDef?.manifest.version,
        manifest: entry.manifest,
        enabled: entry.enabled,
        active: entry.active,
        summaryBadge: entry.summaryBadge,
        summaryTone: entry.summaryTone,
        error: entry.error,
        config: structuredClone(entry.config),
        inspectorSections: structuredClone(entry.inspectorSections),
        dirPath: entry.dirPath,
      });
    }
    return {
      plugins,
      gateway: structuredClone(this.gatewayInfo),
      pluginsDir: this.pluginsDir,
      isDesktop: this.bridge.isTauri,
      updatedAt: Date.now(),
    };
  }

  private scheduleSnapshotEmit() {
    if (this.destroyed || this.snapshotTimer !== null) return;
    this.snapshotTimer = window.setTimeout(() => {
      this.snapshotTimer = null;
      this.emitSnapshotNow();
    }, 60);
  }

  private emitSnapshotNow() {
    if (this.destroyed) return;
    if (this.snapshotTimer !== null) {
      window.clearTimeout(this.snapshotTimer);
      this.snapshotTimer = null;
    }
    const snap = this.getSnapshot();
    this.callbacks.onSnapshotChange?.(snap);
    void this.bridge.syncPluginSnapshot(snap).catch(() => {});
  }

  private scheduleGatewaySync() {
    if (this.destroyed || !this.bridge.isTauri) return;
    if (this.gatewaySyncTimer !== null) {
      window.clearTimeout(this.gatewaySyncTimer);
    }
    this.gatewaySyncTimer = window.setTimeout(() => {
      this.gatewaySyncTimer = null;
      void this.syncGatewayNow();
    }, 50);
  }

  private async syncGatewayNow() {
    const routes = Array.from(this.httpRoutes.values()).map((r) => ({
      pluginId: r.pluginId,
      route: r.route,
    }));
    const mcpTools = Array.from(this.mcpTools.values()).map((t) => ({
      pluginId: t.pluginId,
      spec: t.spec,
    }));
    try {
      const nextInfo = await this.bridge.syncGatewayRegistry(routes, mcpTools);
      const changed =
        nextInfo.running !== this.gatewayInfo.running ||
        nextInfo.port !== this.gatewayInfo.port ||
        nextInfo.error !== this.gatewayInfo.error;
      this.gatewayInfo = nextInfo;
      if (changed) {
        // Notify active gateway plugins so their inspector snippets stay in sync with actual port
        for (const entry of this.entries.values()) {
          if (
            entry.active &&
            entry.manifest.permissions.includes("gateway:route")
          ) {
            void this.invokePluginAction(entry.id, "__gateway_updated", nextInfo);
          }
        }
        this.scheduleSnapshotEmit();
      }
    } catch (err) {
      this.gatewayInfo = {
        ...this.gatewayInfo,
        running: false,
        error: err instanceof Error ? err.message : String(err),
      };
      this.scheduleSnapshotEmit();
    }
  }

  private async dispatchGatewayHttp(req: GatewayHttpRequest) {
    const key = `${req.pluginId}:${req.route.replace(/^\/+/, "")}`;
    const target = this.httpRoutes.get(key);
    if (!target) {
      await this.bridge
        .respondGatewayHttp(req.requestId, {
          status: 404,
          body: { ok: false, error: `Unknown plugin route: ${key}` },
        })
        .catch(() => {});
      return;
    }
    try {
      const resp = await target.handler(req);
      await this.bridge
        .respondGatewayHttp(req.requestId, {
          status: resp.status ?? 200,
          body: resp.body,
        })
        .catch(() => {});
    } catch (err) {
      await this.bridge
        .respondGatewayHttp(req.requestId, {
          status: 500,
          body: {
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          },
        })
        .catch(() => {});
    }
  }

  private async dispatchGatewayMcp(req: GatewayMcpCallRequest) {
    const target = this.mcpTools.get(req.toolName);
    if (!target) {
      await this.bridge
        .respondGatewayMcp(req.requestId, {
          isError: true,
          content: [{ type: "text", text: `Unknown MCP tool: ${req.toolName}` }],
        })
        .catch(() => {});
      return;
    }
    try {
      const resp = await target.handler(req.arguments ?? {});
      await this.bridge
        .respondGatewayMcp(req.requestId, resp)
        .catch(() => {});
    } catch (err) {
      await this.bridge
        .respondGatewayMcp(req.requestId, {
          isError: true,
          content: [
            {
              type: "text",
              text: err instanceof Error ? err.message : String(err),
            },
          ],
        })
        .catch(() => {});
    }
  }

  async destroy() {
    this.destroyed = true;
    this.unlistenGatewayHttp?.();
    this.unlistenGatewayMcp?.();
    if (this.gatewaySyncTimer !== null) {
      window.clearTimeout(this.gatewaySyncTimer);
    }
    if (this.snapshotTimer !== null) {
      window.clearTimeout(this.snapshotTimer);
    }
    for (const id of Array.from(this.entries.keys())) {
      await this.deactivatePlugin(id);
    }
  }
}
