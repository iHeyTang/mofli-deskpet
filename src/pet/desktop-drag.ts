import type { DesktopBridge } from "../bridge/desktop.js";
import type { CrowdDragSignal } from "../types.js";

type Velocity = Pick<CrowdDragSignal, "vxPx" | "vyPx">;
type DragMove = Velocity & { dx: number; dy: number };
type Position = Pick<CrowdDragSignal, "x" | "y">;

interface DragSession {
  position: Position | null;
  pending: DragMove | null;
  flushing: boolean;
  parked?: boolean;
}

export function createDesktopPetDrag(
  bridge: DesktopBridge,
  id: string,
  onSignal: (signal: CrowdDragSignal) => void | Promise<void>,
) {
  let active: DragSession | null = null;
  let queue = Promise.resolve();

  const enqueue = (task: () => Promise<void>) => {
    queue = queue.then(task).catch(() => {});
  };

  return {
    onDragStart() {
      const drag: DragSession = { position: null, pending: null, flushing: false };
      active = drag;
      enqueue(async () => {
        const { x, y } = await bridge.beginPetDrag(id);
        drag.position = { x, y };
        await onSignal({ id, phase: "start", x, y, vxPx: 0, vyPx: 0 });
      });
    },
    onDragMove(dx: number, dy: number, vxPx: number, vyPx: number) {
      const drag = active;
      if (!drag) return;
      drag.pending = { dx, dy, vxPx, vyPx };
      if (drag.flushing) return;
      drag.flushing = true;
      enqueue(async () => {
        try {
          while (drag.position && drag.pending) {
            const move = drag.pending;
            drag.pending = null;
            const motion = await bridge.updatePetDrag(move.dx, move.dy, id).catch(() => null);
            if (!motion) continue;
            drag.position = { x: motion.x ?? drag.position.x, y: motion.y ?? drag.position.y };
            drag.parked = motion.parked;
            await Promise.resolve(onSignal({
              id,
              phase: "move",
              ...drag.position,
              vxPx: move.vxPx,
              vyPx: move.vyPx,
              wallContact: motion.contact,
            })).catch(() => {});
          }
        } finally {
          drag.flushing = false;
        }
      });
    },
    onDragEnd(vxPx: number, vyPx: number) {
      const drag = active;
      if (!drag) return;
      active = null;
      // Drain the last movement before releasing. A quick re-grab waits for this release too.
      enqueue(async () => {
        await bridge.endPetDrag(id).catch(() => {});
        if (drag.position) {
          await onSignal({
            id,
            phase: "end",
            ...drag.position,
            vxPx,
            vyPx,
            parked: drag.parked,
          });
        }
      });
    },
  };
}
