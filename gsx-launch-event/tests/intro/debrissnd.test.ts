import { describe, expect, it } from "vitest";
import { absorbItems, collisions, crackleAt, debrisHitCues, heroDuckAt, isDebrisVoice, landingReverb, rattleAt, scrapeCues, tierCue, tinkCues, voiceFor, whooshCues } from "@/lib/intro/audio/debrisSound";
import { isPropVoice } from "@/lib/intro/audio/propSound";
import { bedAt, CUES, gateBed, type Cue } from "@/lib/intro/audio/schedule";
import { DSND, SND } from "@/lib/intro/tuning";

const perSecond = (cues: readonly Cue[]) => Math.max(0, ...cues.map((a) => cues.filter((b) => b.t >= a.t && b.t < a.t + 1).length));
const items = absorbItems();
const lastPre = Math.max(...items.filter((x) => !x.final).map((x) => x.t));
const final = items.find((x) => x.final)!;

describe("81 size-based voices", () => {
  const hits = debrisHitCues();
  it("every kept landing has one voice, and all three voices are used", () => {
    expect(hits.length).toBeGreaterThan(10);
    const names = new Set(hits.map((c) => c.name));
    expect(names).toEqual(new Set(["dthud", "dtick", "dting"]));
  });
  it("big and hero pieces thud, tiny ones ting, the rest tick; the final slab and megas always thud", () => {
    for (const x of items) {
      const v = voiceFor(x);
      if (x.final || x.mega) expect(v).toBe("dthud");
      else if (x.weight >= DSND.thudFrom) expect(v).toBe("dthud");
      else if (x.weight < DSND.tingBelow) expect(v).toBe("dting");
      else expect(v).toBe("dtick");
    }
    expect(hits[hits.length - 1].name).toBe("dthud");
  });
  it("thuds are deeper than ticks, tings are the highest, and the pitch stays in range", () => {
    const avg = (n: string) => {
      const l = hits.filter((c) => c.name === n);
      return l.reduce((a, c) => a + c.arg, 0) / l.length;
    };
    expect(avg("dthud")).toBeLessThan(avg("dtick"));
    expect(avg("dting")).toBeGreaterThan(avg("dtick") * 5);
    for (const c of hits.filter((c) => c.name !== "dting")) expect(c.arg).toBeGreaterThan(SND.clackLowHz * 0.55);
  });
  it("is deterministic", () => {
    expect(debrisHitCues()).toEqual(hits);
  });
});

describe("82 and 83 flyby whooshes with a pan", () => {
  const w = whooshCues();
  it("only the big and hero pieces get one, each ahead of its landing, the final one shorter", () => {
    expect(w.length).toBeGreaterThan(2);
    expect(w.length).toBeLessThanOrEqual(DSND.whooshMax);
    expect(w.filter((c) => c.name === "dwooshs").length).toBe(1);
    const fin = w.find((c) => c.name === "dwooshs")!;
    expect(fin.t).toBeLessThan(final.t);
    expect(fin.t).toBeGreaterThan(lastPre + 0.05);
    for (const c of w) expect(c.t).toBeGreaterThan(0.9);
  });
  it("pans to the side the piece comes from, within the stereo range, on both sides", () => {
    for (const c of w) expect(Math.abs(c.pan ?? 0)).toBeLessThanOrEqual(0.9);
    const pans = [...whooshCues(), ...debrisHitCues()].map((c) => c.pan ?? 0);
    expect(pans.some((p) => p < -0.2) && pans.some((p) => p > 0.2)).toBe(true);
  });
  it("is capped per second", () => {
    expect(perSecond(w)).toBeLessThanOrEqual(DSND.whooshPerSecond);
  });
});

describe("84 crackle, 85 rattle", () => {
  it("the crackle follows the landings, is silent before the pull and in the gap before the final slab, and sparks on the slab", () => {
    expect(crackleAt(0.5)).toBe(0);
    expect(crackleAt(1.0)).toBe(0);
    expect(crackleAt(lastPre - 0.05)).toBeGreaterThan(0.1);
    const gap = crackleAt((lastPre + final.t) / 2);
    expect(gap).toBeLessThan(0.08);
    expect(crackleAt(final.t + 0.02)).toBeGreaterThan(0.4);
    expect(crackleAt(final.t + 1.2)).toBeLessThan(0.01);
    for (let t = 0; t < 6.4; t += 0.05) expect(crackleAt(t)).toBeLessThanOrEqual(1);
  });
  it("the rattle rises in level, pitch and speed up to the last landing and cuts at the gap", () => {
    const a = rattleAt(1.2);
    const b = rattleAt(lastPre - 0.2);
    expect(b.level).toBeGreaterThan(a.level);
    expect(b.hz).toBeGreaterThan(a.hz);
    expect(b.rate).toBeGreaterThan(a.rate);
    expect(rattleAt(DSND.rattleFromS - 0.2).level).toBe(0);
    expect(rattleAt(lastPre + 0.1).level).toBe(0);
    expect(rattleAt(final.t).level).toBe(0);
    for (let t = 0; t < 6.4; t += 0.05) {
      const r = rattleAt(t);
      expect(r.level).toBeGreaterThanOrEqual(0);
      expect(r.level).toBeLessThanOrEqual(1);
    }
  });
  it("both are pure: the same time gives the same value, in any order", () => {
    const first = [1.3, 2.0, 1.3].map((t) => [crackleAt(t), rattleAt(t).level]);
    expect(first[0]).toEqual(first[2]);
  });
});

describe("86 collision tinks", () => {
  const c = collisions();
  const tinks = tinkCues();
  it("collisions come from the pieces' own paths, and are found again identically", () => {
    expect(collisions()).toEqual(c);
    for (const x of c) {
      expect(x.t).toBeGreaterThan(1);
      expect(x.a).toBeLessThan(x.b);
    }
  });
  it("the tinks are a thinned, quiet subset in the pull", () => {
    expect(tinks.length).toBeLessThanOrEqual(DSND.tinkMax);
    expect(perSecond(tinks)).toBeLessThanOrEqual(DSND.tinkPerSecond);
    for (const t of tinks) {
      expect(t.name).toBe("dtink");
      expect(t.arg).toBeGreaterThan(2000);
      expect(t.gain).toBeLessThanOrEqual(1);
    }
  });
});

describe("87 scrape", () => {
  it("one scrape per hero piece (the megas and the final slab), starting before the landing and not in the gap before the slab", () => {
    const s = scrapeCues();
    const heroes = items.filter((x) => x.final || x.mega);
    expect(s.length).toBe(heroes.length);
    heroes.forEach((h) => expect(s.some((c) => Math.abs(c.t - (h.t - 0.16)) < 1e-9)).toBe(true));
    expect(s.every((c) => c.name === "dscrape")).toBe(true);
  });
});

describe("88 reverb tail on big landings", () => {
  it("the send grows with the loudness of a landing and is the largest for the final slab", () => {
    expect(landingReverb(0.5)).toBeCloseTo(DSND.thudReverb, 6);
    expect(landingReverb(1.2)).toBeCloseTo(DSND.finalReverb, 6);
    expect(landingReverb(1)).toBeGreaterThan(landingReverb(0.8));
    expect(landingReverb(1.2)).toBeGreaterThan(landingReverb(1));
    const thuds = debrisHitCues().filter((c) => c.name === "dthud");
    expect(thuds[thuds.length - 1].gain).toBeGreaterThan(0.8 * DSND.vThudHit);
  });
});

describe("89 duck on hero pieces", () => {
  const heroes = items.filter((x) => x.final || x.mega);
  it("drops under every hero piece, deeper under the final slab, and recovers", () => {
    expect(heroes.length).toBe(3);
    for (const h of heroes) {
      const depth = heroDuckAt(h.t);
      expect(depth).toBeLessThan(1);
      expect(depth).toBeCloseTo(10 ** (-(h.final ? DSND.finalDuckDb : DSND.heroDuckDb) / 20), 2);
      expect(heroDuckAt(h.t + 1.2)).toBeGreaterThan(0.97);
    }
    expect(heroDuckAt(heroes[0].t - 0.1)).toBeGreaterThan(0.99);
    expect(heroDuckAt(final.t)).toBeLessThan(Math.min(...heroes.filter((h) => !h.final).map((h) => heroDuckAt(h.t))));
  });
  it("is 1 away from heroes and flows into the bed", () => {
    expect(heroDuckAt(0.2)).toBe(1);
    expect(bedAt(final.t).heroDuck).toBeLessThan(1);
    expect(bedAt(0.2).heroDuck).toBe(1);
  });
});

describe("90 per-second limits", () => {
  it("every debris voice stays under the table cap, and together under the runtime caps", () => {
    const debris = CUES.filter((c) => isDebrisVoice(c.name));
    expect(debris.length).toBeGreaterThan(20);
    const hits = debris.filter((c) => ["dthud", "dtick", "dting"].includes(c.name));
    expect(perSecond(hits)).toBeLessThanOrEqual(SND.clackShardsPerSecond);
    // Slice 3: the prop voices have their own cap (DSND.propPerSecond, tested in tests/intro/propSound.test.ts), so they are not counted with the flybys, scrapes and tinks.
    const extras = debris.filter((c) => !["dthud", "dtick", "dting"].includes(c.name) && !isPropVoice(c.name));
    expect(perSecond(extras)).toBeLessThanOrEqual(DSND.extraPerSecond);
    const clackLike = CUES.filter((c) => c.name === "clack" || ["dthud", "dtick", "dting"].includes(c.name));
    expect(perSecond(clackLike)).toBeLessThanOrEqual(SND.clackPerSecond);
  });
  it("no wall of landings: at most a handful of hits and of extras inside any tenth of a second", () => {
    const within = (list: readonly Cue[]) => Math.max(0, ...list.map((a) => list.filter((b) => b.t >= a.t && b.t < a.t + 0.1).length));
    expect(within(CUES.filter((c) => ["dthud", "dtick", "dting"].includes(c.name)))).toBeLessThanOrEqual(DSND.hitsPerTenth);
    expect(within(CUES.filter((c) => ["dwoosh", "dwooshs", "dscrape", "dtink"].includes(c.name)))).toBeLessThanOrEqual(DSND.extrasPerTenth);
    expect(CUES.some((c) => c.name === "dthud" && c.t > 2.29)).toBe(true);
  });
  it("the table is still sorted and inside the timeline", () => {
    for (let i = 1; i < CUES.length; i++) expect(CUES[i].t).toBeGreaterThanOrEqual(CUES[i - 1].t);
    for (const c of CUES) expect(c.t).toBeGreaterThanOrEqual(0);
  });
  it("under the shared cap the final slab's own flyby and scrape and the megas' scrapes are always kept", () => {
    expect(CUES.filter((c) => c.name === "dscrape").length).toBe(3);
    expect(CUES.filter((c) => c.name === "dwooshs").length).toBe(1);
  });
  it("the final slab is never thinned out", () => {
    expect(CUES.some((c) => c.name === "dthud" && Math.abs(c.t - final.t) < 1e-9)).toBe(true);
  });
});

describe("tiers", () => {
  const all = CUES.filter((c) => isDebrisVoice(c.name));
  it("full keeps everything", () => {
    for (const c of all) expect(tierCue(c, "full")).toBe(c);
  });
  it("lite drops the scrape and the tinks only", () => {
    const names = new Set(all.map((c) => tierCue(c, "lite")?.name));
    expect(names.has("dscrape")).toBe(false);
    expect(names.has("dtink")).toBe(false);
    expect(names.has("dwoosh")).toBe(true);
  });
  it("minimal turns every hit back into the old clack at its own body pitch and drops the rest", () => {
    for (const c of all) {
      const m = tierCue(c, "minimal");
      if (["dthud", "dtick", "dting"].includes(c.name)) {
        expect(m?.name).toBe("clack");
        expect(m!.arg).toBeLessThan(SND.clackHighHz * 1.25);
        expect(m!.arg).toBeGreaterThan(SND.clackLowHz * 0.55);
      } else expect(m).toBeNull();
    }
  });
  it("cues that are not the debris pass through untouched", () => {
    const other = CUES.find((c) => c.name === "boom")!;
    expect(tierCue(other, "minimal")).toBe(other);
  });
  it("the bed layers fade by tier", () => {
    const t = lastPre - 0.1;
    const b = bedAt(t);
    expect(b.rattle).toBeGreaterThan(0);
    expect(gateBed(b, "full")).toBe(b);
    expect(gateBed(b, "lite").crackle).toBe(0);
    expect(gateBed(b, "lite").rattle).toBe(b.rattle);
    const min = gateBed(bedAt(final.t), "minimal");
    expect(min.rattle).toBe(0);
    expect(min.heroDuck).toBe(1);
  });
});

describe("quiet by default", () => {
  it("none of the new layers can exceed their small tuned gains", () => {
    expect(DSND.vFlyby + DSND.vScrape + DSND.vTink).toBeLessThan(0.5);
    expect(DSND.vCrackle).toBeLessThanOrEqual(SND.vClack);
    expect(DSND.vRattle).toBeLessThanOrEqual(SND.vClack);
  });
});
