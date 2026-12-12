import {
  defineDeclarativeAttachment,
  sanitizeDeclarativeAttachment,
  type Attachment,
  type DeclarativeAttachmentData,
  type PetRegistry,
} from "@mofli/core";

export interface SyncedVaultAttachment {
  /** Attachment ID used in settings.attachments or settings.propId */
  id: string;
  /** Cloud vault item UUID (or generated key for direct online equip) */
  vaultItemId: string;
  kind: "accessory" | "prop";
  title: string;
  mount: string;
  mode: "declarative" | "builtin";
  attachment?: DeclarativeAttachmentData;
  builtinId?: string;
  parameters?: Record<string, number>;
  syncedAt: number;
}

const VAULT_STORAGE_KEY = "mofli.deskpet.vault.v1";

export function loadSyncedVaultAttachments(): SyncedVaultAttachment[] {
  try {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SyncedVaultAttachment =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as SyncedVaultAttachment).id === "string" &&
        ((item as SyncedVaultAttachment).kind === "accessory" ||
          (item as SyncedVaultAttachment).kind === "prop") &&
        typeof (item as SyncedVaultAttachment).mount === "string",
    );
  } catch {
    return [];
  }
}

export function saveSyncedVaultAttachments(
  items: readonly SyncedVaultAttachment[],
): void {
  try {
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(items.slice(0, 120)));
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertSyncedVaultAttachment(
  item: SyncedVaultAttachment,
): SyncedVaultAttachment[] {
  const existing = loadSyncedVaultAttachments();
  const filtered = existing.filter(
    (x) => !(x.id === item.id && x.kind === item.kind),
  );
  const next = [item, ...filtered];
  saveSyncedVaultAttachments(next);
  return next;
}

export function findSyncedVaultAttachment(
  id: string,
): SyncedVaultAttachment | undefined {
  return loadSyncedVaultAttachments().find((item) => item.id === id);
}

export function listSyncedVaultAccessories(): SyncedVaultAttachment[] {
  return loadSyncedVaultAttachments().filter((i) => i.kind === "accessory");
}

export function listSyncedVaultProps(): SyncedVaultAttachment[] {
  return loadSyncedVaultAttachments().filter((i) => i.kind === "prop");
}

export function compileSyncedVaultAttachment(
  item: SyncedVaultAttachment,
): Attachment | null {
  if (item.mode !== "declarative" || !item.attachment) return null;
  try {
    const sanitized = sanitizeDeclarativeAttachment(item.attachment);
    return defineDeclarativeAttachment(sanitized.attachment);
  } catch {
    return null;
  }
}

/**
 * Compile and register all synced Cloud Vault declarative accessories & props into a PetRegistry.
 */
export function registerSyncedVaultIntoRegistry(registry: PetRegistry): number {
  const items = loadSyncedVaultAttachments();
  let count = 0;
  for (const item of items) {
    if (item.mode !== "declarative" || !item.attachment) continue;
    try {
      const sanitized = sanitizeDeclarativeAttachment(item.attachment);
      registry.registerAttachmentData(sanitized.attachment, { replace: true });
      count++;
    } catch {
      // Skip malformed synced item without crashing pet startup
    }
  }
  return count;
}

/**
 * Validate & normalize an incoming accessory or prop resource payload from the browser.
 */
export function parseIncomingVaultAttachment(input: {
  vaultItemId: string;
  kind: "accessory" | "prop";
  title: string;
  payload: Record<string, unknown>;
}): SyncedVaultAttachment | null {
  const { vaultItemId, kind, title, payload } = input;
  if (!payload || typeof payload !== "object") return null;

  if (
    payload.mode === "declarative" ||
    (payload.attachment && typeof payload.attachment === "object")
  ) {
    const rawAtt =
      payload.attachment && typeof payload.attachment === "object"
        ? payload.attachment
        : payload;
    const sanitized = sanitizeDeclarativeAttachment(rawAtt);
    const att = sanitized.attachment;
    if (kind === "prop" && att.mount !== "character.prop") return null;
    if (kind === "accessory" && att.mount === "character.prop") return null;
    return {
      id: att.id,
      vaultItemId,
      kind,
      title: title.trim() || att.name || att.id,
      mount: att.mount,
      mode: "declarative",
      attachment: att,
      syncedAt: Date.now(),
    };
  }

  if (payload.mode === "builtin") {
    const builtinId =
      typeof payload.propId === "string"
        ? payload.propId.trim()
        : typeof payload.attachmentId === "string"
          ? payload.attachmentId.trim()
          : "";
    if (!builtinId) return null;
    const mount =
      kind === "prop"
        ? "character.prop"
        : typeof payload.mount === "string" && payload.mount.trim()
          ? payload.mount.trim()
          : "head.crown";
    return {
      id: builtinId,
      vaultItemId,
      kind,
      title: title.trim() || builtinId,
      mount,
      mode: "builtin",
      builtinId,
      syncedAt: Date.now(),
    };
  }

  return null;
}
