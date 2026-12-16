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

// Allow time to restore the previous version within the gateway's install deadline.
const ACTIVATION_TIMEOUT_MS = 2_000;
const DEACTIVATION_TIMEOUT_MS = 400;

async function waitForPlugin<T>(
  operation: () => T | Promise<T>,
  deadline: number,
  message: string,
): Promise<T> {
  const remaining = deadline - performance.now();
  if (remaining <= 0) throw new Error(message);

  let timer: number | undefined;
  try {
    const result = await Promise.race([
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(message)), remaining);
      }),
      Promise.resolve().then(operation),
    ]);
    if (performance.now() >= deadline) throw new Error(message);
    return result;
  } finally {
    window.clearTimeout(timer);
  }
}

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
  validatePluginCompatibility(minAppVersion: string): Promise<void>;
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
  pendingUpgrade?: { storage: Map<string, string>; configChanged: boolean };
  builtinFactory?: () => MofliPluginModule;
  enabled: boolean;
  active: boolean;
  activation?: symbol;
  activating?: boolean;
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
    if (raw.minAppVersion !== undefined && typeof raw.minAppVersion !== "string") {
      return { error: "插件清单的 minAppVersion 必须是版本号字符串" };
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
        minAppVersion: raw.minAppVersion,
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
  deadline: number,
): Promise<MofliPluginModule> {
  const blob = new Blob([code], { type: "text/javascript" });
  const blobUrl = URL.createObjectURL(blob);
  try {
    const mod = (await waitForPlugin(
      () => import(/* @vite-ignore */ blobUrl),
      deadline,
      "插件加载超时",
    )) as {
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
  private inventoryReady: Promise<void> = Promise.resolve();
  private pluginMutations = new Map<string, Promise<void>>();
  private gatewaySync: Promise<void> = Promise.resolve();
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

  private runPluginMutation(id: string, operation: () => Promise<void>): Promise<void> {
    const previous = this.pluginMutations.get(id) ?? Promise.resolve();
    const next = previous.then(async () => {
      if (!this.destroyed) await operation();
    });
    const finished = next.finally(() => {
      if (this.pluginMutations.get(id) === settled) this.pluginMutations.delete(id);
    });
    const settled = finished.catch(() => {});
    this.pluginMutations.set(id, settled);
    return finished;
  }

  init(builtins: readonly BuiltinPluginDefinition[]): Promise<void> {
    for (const def of builtins) {
      this.registerBuiltin(def);
    }
    this.inventoryReady = this.scanExternalPlugins(false).catch((error) => {
      console.warn("Failed to scan external plugins:", error);
    }).then(() => {
      if (this.destroyed) return;
      for (const entry of this.entries.values()) {
        if (entry.enabled && !entry.error) {
          void this.runPluginMutation(entry.id, () => this.activatePlugin(entry.id));
        }
      }
      this.scheduleGatewaySync();
      this.emitQuickActions();
      this.emitSnapshotNow();
    });
    return this.inventoryReady;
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

  private async scanExternalPlugins(
    activateNewEnabled = true,
    onlyPluginId?: string,
  ): Promise<void> {
    const beforeScan = new Map(this.entries);
    const busyBeforeScan = new Set(this.pluginMutations.keys());
    const { pluginsDir, records } = await this.bridge.listExternalPlugins();
    if (this.destroyed) return;
    this.pluginsDir = pluginsDir;

    const changes: Promise<void>[] = [];
    const updateEntry = async (id: string, apply: () => Promise<void>) => {
      if (onlyPluginId || !activateNewEnabled) {
        await apply();
      } else if (!busyBeforeScan.has(id) && !this.pluginMutations.has(id)) {
        changes.push(this.runPluginMutation(id, async () => {
          if (this.entries.get(id) === beforeScan.get(id)) await apply();
        }));
      }
    };

    const seenExternalIds = new Set<string>();
    for (const record of records) {
      const parsed = parseExternalManifest(record);
      if (onlyPluginId && onlyPluginId !== ("error" in parsed ? record.id : parsed.manifest.id)) {
        continue;
      }
      if ("error" in parsed) {
        const fallbackId = record.id || `invalid-${seenExternalIds.size + 1}`;
        seenExternalIds.add(fallbackId);
        await updateEntry(fallbackId, async () => {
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
        });
        continue;
      }

      const { manifest } = parsed;
      const bundledDef = this.builtinDefs.get(manifest.id);
      seenExternalIds.add(manifest.id);

      await updateEntry(manifest.id, async () => {
        const prev = this.entries.get(manifest.id);
        const enabled =
          manifest.id in this.enabledMap
            ? Boolean(this.enabledMap[manifest.id])
            : bundledDef
              ? Boolean(bundledDef.manifest.defaultEnabled)
              : false;
        if (
          !onlyPluginId &&
          prev?.dirPath === record.dirPath &&
          prev.externalCode === record.entryCode &&
          prev.enabled === enabled &&
          !prev.error &&
          JSON.stringify(prev.manifest) === JSON.stringify(manifest)
        ) {
          return;
        }
        if (prev?.active) {
          await this.deactivatePlugin(manifest.id);
        }
        this.entries.set(
          manifest.id,
          this.createExternalEntry(manifest, record.entryCode, enabled, record.dirPath),
        );

        if (activateNewEnabled && enabled) {
          await this.activatePlugin(manifest.id);
        }
      });
    }

    if (onlyPluginId) {
      if (!seenExternalIds.has(onlyPluginId)) {
        throw new Error("未在插件目录中找到该插件");
      }
      this.scheduleSnapshotEmit();
      return;
    }

    // Restore bundled version if an external override was removed; otherwise delete external entry
    for (const [id, entry] of Array.from(this.entries.entries())) {
      if (
        (entry.source === "external" || entry.source === "override") &&
        !seenExternalIds.has(id)
      ) {
        await updateEntry(id, async () => {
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
        });
      }
    }
    await Promise.all(changes);
    this.scheduleSnapshotEmit();
  }

  private createExternalEntry(
    manifest: PluginManifest,
    externalCode: string,
    enabled: boolean,
    dirPath?: string,
  ): PluginEntry {
    const bundledDef = this.builtinDefs.get(manifest.id);
    return {
      id: manifest.id,
      source: bundledDef ? "override" : "external",
      bundledDef,
      manifest,
      dirPath,
      externalCode,
      enabled,
      active: false,
      module: null,
      summaryBadge: null,
      summaryTone: "neutral",
      error: null,
      config: sanitizeConfigWithSchema(this.configMap[manifest.id], manifest.settingsSchema),
      inspectorSections: [],
      quickActions: [],
      quickActionsSig: "",
      disposables: new Set(),
      configListeners: new Set(),
      actionHandlers: new Set(),
      petSnapshotListeners: new Set(),
      overlayListeners: new Set(),
      overlayCards: new Map(),
    };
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
    const activation = entry.activation;
    const requireCurrent = () => {
      if (entry.activation !== activation) throw new Error("插件已停用");
    };
    const ensure = (perm: PluginPermission) => {
      requireCurrent();
      this.assertPermission(entry, perm);
    };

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
        get: <T extends Record<string, unknown>>(): T => {
          requireCurrent();
          return structuredClone(entry.config) as T;
        },
        update: (patch: Record<string, unknown>) => {
          requireCurrent();
          this.updatePluginConfig(id, patch);
        },
        onChange: (cb) => {
          requireCurrent();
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
            const storageKey = `${KV_STORAGE_PREFIX}${id}.${key}`;
            const raw = entry.pendingUpgrade?.storage.get(storageKey) ?? localStorage.getItem(storageKey);
            return raw === null ? fallback : (JSON.parse(raw) as T);
          } catch {
            return fallback;
          }
        },
        set: (key: string, value: unknown) => {
          ensure("storage:local");
          try {
            const storageKey = `${KV_STORAGE_PREFIX}${id}.${key}`;
            const serialized = JSON.stringify(value);
            if (entry.pendingUpgrade) {
              entry.pendingUpgrade.storage.set(storageKey, serialized);
            } else {
              localStorage.setItem(storageKey, serialized);
            }
          } catch {
            // Ignore quota issues
          }
        },
      },

      ui: {
        setInspectorSections: (sections) => {
          requireCurrent();
          entry.inspectorSections = structuredClone(sections);
          this.scheduleSnapshotEmit();
        },
        onAction: (handler) => {
          requireCurrent();
          entry.actionHandlers.add(handler);
          const dispose = () => {
            entry.actionHandlers.delete(handler);
          };
          entry.disposables.add(dispose);
          return dispose;
        },
        setSummary: (badgeText, tone = "neutral") => {
          requireCurrent();
          if (entry.summaryBadge === badgeText && entry.summaryTone === tone) {
            return;
          }
          entry.summaryBadge = badgeText;
          entry.summaryTone = tone;
          this.scheduleSnapshotEmit();
        },
        setQuickActions: (actions) => {
          requireCurrent();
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
          const registration = { pluginId: id, route: cleanRoute, handler };
          this.httpRoutes.set(key, registration);
          this.scheduleGatewaySync();
          const dispose = () => {
            if (this.httpRoutes.get(key) === registration) {
              this.httpRoutes.delete(key);
              this.scheduleGatewaySync();
            }
          };
          entry.disposables.add(dispose);
          return dispose;
        },
        registerMcpTool: (spec: McpToolSpec, handler: McpToolHandler) => {
          ensure("gateway:route");
          const toolName = spec.name.trim();
          const registration = { pluginId: id, spec: { ...spec, name: toolName }, handler };
          this.mcpTools.set(toolName, registration);
          this.scheduleGatewaySync();
          const dispose = () => {
            if (this.mcpTools.get(toolName) === registration) {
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

  private isAvailable(entry: PluginEntry | undefined): boolean {
    return !!entry?.active && !entry.activating && !entry.pendingUpgrade;
  }

  async activatePlugin(
    pluginId: string,
    importedModule?: MofliPluginModule,
    deadline = performance.now() + ACTIVATION_TIMEOUT_MS,
  ): Promise<void> {
    const entry = this.entries.get(pluginId);
    if (!entry || entry.active) return;

    entry.error = null;
    entry.activating = true;
    entry.activation = Symbol(pluginId);
    try {
      let mod: MofliPluginModule;
      if (importedModule) {
        mod = importedModule;
      } else if (entry.source === "builtin" && entry.builtinFactory) {
        mod = entry.builtinFactory();
      } else if (
        (entry.source === "external" || entry.source === "override") &&
        entry.externalCode
      ) {
        if (entry.manifest.minAppVersion !== undefined) {
          await this.bridge.validatePluginCompatibility(entry.manifest.minAppVersion);
        }
        mod = await importExternalEsmModule(entry.externalCode, deadline);
      } else {
        throw new Error("插件模块入口缺失");
      }

      entry.module = mod;
      entry.active = true;
      const ctx = this.buildPluginContext(entry);
      await waitForPlugin(() => mod.activate(ctx), deadline, "插件激活超时");
      entry.activating = false;
      if (entry.overlayCards.size) this.emitOverlayCards();
      if (entry.quickActions.length) this.emitQuickActions();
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

    const module = entry.module;
    entry.active = false;
    entry.activating = false;

    // A failed activation may continue asynchronously with its old SDK context.
    if (keepError) entry.activation = undefined;
    if (module?.deactivate) {
      try {
        await waitForPlugin(
          () => module.deactivate?.(),
          performance.now() + DEACTIVATION_TIMEOUT_MS,
          "插件停用超时",
        );
      } catch (err) {
        console.warn(`[plugin:${pluginId}] deactivate error:`, err);
      }
    }
    entry.module = null;
    entry.activation = undefined;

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
    if (entry.pendingUpgrade) {
      entry.pendingUpgrade.configChanged = true;
    } else {
      this.configMap[pluginId] = merged;
      saveJsonMap(CONFIG_STORAGE_KEY, this.configMap);
    }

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
    if (!entry || !this.isAvailable(entry)) return;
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
    if (!entry || !this.isAvailable(entry)) return;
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
    if (cmd.type === "update-config") {
      this.updatePluginConfig(cmd.pluginId, cmd.patch);
      return;
    }
    if (cmd.type === "invoke-action") {
      await this.invokePluginAction(cmd.pluginId, cmd.actionId, cmd.payload);
      return;
    }
    if (cmd.type === "install-package") {
      await this.installPackageBundle(cmd.bundleJson);
      return;
    }
    if (cmd.type === "open-plugins-dir") {
      await this.bridge.openPluginsDir();
      return;
    }
    await this.inventoryReady;
    if (cmd.type === "rescan-external") {
      try {
        await this.scanExternalPlugins();
        this.emitSnapshotNow();
      } catch (error) {
        this.callbacks.onToast?.(`插件扫描失败：${error instanceof Error ? error.message : String(error)}`);
      }
      return;
    }
    await this.runPluginMutation(cmd.pluginId, async () => {
      if (cmd.type === "set-enabled") {
        await this.setPluginEnabled(cmd.pluginId, cmd.enabled);
        return;
      }
      if (cmd.type === "reload-external") {
        await this.scanExternalPlugins(true, cmd.pluginId);
        this.emitSnapshotNow();
        return;
      }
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
    }).catch((error) => {
      this.callbacks.onToast?.(`插件操作失败：${error instanceof Error ? error.message : String(error)}`);
    });
  }

  private async upgradeExternalPlugin(
    previous: PluginEntry,
    manifest: PluginManifest,
    manifestJson: string,
    entryCode: string,
  ): Promise<void> {
    const id = previous.id;
    const deadline = performance.now() + ACTIVATION_TIMEOUT_MS;
    let mod: MofliPluginModule;
    try {
      if (manifest.minAppVersion !== undefined) {
        await this.bridge.validatePluginCompatibility(manifest.minAppVersion);
      }
      mod = await importExternalEsmModule(entryCode, deadline);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`升级失败，已保留原版本：${reason}`);
    }

    const candidate = this.createExternalEntry(manifest, entryCode, true, previous.dirPath);
    const pendingUpgrade = { storage: new Map<string, string>(), configChanged: false };
    candidate.pendingUpgrade = pendingUpgrade;
    const wasActive = previous.active;
    try {
      if (wasActive) await this.deactivatePlugin(id);
      this.entries.set(id, candidate);
      await this.activatePlugin(id, mod, deadline);
      if (!candidate.active || candidate.error) {
        throw new Error(candidate.error || "新版插件未能启用");
      }

      // The previous package stays on disk until the new module has activated.
      const installed = await this.bridge.installExternalPlugin(manifestJson, entryCode);
      candidate.dirPath = installed.dirPath;
      candidate.pendingUpgrade = undefined;
      for (const [key, value] of pendingUpgrade.storage) {
        try {
          localStorage.setItem(key, value);
        } catch {
          // Keep the same storage quota behavior as PluginContext.storage.set.
        }
      }
      if (pendingUpgrade.configChanged) {
        this.configMap[id] = candidate.config;
        saveJsonMap(CONFIG_STORAGE_KEY, this.configMap);
      }
      this.enabledMap[id] = true;
      saveJsonMap(ENABLED_STORAGE_KEY, this.enabledMap);
    } catch (error) {
      if (candidate.active) await this.deactivatePlugin(id);
      this.entries.set(id, previous);
      if (wasActive) await this.activatePlugin(id);
      const reason = error instanceof Error ? error.message : String(error);
      if (wasActive && !previous.active) {
        throw new Error(`升级失败，旧版文件已保留，但重新启用失败：${previous.error || reason}`);
      }
      throw new Error(`升级失败，已保留原版本：${reason}`);
    } finally {
      this.emitOverlayCards();
      this.emitQuickActions();
      await this.syncGatewayNow();
      this.emitSnapshotNow();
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
      const { entryCode } = parsed;
      const manifestJson = JSON.stringify(parsed.manifest, null, 2);
      const id = typeof parsed.manifest.id === "string" ? parsed.manifest.id.trim() : "";
      const result = parseExternalManifest({ id, dirPath: "", manifestJson, entryCode });
      if ("error" in result) throw new Error(result.error);
      const { manifest } = result;

      await this.inventoryReady;
      if (this.pluginMutations.has(id)) throw new Error(`插件「${manifest.name}」正在处理中，请稍后再试`);
      await this.runPluginMutation(id, async () => {
        const previous = this.entries.get(id);
        if (previous) {
          await this.upgradeExternalPlugin(previous, manifest, manifestJson, entryCode);
          this.callbacks.onToast?.(`已升级插件「${manifest.name}」v${manifest.version}`);
          return;
        }
        const installed = await this.bridge.installExternalPlugin(
          manifestJson,
          entryCode,
        );
        try {
          const entry = this.createExternalEntry(manifest, entryCode, true, installed.dirPath);
          this.entries.set(id, entry);
          await this.activatePlugin(id);
          if (!entry.active || entry.error) {
            throw new Error(entry.error || "插件未能启用");
          }
          this.enabledMap[id] = true;
        } catch (error) {
          const entry = this.entries.get(id);
          if (entry?.active) await this.deactivatePlugin(id, true);
          if (entry) entry.enabled = false;
          this.enabledMap[id] = false;
          this.emitSnapshotNow();
          const reason = error instanceof Error ? error.message : String(error);
          throw new Error(`插件包已保存，但未能启用：${reason}`);
        } finally {
          saveJsonMap(ENABLED_STORAGE_KEY, this.enabledMap);
        }
        await this.syncGatewayNow();
        this.emitSnapshotNow();
        this.callbacks.onToast?.(`已安装插件「${manifest.name}」v${manifest.version}`);
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (options?.rethrow) throw err instanceof Error ? err : new Error(message);
      this.callbacks.onToast?.(`导入插件包失败：${message}`);
    }
  }

  getOverlayCards(): PluginOverlayCard[] {
    const all: PluginOverlayCard[] = [];
    for (const entry of this.entries.values()) {
      if (!this.isAvailable(entry)) continue;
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
      if (!this.isAvailable(entry) || entry.quickActions.length === 0) continue;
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
        active: this.isAvailable(entry),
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

  private syncGatewayNow(): Promise<void> {
    const next = this.gatewaySync.then(() => this.publishGatewayRegistry());
    this.gatewaySync = next.catch(() => {});
    return next;
  }

  private async publishGatewayRegistry() {
    if (this.destroyed || !this.bridge.isTauri) return;
    const routes = Array.from(this.httpRoutes.values())
      .filter((route) => this.isAvailable(this.entries.get(route.pluginId)))
      .map(({ pluginId, route }) => ({ pluginId, route }));
    const mcpTools = Array.from(this.mcpTools.values())
      .filter((tool) => this.isAvailable(this.entries.get(tool.pluginId)))
      .map(({ pluginId, spec }) => ({ pluginId, spec }));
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
            this.isAvailable(entry) &&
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
    if (!target || !this.isAvailable(this.entries.get(target.pluginId))) {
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
    if (!target || !this.isAvailable(this.entries.get(target.pluginId))) {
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
    await Promise.all(this.pluginMutations.values());
    await Promise.all(Array.from(this.entries.keys(), (id) => this.deactivatePlugin(id)));
  }
}
