import { PROP_FAMILIES, PROP_SPECS, PROP_TYPES } from "./props";
import { SEEDS } from "./rng";
import type { PaintCtx } from "./shardSprite";

// Item 942: a developer's catalogue of every prop, opened with ?intro=debug&catalogue. Each row shows the prop at 1x, 3x and 8x of a wheel unit's usual sprite size on a dark and a light ground, its metals, and a silhouette check (how much of its box it fills and whether anything is drawn at all). It is its own lazy chunk, only imported on a debug page, and it is not part of the intro's measured chunks.
const PX = [1, 3, 8] as const;
const BASE = 6; // pixels per wheel unit at 1x

export function mountCatalogue(): () => void {
  const root = document.createElement("div");
  root.dataset.introCatalogue = "";
  root.style.cssText = "position:fixed;inset:0;z-index:9999;overflow:auto;background:#0a0b14;color:#cfd3e6;font:12px/1.4 system-ui,sans-serif;padding:12px";
  const head = document.createElement("div");
  head.textContent = `Prop catalogue: ${PROP_TYPES.length} parts, families ${PROP_FAMILIES.join(", ")}`;
  head.style.cssText = "font-weight:700;margin-bottom:8px";
  root.append(head);
  for (const [i, t] of PROP_TYPES.entries()) {
    const row = document.createElement("div");
    row.dataset.propRow = t.id;
    row.style.cssText = "display:flex;gap:12px;align-items:center;border-top:1px solid #23263a;padding:6px 0";
    const info = document.createElement("div");
    info.style.cssText = "width:190px;flex:none";
    const metals = t.metals.length;
    let filled = 0;
    let ok = true;
    let err = "";
    row.append(info);
    for (const k of PX) {
      const ppu = BASE * k;
      const ext = t.size + 0.7;
      const px = Math.max(8, Math.ceil(ext * 2 * ppu));
      for (const ground of ["#05060c", "#d8dae6"]) {
        const wrap = document.createElement("div");
        wrap.style.cssText = `background:${ground};line-height:0`;
        const canvas = document.createElement("canvas");
        canvas.width = px;
        canvas.height = px;
        canvas.style.cssText = `width:${Math.min(px, 360)}px;height:${Math.min(px, 360)}px`;
        wrap.append(canvas);
        row.append(wrap);
        if (ground !== "#05060c") continue;
        try {
          const ctx = canvas.getContext("2d") as unknown as PaintCtx;
          ctx.setTransform(ppu, 0, 0, ppu, px / 2, px / 2);
          t.painter(ctx, { type: i, index: i, seed: SEEDS.props, accent: [160, 110, 255], ppu, ext, detail: "full", R: t.size, metal: t.metals[0], variant: 0.5 });
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          if (k === 3) {
            const data = (canvas.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, px, px).data;
            let n = 0;
            for (let p = 3; p < data.length; p += 4) if (data[p] > 16) n++;
            filled = n / (px * px);
          }
        } catch (error) {
          ok = false;
          err = String(error);
        }
      }
    }
    info.innerHTML = "";
    const lines = [`${t.id}`, `${t.family} · ${t.tier} · mass ${t.mass} · size ${t.size}`, `${metals} metals · belongsTo ${t.belongsTo}`, ok ? `silhouette fills ${(filled * 100).toFixed(1)}% of its box${filled < 0.01 ? " (EMPTY?)" : ""}` : `PAINTER THREW: ${err}`];
    lines.forEach((text, n) => {
      const d = document.createElement("div");
      d.textContent = text;
      if (n === 0) d.style.fontWeight = "700";
      info.append(d);
    });
    root.append(row);
  }
  const specs = document.createElement("pre");
  specs.style.cssText = "margin-top:12px;color:#9aa0bd";
  specs.textContent = "Prop tuning group:\n" + Object.entries(PROP_SPECS).map(([k, v]) => `${k} = ${v.value} ${v.unit} (${v.min}..${v.max})`).join("\n");
  root.append(specs);
  document.body.append(root);
  return () => root.remove();
}
