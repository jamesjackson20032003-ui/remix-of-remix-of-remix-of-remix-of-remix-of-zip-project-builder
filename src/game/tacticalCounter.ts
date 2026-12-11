/** Canvas-only NATO-style counter face. It observes division state; it never changes combat. */
export interface CounterColors {
  label: string;
  halo: string;
  capital: string;
}

export interface TacticalCounterOptions {
  x: number;
  y: number;
  r: number;
  u: number;
  color: string;
  flag: CanvasImageSource | null;
  kind: "infantry" | "armor";
  selected?: boolean;
  colors: CounterColors;
}

/** A national-flag counter with a high-contrast branch symbol that remains visible over the flag. */
export function drawTacticalCounter(ctx: CanvasRenderingContext2D, o: TacticalCounterOptions) {
  const { x, y, r, u, colors } = o;
  const left = x - r, top = y - r * 0.65, width = r * 2, height = r * 1.3;
  ctx.fillStyle = o.color;
  if (o.flag) ctx.drawImage(o.flag, left, top, width, height);
  else ctx.fillRect(left, top, width, height);

  // A translucent strip keeps infantry/armour readable without hiding the national colours.
  ctx.save();
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = colors.halo;
  ctx.fillRect(x - r * 0.8, y - r * 0.43, r * 1.6, r * 0.86);
  ctx.restore();
  ctx.strokeStyle = colors.label;
  ctx.lineWidth = Math.max(0.9 * u, r * 0.075);
  ctx.beginPath();
  if (o.kind === "armor") {
    ctx.ellipse(x, y, r * 0.58, r * 0.29, 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(x - r * 0.58, y - r * 0.34); ctx.lineTo(x + r * 0.58, y + r * 0.34);
    ctx.moveTo(x + r * 0.58, y - r * 0.34); ctx.lineTo(x - r * 0.58, y + r * 0.34);
  }
  ctx.stroke();

  // Crisp outer edge and a restrained inner bevel make the counter read as a military marker.
  ctx.strokeStyle = o.selected ? colors.capital : colors.halo;
  ctx.lineWidth = (o.selected ? 2 : 1.2) * u;
  ctx.strokeRect(left, top, width, height);
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = colors.label;
  ctx.lineWidth = 0.6 * u;
  ctx.strokeRect(left + u, top + u, Math.max(0, width - 2 * u), Math.max(0, height - 2 * u));
  ctx.restore();
}
