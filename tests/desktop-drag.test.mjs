import assert from "node:assert/strict";
import { test } from "node:test";
import { PetCrowdCoordinator } from "../src/pet/crowd.ts";
import { createDesktopPetDrag } from "../src/pet/desktop-drag.ts";

test("desktop drag applies the latest edge position before release and re-grab", async () => {
  const events = [];
  const firstMove = Promise.withResolvers();
  const finishFirstMove = Promise.withResolvers();
  const secondStart = Promise.withResolvers();
  let position = { x: 800, y: 600 };
  const bridge = {
    async beginPetDrag() {
      events.push("begin");
      return position;
    },
    async updatePetDrag(dx, dy) {
      events.push(`move ${dx}`);
      if (dx === 20) {
        firstMove.resolve();
        await finishFirstMove.promise;
      }
      position = { x: 800 + dx, y: 600 + dy };
      return { ...position, parked: dx === 95, contact: null };
    },
    async endPetDrag() {
      events.push("release");
    },
  };
  const drag = createDesktopPetDrag(bridge, "main", (signal) => {
    if (signal.phase === "end") events.push([signal.x, signal.y, signal.parked]);
    if (signal.phase === "start" && signal.x > 800) secondStart.resolve(signal);
  });

  drag.onDragStart();
  drag.onDragMove(20, 10, 300, 200);
  await firstMove.promise;
  drag.onDragMove(60, 40, 450, 350);
  drag.onDragMove(95, 80, 500, 400);
  drag.onDragEnd(500, 400);
  drag.onDragStart();
  finishFirstMove.resolve();

  const signal = await secondStart.promise;
  assert.deepEqual(events, ["begin", "move 20", "move 95", "release", [895, 680, true], "begin"]);
  assert.deepEqual([signal.x, signal.y], [895, 680]);
  drag.onDragEnd(0, 0);
});

test("parked pets stay at the drop point and can be dragged back", (t) => {
  let frame;
  globalThis.requestAnimationFrame = (render) => {
    frame = render;
    return 1;
  };
  globalThis.cancelAnimationFrame = () => {};
  const moves = [];
  const crowd = new PetCrowdCoordinator(
    { x: 0, y: 0, width: 1000, height: 800 },
    { onPositionsChanged: (updates) => moves.push(...updates), onDirective() {} },
    { layoutMode: "corner" },
  );
  t.after(() => {
    crowd.destroy();
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  crowd.upsertBody("main", 750, 550, 224);
  crowd.upsertBody("buddy-1", 790, 590, 224);
  const signal = { id: "main", x: 870, y: 670, vxPx: 500, vyPx: 500 };
  crowd.handleDrag({ ...signal, phase: "start" });
  crowd.handleDrag({ ...signal, phase: "move" });
  crowd.handleDrag({ ...signal, phase: "end", parked: true });
  for (let i = 1; i <= 30; i++) frame(i * 16);
  const body = crowd.getBody("main");
  assert.deepEqual([body.x, body.y, body.vx, body.vy], [870, 670, 0, 0]);
  assert.ok(moves.every(({ id }) => id !== "main"));

  const inside = { id: "main", x: 600, y: 400, vxPx: 0, vyPx: 0 };
  crowd.handleDrag({ ...signal, phase: "start" });
  crowd.handleDrag({ ...inside, phase: "move" });
  crowd.handleDrag({ ...inside, phase: "end", parked: false });
  frame(500);
  assert.deepEqual([body.x, body.y, body.dragged], [600, 400, false]);
});
