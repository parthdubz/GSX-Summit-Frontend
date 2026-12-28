import { describe, expect, it } from "vitest";
import { HEAT_KEYS } from "@/lib/intro/beats/reactor";
import {
  COIL_COUNT,
  LED_COUNT,
  PULSES,
  bezelPath,
  bracketPath,
  coilAngles,
  coilCenter,
  coilOnAt,
  coilPath,
  heartbeatPeriod,
  heartbeatScale,
  heatStage,
  ledOnAt,
  ledPos,
  tickPath,
  windingPath,
} from "@/lib/intro/reactorGeometry";

describe("reactor geometry", () => {
  it("has 12 coils centred every 30 degrees from the top", () => {
    const centres = Array.from({ length: COIL_COUNT }, (_, i) => coilCenter(i));
    expect(centres[0]).toBe(-90);
    expect(centres[11]).toBe(240);
    centres.forEach((c, i) => i && expect(c - centres[i - 1]).toBe(30));
  });
  it("leaves a gap between neighbouring coils", () => {
    for (let i = 1; i < COIL_COUNT; i++) expect(coilAngles(i)[0]).toBeGreaterThan(coilAngles(i - 1)[1]);
  });
  it("closes the triangular coil path with three corners and one arc", () => {
    const d = coilPath(0);
    expect(d.startsWith("M")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect((d.match(/L/g) ?? []).length).toBe(1);
    expect((d.match(/A/g) ?? []).length).toBe(1);
  });
  it("builds stable paths", () => {
    expect(bezelPath(15, 12.6)).toBe(bezelPath(15, 12.6));
    expect(coilPath(3)).toBe(coilPath(3));
    expect(windingPath(2).match(/M/g)?.length).toBe(4);
    expect(tickPath().match(/M/g)?.length).toBe(60);
    expect(bracketPath(0)).not.toBe(bracketPath(2));
  });
  it("puts the LEDs on a ring of radius 13.8", () => {
    for (let i = 0; i < LED_COUNT; i++) {
      const [x, y] = ledPos(i);
      expect(Math.hypot(x, y)).toBeCloseTo(13.8, 2);
    }
  });
});

describe("reactor timing", () => {
  it("lights the coils clockwise, one every 75 ms", () => {
    const times = Array.from({ length: COIL_COUNT }, (_, i) => coilOnAt(i));
    expect(times[0]).toBeCloseTo(1.05, 6);
    expect(times[11]).toBeCloseTo(1.875, 6);
    times.forEach((t, i) => i && expect(t).toBeGreaterThan(times[i - 1]));
  });
  it("turns the 8 LEDs green between 1.4 and 2.2 s", () => {
    expect(ledOnAt(0)).toBeCloseTo(1.4, 6);
    expect(ledOnAt(LED_COUNT - 1)).toBeCloseTo(2.2, 6);
  });
  it("fires the three ignition pulses at 0.2, 0.62 and 1.0 s with rising strength", () => {
    expect(PULSES.map((p) => p.at)).toEqual([0.2, 0.62, 1]);
    expect(PULSES.map((p) => p.strength)).toEqual([0.35, 0.55, 1]);
  });
  it("keeps the heartbeat at 1.12 at most and never faster than 2 Hz", () => {
    let max = 0;
    for (let ms = 0; ms < 360; ms++) max = Math.max(max, heartbeatScale(ms));
    expect(max).toBeCloseTo(1.12, 2);
    expect(heartbeatScale(400)).toBe(1);
    expect(heartbeatPeriod(0)).toBe(830);
    expect(heartbeatPeriod(0.7)).toBe(520);
    expect(1000 / heartbeatPeriod(1)).toBeLessThanOrEqual(2);
  });
  it("classifies heat stages", () => {
    expect(heatStage(0.1)).toBe("charging");
    expect(heatStage(0.5)).toBe("hot");
    expect(heatStage(0.95)).toBe("over");
  });
  it("hits the heat milestones and stays ordered in time", () => {
    const end = (k: (typeof HEAT_KEYS)[number]) => k.at + k.duration;
    expect(HEAT_KEYS[0].to).toBe(0.05);
    expect(HEAT_KEYS[3].to).toBe(0.95);
    HEAT_KEYS.forEach((k, i) => i && expect(k.at).toBeGreaterThanOrEqual(end(HEAT_KEYS[i - 1]) - 1e-9));
  });
});
