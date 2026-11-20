import {
  AccelReading,
  DEFAULT_SHAKE_CONFIG,
  GRAVITY,
  ShakeConfig,
  ShakeState,
  detectShake,
  initialShakeState,
  magnitude,
  shakeConfigFor,
} from './shake-detector';

/** Feed readings through detectShake and collect what happened. */
function run(readings: AccelReading[], config: ShakeConfig = DEFAULT_SHAKE_CONFIG) {
  let state: ShakeState = initialShakeState();
  let counted = 0;
  const triggers: number[] = [];
  for (const r of readings) {
    const res = detectShake(r, state, config);
    state = res.state;
    if (res.shakeCounted) counted++;
    if (res.triggered) triggers.push(r.timestamp);
  }
  return { counted, triggers, state };
}

/** A reading whose magnitude is gravity + extra (along x, gravity on y). */
function reading(t: number, extra: number): AccelReading {
  // magnitude = sqrt(x² + g²); pick x so magnitude ≈ g + extra
  const target = GRAVITY + extra;
  const x = Math.sqrt(Math.max(target * target - GRAVITY * GRAVITY, 0));
  return { x, y: GRAVITY, z: 0, timestamp: t };
}

/** Phone still on a table, 100 ms samples. */
function still(from: number, ms: number): AccelReading[] {
  const out: AccelReading[] = [];
  for (let t = from; t < from + ms; t += 100) out.push({ x: 0.05, y: GRAVITY, z: 0.1, timestamp: t });
  return out;
}

describe('magnitude', () => {
  it('is about 9.81 for a phone lying still', () => {
    expect(magnitude({ x: 0, y: 0, z: GRAVITY })).toBeCloseTo(9.81, 2);
  });
});

describe('detectShake', () => {
  it('does not trigger on walking-like readings', () => {
    // Walking: rhythmic peaks of 2-5 m/s² above gravity, ~2 steps per second, for 30 s.
    const readings: AccelReading[] = [];
    for (let t = 0; t < 30_000; t += 100) {
      const phase = (t % 500) / 500;
      const extra = 4.5 * Math.sin(phase * Math.PI * 2);
      readings.push(reading(t, extra));
    }
    const { counted, triggers } = run(readings);
    expect(counted).toBe(0);
    expect(triggers).toEqual([]);
  });

  it('does not trigger on running-like peaks with medium sensitivity', () => {
    const readings: AccelReading[] = [];
    for (let t = 0; t < 20_000; t += 100) readings.push(reading(t, t % 300 === 0 ? 9 : 1));
    expect(run(readings).triggers).toEqual([]);
  });

  it('triggers on 3 strong peaks within 1.5 s', () => {
    const readings = [
      ...still(0, 1000),
      reading(1000, 20),
      reading(1100, 1),
      reading(1400, 22),
      reading(1500, 1),
      reading(1800, 25),
      ...still(1900, 500),
    ];
    const { triggers } = run(readings);
    expect(triggers).toEqual([1800]);
  });

  it('does not trigger when 3 peaks are spread over more than 1.5 s', () => {
    const readings = [reading(0, 20), ...still(100, 900), reading(1000, 20), ...still(1100, 900), reading(2000, 20)];
    expect(run(readings).triggers).toEqual([]);
  });

  it('counts one swing (consecutive samples < 250 ms apart) only once', () => {
    const readings = [reading(0, 20), reading(100, 21), reading(200, 19), reading(300, 1)];
    const { counted, triggers } = run(readings);
    expect(counted).toBe(1);
    expect(triggers).toEqual([]);
  });

  it('cooldown: one long shaking session triggers only once in 10 s', () => {
    const readings: AccelReading[] = [];
    // Shake hard every 300 ms for 8 seconds.
    for (let t = 0; t < 8000; t += 100) readings.push(reading(t, t % 300 === 0 ? 22 : 1));
    const { triggers } = run(readings);
    expect(triggers.length).toBe(1);
  });

  it('can trigger again after the cooldown ends', () => {
    const burst = (start: number) => [reading(start, 22), reading(start + 300, 22), reading(start + 600, 22)];
    const readings = [...burst(0), ...burst(5000), ...burst(11_000)];
    const { triggers } = run(readings);
    expect(triggers).toEqual([600, 11_600]);
  });

  it('respects sensitivity: a force-12 shake triggers on high but not on low', () => {
    const readings = [reading(0, 12), reading(300, 12), reading(600, 12)];
    expect(run(readings, shakeConfigFor('high')).triggers.length).toBe(1);
    expect(run(readings, shakeConfigFor('low')).triggers.length).toBe(0);
  });
});
