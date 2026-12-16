import {
  clamp,
  createIdleGlanceState,
  layoutPetGroup,
  stepPetGroup,
  type BodyContactSignal,
  type PetCrowdBody,
  type PetCrowdBounds,
} from "@mofli/core";
import type {
  CrowdDirective,
  CrowdDragSignal,
  DesktopWorkArea,
} from "../types.js";

export interface CrowdMoveUpdate {
  id: string;
  x: number;
  y: number;
}

export interface PetCrowdHostCallbacks {
  /** Called whenever one or more non-dragged pets moved (gliding, pushed, bouncing, or arranged). */
  onPositionsChanged(updates: CrowdMoveUpdate[]): void;
  /** Called to deliver soft-body contacts, gaze, impulses, reactions, or cues to a specific pet. */
  onDirective(directive: CrowdDirective): void;
}

export interface CrowdCoordinatorOptions {
  /** "corner" anchors squad near bottom-right (desktop), "center" centers in viewport (browser). */
  layoutMode: "corner" | "center";
  /** Optional pet ID treated as local (0ms IPC); remote IDs get throttled passive gaze updates. */
  localPetId?: string;
}

type CrowdBody = PetCrowdBody & { parked?: boolean };

function contactSignature(list: readonly BodyContactSignal[]): string {
  if (list.length === 0) return "";
  return list
    .map(
      (c) =>
        `${Math.round(c.nx * 20)},${Math.round(c.ny * 20)},${Math.round(c.depth * 25)}`,
    )
    .join("|");
}

/**
 * Shared Mofli 0.5.0 multi-pet soft-body crowd coordinator powered by `@mofli/core`'s
 * `stepPetGroup` & `layoutPetGroup`.
 *
 * Drives both Tauri multi-window desktop pets AND Browser multi-pet playground with identical:
 * - multi-sided soft-body sandwich squish (`contactsById`)
 * - elastic 2D billiard collisions & chain pushing (`collisions`)
 * - screen-edge / bezel bounces (`wallBounces`)
 * - autonomous peer peeking & mutual eye-contact heart sparks (`gazeById`, `eyeContacts`)
 * - temporary focus glance while dragging any pet & centroid group-greet huddles
 */
export class PetCrowdCoordinator {
  private bodies: CrowdBody[] = [];
  private workArea: DesktopWorkArea;
  private options: CrowdCoordinatorOptions;
  private callbacks: PetCrowdHostCallbacks;

  private raf = 0;
  private dead = false;
  private lastMs = 0;
  private time = 0;

  private activeDragId: string | null = null;
  private focusId: string | null = null;
  private focusUntil = -10;
  private centroidUntil = -10;
  private dragVelocities = new Map<string, { vxPx: number; vyPx: number }>();

  // Rate-limiting & diffing state so stationary multi-window Tauri pets use near-zero IPC
  private lastContactSig = new Map<string, string>();
  private lastRemoteGazeAt = new Map<string, number>();
  private lastRemoteGazeVal = new Map<string, { x: number; y: number }>();
  private lastCollisionCueAt = new Map<string, number>();
  private lastWallCueAt = new Map<string, number>();

  constructor(
    initialWorkArea: DesktopWorkArea,
    callbacks: PetCrowdHostCallbacks,
    options: CrowdCoordinatorOptions,
  ) {
    this.workArea = { ...initialWorkArea };
    this.callbacks = callbacks;
    this.options = options;
    this.raf = requestAnimationFrame(this.tick);
  }

  setWorkArea(area: DesktopWorkArea) {
    this.workArea = { ...area };
  }

  getWorkArea(): DesktopWorkArea {
    return { ...this.workArea };
  }

  getBodies(): readonly PetCrowdBody[] {
    return this.bodies;
  }

  getBody(id: string): PetCrowdBody | undefined {
    return this.bodies.find((b) => b.id === id);
  }

  upsertBody(id: string, x: number, y: number, size: number) {
    const existing = this.bodies.find((b) => b.id === id);
    if (existing) {
      existing.x = x;
      existing.y = y;
      existing.size = size;
      return;
    }
    this.bodies.push({
      id,
      x,
      y,
      vx: 0,
      vy: 0,
      size,
      dragged: false,
      wallContact: null,
      gaze: createIdleGlanceState(`crowd-${id}`),
    });
  }

  removeBody(id: string) {
    this.bodies = this.bodies.filter((b) => b.id !== id);
    this.dragVelocities.delete(id);
    this.lastContactSig.delete(id);
    this.lastRemoteGazeAt.delete(id);
    this.lastRemoteGazeVal.delete(id);
    if (this.activeDragId === id) this.activeDragId = null;
    if (this.focusId === id) this.focusId = null;
  }

  updateAllSizes(size: number) {
    const bounds = this.computeBounds(size);
    const moved: CrowdMoveUpdate[] = [];
    for (const b of this.bodies) {
      if (b.parked) {
        b.parked = false;
        b.dragged = false;
      }
      b.size = size;
      const maxX = Math.max(bounds.minX, bounds.maxX - b.size);
      const maxY = Math.max(bounds.minY, bounds.maxY - b.size);
      const nx = clamp(b.x, bounds.minX, maxX);
      const ny = clamp(b.y, bounds.minY, maxY);
      if (Math.abs(nx - b.x) > 0.5 || Math.abs(ny - b.y) > 0.5) {
        b.x = nx;
        b.y = ny;
        moved.push({ id: b.id, x: nx, y: ny });
      }
    }
    if (moved.length > 0) {
      this.callbacks.onPositionsChanged(moved);
    }
  }

  /**
   * Compute a cozy, non-overlapping spawn position beside existing pets so a newly added
   * buddy immediately appears next to the squad and can make eye contact right away.
   */
  computeSpawnPosition(size: number): { x: number; y: number } {
    const wa = this.workArea;
    const minX = wa.x + 12;
    const maxX = Math.max(minX, wa.x + wa.width - size - 12);
    const minY = wa.y + 12;
    const maxY = Math.max(minY, wa.y + wa.height - size - 12);

    if (this.bodies.length === 0) {
      if (this.options.layoutMode === "corner") {
        return { x: maxX - 6, y: maxY - 6 };
      }
      return {
        x: clamp(wa.x + (wa.width - size) * 0.5, minX, maxX),
        y: clamp(wa.y + (wa.height - size) * 0.5, minY, maxY),
      };
    }

    const stepX = size * 0.86;
    const stepY = size * 0.84;
    const anchor = this.bodies[0]!;
    const candidates: { x: number; y: number }[] = [];

    if (this.options.layoutMode === "corner") {
      // Fan out to the left of main pet, then slightly above so it stays cozy in the bottom-right corner
      for (let i = 1; i <= 5; i++) {
        candidates.push({ x: anchor.x - stepX * i, y: anchor.y });
        candidates.push({ x: anchor.x + stepX * i, y: anchor.y });
      }
      for (let i = 0; i <= 4; i++) {
        candidates.push({ x: anchor.x - stepX * i, y: anchor.y - stepY });
        candidates.push({ x: anchor.x + stepX * i, y: anchor.y - stepY });
      }
    } else {
      const laid = layoutPetGroup(
        this.bodies.length + 1,
        {
          width: wa.width,
          height: wa.height,
          padX: 24,
          padTop: 52,
          padBottom: 42,
        },
        size,
      );
      for (const p of laid) {
        candidates.push({ x: wa.x + p.x, y: wa.y + p.y });
      }
    }

    const minClear = size * 0.68;
    for (const cand of candidates) {
      const cx = clamp(cand.x, minX, maxX);
      const cy = clamp(cand.y, minY, maxY);
      const overlaps = this.bodies.some(
        (b) => Math.hypot(b.x - cx, b.y - cy) < minClear,
      );
      if (!overlaps) {
        return { x: Math.round(cx), y: Math.round(cy) };
      }
    }

    return {
      x: Math.round(clamp(anchor.x - stepX * 0.9, minX, maxX)),
      y: Math.round(clamp(anchor.y - stepY * 0.6, minY, maxY)),
    };
  }

  /**
   * Neatly arrange all pets side-by-side (bottom-right cluster on desktop, centered in browser).
   */
  arrangeLineup(): CrowdMoveUpdate[] {
    const n = this.bodies.length;
    if (n === 0) return [];
    const size = this.bodies[0]!.size;
    const wa = this.workArea;
    const updates: CrowdMoveUpdate[] = [];

    if (this.options.layoutMode === "corner") {
      // Cozy bottom-right formation: row of up to 3 along the bottom, extra 1..2 perched right above
      const cols = Math.min(3, n);
      const gapX = Math.round(size * 0.84);
      const gapY = Math.round(size * 0.82);
      const baseRight = wa.x + wa.width - size - 18;
      const baseBottom = wa.y + wa.height - size - 18;
      const minX = wa.x + 10;
      const minY = wa.y + 10;

      for (let i = 0; i < n; i++) {
        const b = this.bodies[i]!;
        if (b.parked) {
          b.parked = false;
          b.dragged = false;
        }
        const row = i < cols ? 0 : 1;
        const colInRow = row === 0 ? i : i - cols;
        const rowOffset = row === 1 ? Math.round(gapX * 0.45) : 0;
        const x = Math.round(
          clamp(baseRight - colInRow * gapX - rowOffset, minX, baseRight),
        );
        const y = Math.round(clamp(baseBottom - row * gapY, minY, baseBottom));
        b.x = x;
        b.y = y;
        b.vx = 0;
        b.vy = 0;
        b.wallContact = null;
        updates.push({ id: b.id, x, y });
      }
    } else {
      const laid = layoutPetGroup(
        n,
        {
          width: wa.width,
          height: wa.height,
          padX: 28,
          padTop: 56,
          padBottom: 48,
        },
        size,
      );
      for (let i = 0; i < n; i++) {
        const b = this.bodies[i]!;
        const p = laid[i]!;
        b.x = Math.round(wa.x + p.x);
        b.y = Math.round(wa.y + p.y);
        b.vx = 0;
        b.vy = 0;
        b.wallContact = null;
        updates.push({ id: b.id, x: b.x, y: b.y });
      }
    }

    if (updates.length > 0) {
      this.callbacks.onPositionsChanged(updates);
    }
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i]!;
      this.callbacks.onDirective({
        id: b.id,
        contacts: [],
        impulse: { y: -0.95, squash: 0.34 },
        cue: {
          kind: "sparkle",
          count: 2,
          scale: 0.85,
          duration: 0.9,
        },
      });
    }
    return updates;
  }

  /**
   * Focus other buddies curiously on one pet for a brief moment (e.g. when newly spawned or patted).
   */
  nudgeFocus(petId: string, durationSec = 2.2) {
    this.focusId = petId;
    this.focusUntil = Math.max(this.focusUntil, this.time + durationSec);
  }

  /**
   * Synchronized group-greet huddle: everyone turns inward (`gazeMode: "centroid"`),
   * hops together, and floats hearts & stars!
   */
  triggerGroupGreet() {
    if (this.bodies.length === 0) return;
    this.centroidUntil = this.time + 2.7;
    this.bodies.forEach((b, idx) => {
      this.callbacks.onDirective({
        id: b.id,
        react: { intent: "happy", duration: 1.55 },
        hop: {
          dx: idx % 2 === 0 ? 0.22 : -0.22,
          height: 0.86,
          duration: 0.56,
          spin: idx % 2 === 0 ? 0.16 : -0.16,
        },
        cue: {
          kind: idx % 2 === 0 ? "heart" : "star",
          count: 2,
          scale: 0.96,
          duration: 1.25,
        },
      });
    });
  }

  /**
   * Handle live drag lifecycle from any pet window (local or remote).
   */
  handleDrag(signal: CrowdDragSignal) {
    const body = this.bodies.find((b) => b.id === signal.id);
    if (!body) return;

    if (signal.phase === "start") {
      body.dragged = true;
      body.vx = 0;
      body.vy = 0;
      body.x = signal.x;
      body.y = signal.y;
      body.wallContact = null;
      this.activeDragId = signal.id;
      this.focusId = signal.id;
      this.focusUntil = this.time + 1.5;
      this.dragVelocities.set(signal.id, { vxPx: 0, vyPx: 0 });
      return;
    }

    if (signal.phase === "move") {
      body.dragged = true;
      body.x = signal.x;
      body.y = signal.y;
      body.vx = 0;
      body.vy = 0;
      body.wallContact = signal.wallContact ?? null;
      this.focusId = signal.id;
      this.focusUntil = this.time + 1.0;

      const prevVel = this.dragVelocities.get(signal.id) ?? { vxPx: 0, vyPx: 0 };
      this.dragVelocities.set(signal.id, {
        vxPx: prevVel.vxPx * 0.35 + signal.vxPx * 0.65,
        vyPx: prevVel.vyPx * 0.35 + signal.vyPx * 0.65,
      });
      return;
    }

    // The solver keeps the position of a dragged body fixed, including a parked pet.
    body.parked = signal.parked ?? body.parked;
    body.dragged = Boolean(body.parked);
    body.wallContact = null;
    if (this.activeDragId === signal.id) {
      this.activeDragId = null;
    }
    const storedVel = this.dragVelocities.get(signal.id) ?? {
      vxPx: signal.vxPx,
      vyPx: signal.vyPx,
    };
    this.dragVelocities.delete(signal.id);

    if (body.parked) {
      body.x = signal.x;
      body.y = signal.y;
      body.vx = 0;
      body.vy = 0;
      return;
    }

    // Drag release: transfer flick momentum if flicked intentionally!
    const speed = Math.hypot(storedVel.vxPx, storedVel.vyPx);
    if (speed > 260) {
      // Smooth elastic flick into billiard collisions / wall bounce
      const scaleFactor = 0.62;
      body.vx = clamp(storedVel.vxPx * scaleFactor, -1080, 1080);
      body.vy = clamp(storedVel.vyPx * scaleFactor, -1080, 1080);
      this.focusId = signal.id;
      this.focusUntil = this.time + 1.3;
    } else {
      body.vx = 0;
      body.vy = 0;
    }
  }

  private computeBounds(size: number): PetCrowdBounds {
    const wa = this.workArea;
    const overhangX = clamp(size * 0.14, 18, 38);
    const overhangTop = clamp(size * 0.11, 14, 32);
    const overhangBottom = clamp(size * 0.08, 10, 24);
    return {
      minX: wa.x - overhangX,
      maxX: wa.x + wa.width + overhangX,
      minY: wa.y - overhangTop,
      maxY: wa.y + wa.height + overhangBottom,
    };
  }

  private tick = (nowMs: number) => {
    if (this.dead) return;
    const dt = this.lastMs
      ? Math.min(0.05, Math.max(0.001, (nowMs - this.lastMs) / 1000))
      : 0.016;
    this.lastMs = nowMs;
    this.time += dt;

    if (this.bodies.length > 0) {
      const refSize = this.bodies[0]!.size;
      const bounds = this.computeBounds(refSize);
      const isCentroid = this.time < this.centroidUntil && this.bodies.length >= 2;
      const activeFocus =
        this.activeDragId ?? (this.time < this.focusUntil ? this.focusId : null);

      // Snapshot positions before stepping so we only emit updates for bodies that actually moved
      const beforePos = new Map<string, { x: number; y: number }>();
      for (const b of this.bodies) {
        beforePos.set(b.id, { x: b.x, y: b.y });
      }

      const result = stepPetGroup(this.bodies, bounds, dt, {
        focusId: activeFocus,
        gazeMode: isCentroid ? "centroid" : "autonomous",
        eyeContactEnabled: this.bodies.length >= 2,
        restitution: 0.78,
        damping: 5.0,
      });

      // 1. Emit position updates for non-dragged bodies that moved >= 0.4px
      if (result.moved) {
        const movedUpdates: CrowdMoveUpdate[] = [];
        for (const b of this.bodies) {
          if (b.dragged) continue;
          const prev = beforePos.get(b.id);
          if (
            !prev ||
            Math.abs(b.x - prev.x) >= 0.35 ||
            Math.abs(b.y - prev.y) >= 0.35
          ) {
            movedUpdates.push({ id: b.id, x: b.x, y: b.y });
          }
        }
        if (movedUpdates.length > 0) {
          this.callbacks.onPositionsChanged(movedUpdates);
        }
      }

      // 2. Gather per-pet directives (contacts, gaze, impacts, eye-contact hearts)
      const pendingById = new Map<string, CrowdDirective>();
      const ensureDir = (id: string): CrowdDirective => {
        let d = pendingById.get(id);
        if (!d) {
          d = { id };
          pendingById.set(id, d);
        }
        return d;
      };

      // 2a. Multi-sided soft-body contacts (only transmit when contact signature changes)
      for (const b of this.bodies) {
        const contacts = result.contactsById[b.id] ?? [];
        const sig = contactSignature(contacts);
        const prevSig = this.lastContactSig.get(b.id) ?? "";
        if (sig !== prevSig) {
          this.lastContactSig.set(b.id, sig);
          ensureDir(b.id).contacts = contacts;
        }
      }

      // 2b. Elastic pet-to-pet billiard collisions
      for (const col of result.collisions) {
        const pairKey =
          col.aId < col.bId ? `${col.aId}:${col.bId}` : `${col.bId}:${col.aId}`;
        const lastCue = this.lastCollisionCueAt.get(pairKey) ?? -10;
        const allowCue = this.time - lastCue > 0.28;
        if (allowCue) this.lastCollisionCueAt.set(pairKey, this.time);

        const dirA = ensureDir(col.aId);
        dirA.impulse = {
          x: clamp(-col.nx * col.jolt * 1.15, -2.6, 2.6),
          y: clamp(-col.ny * col.jolt * 1.15, -2.6, 2.6),
          spin: clamp(-col.nx * col.jolt * 0.45, -1.8, 1.8),
          squash: clamp(0.32 + col.jolt * 0.26, 0.32, 0.95),
        };
        if (allowCue) {
          dirA.cue = {
            kind: col.jolt > 1.15 ? "burst" : "sparkle",
            count: col.jolt > 1.15 ? 2 : 1,
            scale: 0.88,
            duration: 0.85,
          };
        }

        const dirB = ensureDir(col.bId);
        dirB.impulse = {
          x: clamp(col.nx * col.jolt * 1.15, -2.6, 2.6),
          y: clamp(col.ny * col.jolt * 1.15, -2.6, 2.6),
          spin: clamp(col.nx * col.jolt * 0.45, -1.8, 1.8),
          squash: clamp(0.32 + col.jolt * 0.26, 0.32, 0.95),
        };
        if (allowCue) {
          dirB.cue = {
            kind: col.jolt > 1.15 ? "burst" : "sparkle",
            count: col.jolt > 1.15 ? 2 : 1,
            scale: 0.88,
            duration: 0.85,
          };
        }
      }

      // 2c. Screen-edge wall bounces
      for (const wb of result.wallBounces) {
        const lastCue = this.lastWallCueAt.get(wb.id) ?? -10;
        const allowCue = this.time - lastCue > 0.3;
        if (allowCue) this.lastWallCueAt.set(wb.id, this.time);

        const mag = Math.hypot(wb.hitX, wb.hitY);
        const dir = ensureDir(wb.id);
        dir.impulse = {
          x: clamp(wb.hitX * 0.95, -2.4, 2.4),
          y: clamp(wb.hitY * 0.95, -2.4, 2.4),
          squash: clamp(0.28 + mag * 0.28, 0.28, 0.92),
        };
        if (allowCue && mag > 0.38) {
          dir.cue = {
            kind: "sparkle",
            count: 2,
            scale: 0.84,
            duration: 0.8,
          };
        }
      }

      // 2d. Mutual eye-contact heart sparks!
      for (const ec of result.eyeContacts) {
        for (const id of [ec.aId, ec.bId]) {
          const dir = ensureDir(id);
          dir.react = { intent: "happy", duration: 1.25 };
          dir.impulse = { y: -1.1, squash: -0.36 };
          dir.cue = {
            kind: "heart",
            count: 2,
            scale: 0.94,
            duration: 1.18,
          };
        }
      }

      // 2e. Autonomous peer peeking & group huddle gaze (when 2+ pets are present)
      if (this.bodies.length >= 2) {
        const localId = this.options.localPetId;
        for (const b of this.bodies) {
          const g = result.gazeById[b.id];
          if (!g) continue;
          // Only explicit user-triggered group moments (huddle greet or actively dragging a peer)
          // should override live mouse gaze tracking; passive peer peeking yields to the cursor!
          const isPriority =
            isCentroid || Boolean(activeFocus && activeFocus !== b.id);
          const isLocal = !localId || b.id === localId;
          if (isLocal) {
            ensureDir(b.id).gaze = {
              x: g.lookX,
              y: g.lookY,
              priority: isPriority,
            };
          } else {
            const lastSent = this.lastRemoteGazeAt.get(b.id) ?? -10;
            const lastVal = this.lastRemoteGazeVal.get(b.id);
            const movedEnough =
              !lastVal ||
              Math.hypot(g.lookX - lastVal.x, g.lookY - lastVal.y) > 0.035;
            if (
              pendingById.has(b.id) ||
              (this.time - lastSent >= 0.075 && (movedEnough || isPriority))
            ) {
              this.lastRemoteGazeAt.set(b.id, this.time);
              this.lastRemoteGazeVal.set(b.id, { x: g.lookX, y: g.lookY });
              ensureDir(b.id).gaze = {
                x: g.lookX,
                y: g.lookY,
                priority: isPriority,
              };
            }
          }
        }
      }

      for (const directive of pendingById.values()) {
        this.callbacks.onDirective(directive);
      }
    }

    this.raf = requestAnimationFrame(this.tick);
  };

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
  }
}
