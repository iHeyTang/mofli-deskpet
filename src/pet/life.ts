import type { CueSignal, PetSequence, PropStateSpec, SequenceStep } from "@mofli/core";

/**
 * Resolve a prop's steady, energetic/burst, or pointer-browse state declaratively
 * from its `PropStateSpec[]`, working seamlessly for all 13 Grove props and custom bundles.
 */
export function pickPropReactiveState(
  specs: readonly PropStateSpec[],
  intent: "steady" | "burst" | "pointer",
): string | null {
  if (!specs.length) return null;

  if (intent === "pointer") {
    const pointerSpec = specs.find(
      (s) => s.id === "browse" || s.id === "sketch" || s.id === "swish",
    );
    return pointerSpec?.id ?? null;
  }

  if (intent === "burst") {
    return (specs[1] ?? specs[0])?.id ?? null;
  }

  return specs[0]?.id ?? null;
}

/**
 * Pick a thematic vector cue matching the active prop and interaction intensity.
 */
export function buildPropInteractionCue(
  propId: string,
  stateId: string,
  meritCount: number,
): CueSignal | null {
  if (propId === "prop-muyu") {
    if (meritCount > 0 && meritCount % 100 === 0) {
      return {
        kind: "badge",
        text: `+${meritCount >= 1000 ? `${Math.floor(meritCount / 1000)}K` : meritCount}`,
        mount: "head.crown",
        color: "#f5a623",
        scale: 1.15,
        duration: 1.35,
      };
    }
    return {
      kind: "badge",
      text: "+1",
      mount: "character.prop",
      color: "#d97a43",
      scale: 0.96,
      duration: 0.95,
    };
  }

  if (propId === "prop-guitar" || propId === "prop-synth" || propId === "prop-mic") {
    return {
      kind: "note",
      count: stateId === "solo" || stateId === "arpeggio" || stateId === "talking" ? 3 : 2,
      mount: "head.crown",
      scale: 0.95,
      duration: 1.15,
    };
  }

  if (propId === "prop-magic-wand") {
    return stateId === "cast"
      ? {
          kind: "star",
          count: 3,
          mount: "character.prop",
          scale: 1.05,
          duration: 1.2,
        }
      : {
          kind: "sparkle",
          count: 3,
          mount: "character.prop",
          color: "#f5a623",
          scale: 0.95,
          duration: 1.05,
        };
  }

  if (propId === "prop-camera") {
    return stateId === "burst"
      ? {
          kind: "burst",
          count: 2,
          mount: "character.prop",
          scale: 0.92,
          duration: 0.95,
        }
      : {
          kind: "sparkle",
          count: 3,
          mount: "character.prop",
          scale: 0.95,
          duration: 0.95,
        };
  }

  if (propId === "prop-boba" || propId === "prop-mug") {
    return {
      kind: stateId === "shake" ? "sparkle" : "heart",
      count: 2,
      mount: "head.crown",
      scale: 0.92,
      duration: 1.1,
    };
  }

  if (propId === "prop-gamepad") {
    return {
      kind: stateId === "combo" ? "burst" : "star",
      count: 2,
      mount: "head.crown",
      scale: 0.9,
      duration: 1.0,
    };
  }

  if (propId === "prop-book" || propId === "desk-tablet") {
    return {
      kind: "sparkle",
      count: 2,
      mount: "head.crown",
      scale: 0.88,
      duration: 1.0,
    };
  }

  return {
    kind: "sparkle",
    count: 2,
    mount: "head.crown",
    scale: 0.88,
    duration: 0.95,
  };
}

/**
 * Format milestone badge label on memorable session keystroke counts (max 6 ASCII chars).
 */
export function formatMilestoneBadge(count: number): string | null {
  if (count <= 0) return null;
  if (count === 100 || count === 200 || count === 300 || count === 500) {
    return `${count}!`;
  }
  if (count === 750) return "750!";
  if (count >= 1000 && count % 500 === 0) {
    const k = count / 1000;
    const label = Number.isInteger(k) ? `${k}K!` : `${k.toFixed(1)}K!`;
    return label.slice(0, 6);
  }
  return null;
}

/**
 * Build a gentle, non-intrusive 3~4.5s autonomous mini-vignette when the pet is
 * keeping the user company during quiet idle moments. Always interruptible on user input.
 */
export function buildAutonomousSequence(
  propId: string,
  specs: readonly PropStateSpec[],
  cycleIndex: number,
  allowCues: boolean,
): PetSequence {
  const hasPropState = specs.length > 0 && propId !== "none";
  const variant = hasPropState ? cycleIndex % 4 : (cycleIndex % 3) + 1;

  // Variant 0: Spontaneous cozy prop moment (sip tea, strum guitar, flip book, swish wand, etc.)
  if (variant === 0 && hasPropState) {
    const cozyId =
      specs.find((s) => s.petReaction?.faceCue === "cozy")?.id ??
      specs[0]!.id;
    const steps: SequenceStep[] = [
      { type: "prop.state", state: cozyId, intensity: 0.82, tempo: 0.95, duration: 2.8 },
      { type: "impulse", y: 0.38, squash: 0.24 },
      { type: "wait", duration: 0.75 },
    ];
    if (allowCues) {
      const cue = buildPropInteractionCue(propId, cozyId, 1);
      if (cue) steps.push({ type: "cue", cue });
    }
    steps.push({ type: "wait", duration: 2.15 });
    return {
      id: `auto-prop-${cozyId}`,
      priority: 10,
      interruptible: true,
      steps,
    };
  }

  // Variant 1: Curious room peek & tiny inspiration sparkle
  if (variant === 1) {
    const steps: SequenceStep[] = [
      { type: "look", point: { x: -0.68, y: -0.25 }, attention: 0.88 },
      { type: "wait", duration: 0.95 },
      { type: "look", point: { x: 0.62, y: -0.18 }, attention: 0.92 },
      { type: "react", intent: "curious", duration: 1.35 },
      { type: "impulse", x: 0.35, spin: 0.25 },
    ];
    if (allowCues) {
      steps.push({
        type: "cue",
        cue: { kind: "sparkle", count: 2, scale: 0.85, duration: 1.0 },
      });
    }
    steps.push(
      { type: "wait", duration: 1.35 },
      { type: "look", point: { x: 0, y: 0 }, attention: 0.35 },
    );
    return {
      id: "auto-curious-peek",
      priority: 10,
      interruptible: true,
      steps,
    };
  }

  // Variant 2: Happy little mochi stretch & hop
  if (variant === 2) {
    const steps: SequenceStep[] = [
      { type: "impulse", y: 0.65, squash: 0.55 },
      { type: "wait", duration: 0.22 },
      { type: "impulse", y: -1.35, squash: -0.42 },
      { type: "react", intent: "happy", duration: 1.65 },
    ];
    if (allowCues) {
      steps.push({
        type: "cue",
        cue: { kind: "heart", count: 2, scale: 0.86, duration: 1.15 },
      });
    }
    steps.push({ type: "wait", duration: 1.65 });
    return {
      id: "auto-mochi-hop",
      priority: 10,
      interruptible: true,
      steps,
    };
  }

  // Variant 3: Light-hearted humming sway
  const steps: SequenceStep[] = [
    { type: "look", point: { x: -0.36, y: -0.14 }, attention: 0.72 },
    { type: "impulse", spin: -0.35, y: -0.35 },
  ];
  if (allowCues) {
    steps.push({
      type: "cue",
      cue: { kind: "note", count: 2, scale: 0.88, duration: 1.2 },
    });
  }
  steps.push(
    { type: "wait", duration: 0.85 },
    { type: "look", point: { x: 0.36, y: -0.14 }, attention: 0.72 },
    { type: "impulse", spin: 0.35, y: -0.35 },
    { type: "wait", duration: 0.9 },
    { type: "look", point: { x: 0, y: 0 }, attention: 0.3 },
  );
  return {
    id: "auto-hum-sway",
    priority: 10,
    interruptible: true,
    steps,
  };
}

/**
 * Build an expressive, upbeat mini-performance triggered on demand (e.g. "逗逗桌宠").
 */
export function buildPlayfulShowSequence(
  propId: string,
  specs: readonly PropStateSpec[],
  showIndex: number,
  allowCues: boolean,
): PetSequence {
  const energeticId = pickPropReactiveState(specs, "burst");
  if (energeticId && showIndex % 2 === 0 && propId !== "none") {
    const steps: SequenceStep[] = [
      { type: "impulse", y: -1.25, squash: -0.38 },
      {
        type: "prop.state",
        state: energeticId,
        intensity: 1,
        tempo: 1.2,
        duration: 3.0,
      },
    ];
    if (allowCues) {
      const cue = buildPropInteractionCue(propId, energeticId, 1);
      if (cue) steps.push({ type: "cue", cue });
    }
    steps.push({ type: "wait", duration: 1.3 });
    if (allowCues) {
      steps.push({
        type: "cue",
        cue: { kind: "star", count: 3, scale: 0.96, duration: 1.1 },
      });
    }
    steps.push({ type: "wait", duration: 1.8 });
    return {
      id: `show-prop-${energeticId}`,
      priority: 30,
      interruptible: true,
      steps,
    };
  }

  const steps: SequenceStep[] = [
    { type: "impulse", y: 0.8, squash: 0.65 },
    { type: "wait", duration: 0.18 },
    { type: "impulse", y: -1.85, spin: 0.6, squash: -0.52 },
    { type: "react", intent: "success", duration: 1.9 },
  ];
  if (allowCues) {
    steps.push({
      type: "cue",
      cue: { kind: "star", count: 3, scale: 1.05, duration: 1.25 },
    });
  }
  steps.push(
    { type: "wait", duration: 0.7 },
    { type: "impulse", spin: -0.55, y: -0.55 },
  );
  if (allowCues) {
    steps.push({
      type: "cue",
      cue: { kind: "heart", count: 2, scale: 0.95, duration: 1.15 },
    });
  }
  steps.push({ type: "wait", duration: 1.3 });
  return {
    id: "show-victory-hop",
    priority: 30,
    interruptible: true,
    steps,
  };
}
