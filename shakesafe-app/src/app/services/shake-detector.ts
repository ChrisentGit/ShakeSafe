/*
 * Class topic: SENSORS (the shake-detection algorithm).
 *
 * This file is PURE TypeScript: no Angular, no Cordova, no timers. Given one
 * accelerometer reading and the previous state it returns the next state.
 * That makes it easy to unit test (see shake-detector.spec.ts) and easy to
 * explain: "force = how far the total acceleration is from plain gravity".
 */

export type Sensitivity = 'low' | 'medium' | 'high';

/** Standard gravity in m/s². A phone lying still reads about this much. */
export const GRAVITY = 9.81;

/**
 * Force (m/s² above/below gravity) a reading must reach to count as ONE shake.
 * HIGH sensitivity = easiest to trigger = lowest threshold.
 * Sensor accuracy differs between phones (class slides), which is why these
 * are easy-to-tune constants, there is a sensitivity setting, and the Sensor
 * Lab page shows live values so you can calibrate on your own phone.
 */
export const SHAKE_THRESHOLDS: Record<Sensitivity, number> = {
  high: 10,
  medium: 14,
  low: 18,
};

export interface AccelReading {
  /** left/right, m/s² (includes gravity) */
  x: number;
  /** up/down, m/s² (includes gravity) */
  y: number;
  /** forward/back, m/s² (includes gravity) */
  z: number;
  /** milliseconds since epoch */
  timestamp: number;
}

export interface ShakeConfig {
  /** force needed for one shake (m/s²) */
  threshold: number;
  /** ignore peaks closer than this to the last counted shake (one swing = several samples) */
  minGapMs: number;
  /** all required shakes must fall inside this window */
  windowMs: number;
  /** shakes needed to trigger SOS */
  requiredShakes: number;
  /** after a trigger, ignore everything for this long so one session can't trigger twice */
  cooldownMs: number;
}

export const DEFAULT_SHAKE_CONFIG: ShakeConfig = {
  threshold: SHAKE_THRESHOLDS.medium,
  minGapMs: 250,
  windowMs: 1500,
  requiredShakes: 3,
  cooldownMs: 10_000,
};

export function shakeConfigFor(sensitivity: Sensitivity): ShakeConfig {
  return { ...DEFAULT_SHAKE_CONFIG, threshold: SHAKE_THRESHOLDS[sensitivity] };
}

export interface ShakeState {
  /** timestamps of counted shakes still inside the window */
  shakeTimes: number[];
  /** timestamp of the last counted shake */
  lastShakeAt: number | null;
  /** no detection before this timestamp */
  cooldownUntil: number;
}

export interface ShakeResult {
  state: ShakeState;
  /** this reading counted as one shake */
  shakeCounted: boolean;
  /** this reading completed the 3-shake pattern → start SOS */
  triggered: boolean;
  /** |magnitude - gravity| for this reading */
  force: number;
  inCooldown: boolean;
}

export function initialShakeState(): ShakeState {
  return { shakeTimes: [], lastShakeAt: null, cooldownUntil: 0 };
}

/** Length of the acceleration vector: sqrt(x² + y² + z²). */
export function magnitude(r: Pick<AccelReading, 'x' | 'y' | 'z'>): number {
  return Math.sqrt(r.x * r.x + r.y * r.y + r.z * r.z);
}

/** How hard the phone is being moved, ignoring gravity (≈0 when still). */
export function shakeForce(r: Pick<AccelReading, 'x' | 'y' | 'z'>): number {
  return Math.abs(magnitude(r) - GRAVITY);
}

export function detectShake(
  reading: AccelReading,
  state: ShakeState,
  config: ShakeConfig,
): ShakeResult {
  const force = shakeForce(reading);
  const now = reading.timestamp;

  // 1. Cooling down after a trigger: ignore everything.
  if (now < state.cooldownUntil) {
    return { state, shakeCounted: false, triggered: false, force, inCooldown: true };
  }

  // 2. Not strong enough (walking, tilting, putting the phone down).
  if (force < config.threshold) {
    return { state, shakeCounted: false, triggered: false, force, inCooldown: false };
  }

  // 3. Same swing as the shake we just counted (a swing spans several samples).
  if (state.lastShakeAt !== null && now - state.lastShakeAt < config.minGapMs) {
    return { state, shakeCounted: false, triggered: false, force, inCooldown: false };
  }

  // 4. Count it, keeping only shakes that are still inside the time window.
  const recent = [...state.shakeTimes.filter((t) => now - t <= config.windowMs), now];

  if (recent.length >= config.requiredShakes) {
    return {
      state: { shakeTimes: [], lastShakeAt: now, cooldownUntil: now + config.cooldownMs },
      shakeCounted: true,
      triggered: true,
      force,
      inCooldown: false,
    };
  }

  return {
    state: { shakeTimes: recent, lastShakeAt: now, cooldownUntil: state.cooldownUntil },
    shakeCounted: true,
    triggered: false,
    force,
    inCooldown: false,
  };
}
