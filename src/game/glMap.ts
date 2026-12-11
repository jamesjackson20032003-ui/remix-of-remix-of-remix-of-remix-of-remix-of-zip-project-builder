import { factionColor, factionLeaderMap } from "./factions";
// GPU territory renderer (OpenFront-style paletted map). The CPU no longer composes map
// pixels: static layers (ground colours, terrain flags, relief) are uploaded once, the
// ownership grid is uploaded as 16-bit country IDs (only changed tiles each frame), and a
// fragment shader reproduces `compose()` — country tint, frontier shading, bloc/ally lines,
// bridges, rivers, coasts, relief, unrest glow and debug supply hatching.
// Two passes: the composite shader runs at one pixel per cell into a cached colour texture,
// only over changed tiles; presenting a frame is then a single nearest-neighbour texture
// lookup per screen pixel, so panning and zooming cost almost nothing.
import type { View } from "./render";
import { LAND, type Terrain } from "./terrain";
import { elevation } from "./topography";
import { hillshade } from "./render";
import type { CellRect } from "./viewport";
import { canTransit, type GameState } from "./state";

const VS = `#version 300 es
in vec2 a;
uniform vec2 uMap;    // map size in cells
uniform vec3 uView;   // scale, ox, oy (device px)
uniform vec2 uCanvas; // target size in device px
uniform float uFlip;  // -1 on screen (row 0 at the top), +1 into the cell texture
out vec2 vUv;
void main() {
  vec2 px = a * uMap * uView.x + uView.yz;
  vec2 clip = px / uCanvas * 2.0 - 1.0;
  gl_Position = vec4(clip.x, clip.y * uFlip, 0.0, 1.0);
  vUv = a;
}`;

// Flag bits in the static texture's red channel.
const F_LAND = 1, F_BRIDGE = 2, F_RIVER = 4, F_FORD = 8, F_SHORE = 16, F_RELIEF = 32;
// Bits of the uFlags uniform.
export const U_NO_BORDERS = 1, U_ARCHIVAL = 2, U_BLOCS = 4, U_ALLIES = 8, U_CULTURES = 16, U_DEBUG = 32,
  U_FLAT = 64, U_NO_RELIEF = 128, U_NO_SHORE = 256, U_MERGE = 512;

const PRESENT_FS = `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uColor;
out vec4 o;
void main() { o = texture(uColor, vUv); }`;

const FS = `#version 300 es
precision highp float;
precision highp int;
precision highp isampler2D;
in vec2 vUv;
uniform sampler2D uBase, uStatic, uPal, uTransit, uUnrest, uSupplied;
uniform isampler2D uOwner, uBloc;
uniform ivec2 uSize;
uniform int uFlags, uBridges;
uniform float uBorderK;
uniform vec3 uRiver;
out vec4 o;
int own(ivec2 c) { return texelFetch(uOwner, c, 0).r; }
int flags(ivec2 c) { return int(texelFetch(uStatic, c, 0).r * 255.0 + 0.5); }
int bloc(int q) { return q < 0 ? -2 - q : texelFetch(uBloc, ivec2(q, 0), 0).r; }
bool transit(int a, int b) { return texelFetch(uTransit, ivec2(b, a), 0).r > 0.5; }
vec3 pal(int q) { return texelFetch(uPal, ivec2(q, 0), 0).rgb * 255.0; }
vec4 done(vec3 c) { return vec4(floor(clamp(c, 0.0, 255.0) + 0.5) / 255.0, 1.0); }
void main() {
  ivec2 c = clamp(ivec2(vUv * vec2(uSize)), ivec2(0), uSize - 1);
  vec4 st = texelFetch(uStatic, c, 0);
  int f = int(st.r * 255.0 + 0.5);
  vec3 col = texelFetch(uBase, c, 0).rgb * 255.0;
  if ((f & ${F_LAND}) == 0) { o = done(col); return; }
  bool noBorders = (uFlags & ${U_NO_BORDERS}) != 0, flat = (uFlags & ${U_FLAT}) != 0;
  int ow = own(c);
  bool hL = c.x > 0, hR = c.x < uSize.x - 1, hU = c.y > 0, hD = c.y < uSize.y - 1;
  ivec2 L = c + ivec2(-1, 0), R = c + ivec2(1, 0), U = c + ivec2(0, -1), D = c + ivec2(0, 1);
  int qL = hL ? own(L) : ow, qR = hR ? own(R) : ow, qU = hU ? own(U) : ow, qD = hD ? own(D) : ow;
  if ((f & ${F_BRIDGE}) != 0) {
    bool full = uBridges == 2;
    vec3 bc = vec3(0.0); float a = 0.0;
    if (ow >= 0) {
      bool edge = (qL != ow && (flags(L) & ${F_BRIDGE}) != 0) || (qR != ow && (flags(R) & ${F_BRIDGE}) != 0)
        || (qU != ow && (flags(U) & ${F_BRIDGE}) != 0) || (qD != ow && (flags(D) & ${F_BRIDGE}) != 0);
      vec3 pc = pal(ow);
      bc = edge ? pc * 0.55 : pc; a = full ? 0.7 : 0.4;
    } else if (uBridges != 0) { bc = vec3(238.0, 228.0, 205.0); a = full ? 0.35 : 0.15; }
    o = done(col * (1.0 - a) + bc * a);
    return;
  }
  if (ow >= 0) {
    vec3 pc = pal(ow);
    bool border = !noBorders && (qL != ow || qR != ow || qU != ow || qD != ow);
    if (border && (uFlags & ${U_BLOCS | U_ALLIES}) != 0) {
      int mine = bloc(ow);
      bool bL = qL == ow || bloc(qL) == mine, bR = qR == ow || bloc(qR) == mine;
      bool bU = qU == ow || bloc(qU) == mine, bD = qD == ow || bloc(qD) == mine;
      if (bL && bR && bU && bD) {
        // Unified alliances: frontiers between faction members dissolve into one state.
        if ((uFlags & ${U_MERGE}) != 0) border = false;
        else { o = done(vec3(125.0)); return; }
      }
      else if ((uFlags & ${U_ALLIES}) != 0) {
        bool tL = bL || (qL >= 0 && transit(ow, qL)), tR = bR || (qR >= 0 && transit(ow, qR));
        bool tU = bU || (qU >= 0 && transit(ow, qU)), tD = bD || (qD >= 0 && transit(ow, qD));
        if (tL && tR && tU && tD) { o = done(vec3(255.0)); return; }
      }
    }
    float k = border ? uBorderK : 1.0;
    if ((uFlags & ${U_ARCHIVAL}) != 0) {
      col = border ? pc * 0.66 : (vec3(213.0, 199.0, 163.0) * 0.66 + pc * 0.34) * k;
    } else {
      float tint = flat || border ? 0.0 : 0.42;
      col = (pc * (1.0 - tint) + col * tint) * k;
    }
    col = clamp(col, 0.0, 255.0);
    if ((uFlags & ${U_CULTURES}) != 0) {
      float a = texelFetch(uUnrest, c, 0).r;
      if (a > 0.0) col = col * (1.0 - a) + vec3(226.0, 70.0, 56.0) * a;
    }
    if ((uFlags & ${U_NO_RELIEF}) == 0 && (f & ${F_RELIEF}) != 0) col = min(vec3(255.0), col * (st.g * 255.0 / 200.0));
    if ((uFlags & ${U_DEBUG}) != 0 && texelFetch(uSupplied, c, 0).r > 0.0 && ((c.x + c.y) & 1) == 0)
      col.g = min(255.0, col.g + 40.0);
  }
  if ((f & ${F_RIVER | F_FORD}) != 0) {
    float m = (f & ${F_RIVER}) != 0 ? 0.75 : 0.35;
    col = col * (1.0 - m) + uRiver * m;
  } else if ((uFlags & ${U_NO_SHORE}) == 0 && (f & ${F_SHORE}) != 0) col = col * 0.5 + vec3(227.0, 215.0, 169.0) * 0.5;
  o = done(col);
}`;

/** Per-draw settings mirroring `compose()`'s options. */
export interface GlMapStyle { flags: number; bridges: 0 | 1 | 2; borderK: number; river: [number, number, number] }

type Ctx = WebGL2RenderingContext;
const SAMPLERS = ["uBase", "uStatic", "uOwner", "uPal", "uBloc", "uTransit", "uUnrest", "uSupplied"] as const;

function compile(gl: Ctx, fs = FS): WebGLProgram {
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, "a");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
  return p;
}

/** Static per-cell flags (red) and hillshade (green, shade × 200) for the shader. */
export function staticLayer(t: Terrain, rivers: Uint8Array): Uint8Array {
  const n = t.w * t.h, out = new Uint8Array(n * 4), heights = elevation(t), shades = hillshade(t);
  for (let i = 0; i < n; i++) {
    let f = 0;
    if (t.terrain[i] === LAND) {
      f |= F_LAND;
      if (t.bridge?.[i]) f |= F_BRIDGE;
      if (rivers[i]) f |= F_RIVER;
      if (t.ford[i]) f |= F_FORD;
      if (t.shore[i]) f |= F_SHORE;
      if (heights[i] > 0 && shades[i] !== 1) f |= F_RELIEF;
    }
    out[i * 4] = f;
    out[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(shades[i] * 200)));
  }
  return out;
}

/** Country colours and bloc IDs (overlord, or the country itself) indexed by country ID. */
export function paletteFor(s: GameState, unified = false, oneColour = true): { rgba: Uint8Array; blocs: Int16Array } {
  const n = Math.max(1, s.empires.length), rgba = new Uint8Array(n * 4), blocs = new Int16Array(n);
  const lead = unified ? factionLeaderMap(s) : null;
  s.empires.forEach((e, id) => {
    const c = lead && oneColour ? factionColor(s, id) ?? e.color : e.color;
    rgba[id * 4] = c[0]; rgba[id * 4 + 1] = c[1]; rgba[id * 4 + 2] = c[2]; rgba[id * 4 + 3] = 255;
    blocs[id] = lead ? (lead[id] ?? id) : s.overlord?.get(id) ?? id;
  });
  return { rgba, blocs };
}

/** Allied-ground matrix for the white ally frontiers. Only pairs of countries that actually
 *  touch are evaluated (from the incremental border list when available), so this stays cheap
 *  on maps with hundreds of countries. */
export function relationsFor(s: GameState): { matrix: Uint8Array; n: number } {
  const n = Math.max(1, s.empires.length), matrix = new Uint8Array(n * n);
  if (!s.allies.size) return { matrix, n };
  const seen = new Set<number>();
  const check = (a: number, b: number) => {
    if (a < 0 || b < 0 || a === b) return;
    const k = a * n + b;
    if (seen.has(k)) return;
    seen.add(k);
    if (canTransit(s, a, b)) matrix[k] = 255;
  };
  const w = s.t.w, len = s.owner.length, owner = s.owner;
  const visit = (c: number) => {
    const o = owner[c];
    if (o < 0) return;
    const x = c % w;
    if (x > 0) check(o, owner[c - 1]);
    if (x < w - 1) check(o, owner[c + 1]);
    if (c >= w) check(o, owner[c - w]);
    if (c + w < len) check(o, owner[c + w]);
  };
  if (s.flow.ready) {
    for (let k = 0; k < s.flow.count; k++) {
      const c = s.flow.border[k];
      visit(c);
      // Frontiers across impassable river cells are not in the border list; look one step out.
      if (c % w > 0) visit(c - 1);
      if (c % w < w - 1) visit(c + 1);
      if (c >= w) visit(c - w);
      if (c + w < len) visit(c + w);
    }
  } else {
    const alive = s.empires.filter((e) => e.alive).map((e) => e.id);
    for (const a of alive) for (const b of alive) check(a, b);
  }
  return { matrix, n };
}

export class GlMap {
  private gl: Ctx;
  private prog: WebGLProgram;
  private present: WebGLProgram;
  private pu: Record<string, WebGLUniformLocation | null>;
  private color: WebGLTexture;
  private fb: WebGLFramebuffer;
  private buf: WebGLBuffer;
  private vao: WebGLVertexArrayObject;
  private tex: Record<(typeof SAMPLERS)[number], WebGLTexture>;
  private u: Record<string, WebGLUniformLocation | null>;
  private palW = 0;
  private relW = 0;
  private scratch = new Uint8Array(0);

  /** Returns null when WebGL2 is unavailable, the shader fails, or the map exceeds the GPU texture limit. */
  static create(canvas: HTMLCanvasElement, w: number, h: number): GlMap | null {
    // Probe on a throwaway canvas first: once the real canvas holds a WebGL context it can
    // no longer fall back to 2D, so only claim it when the map and shader are known to work.
    if (!(canvas as HTMLCanvasElement & { __glMap?: boolean }).__glMap) {
      const probe = document.createElement("canvas").getContext("webgl2");
      if (!probe) return null;
      const max = probe.getParameter(probe.MAX_TEXTURE_SIZE) as number;
      let ok = w <= max && h <= max;
      if (ok) try { probe.deleteProgram(compile(probe)); probe.deleteProgram(compile(probe, PRESENT_FS)); } catch { ok = false; }
      probe.getExtension("WEBGL_lose_context")?.loseContext();
      if (!ok) return null;
    }
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) return null;
    (canvas as HTMLCanvasElement & { __glMap?: boolean }).__glMap = true;
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    if (w > max || h > max) return null;
    try { return new GlMap(gl, w, h); } catch { return null; }
  }

  private constructor(gl: Ctx, private w: number, private h: number) {
    this.gl = gl;
    this.prog = compile(gl);
    const p = this.prog;
    this.u = Object.fromEntries(["uMap", "uView", "uCanvas", "uFlip", "uSize", "uFlags", "uBridges", "uBorderK", "uRiver", ...SAMPLERS]
      .map((n) => [n, gl.getUniformLocation(p, n)]));
    this.present = compile(gl, PRESENT_FS);
    const q = this.present;
    this.pu = Object.fromEntries(["uMap", "uView", "uCanvas", "uFlip", "uColor"].map((n) => [n, gl.getUniformLocation(q, n)]));
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    this.buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    const make = (): WebGLTexture => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.tex = Object.fromEntries(SAMPLERS.map((n) => [n, make()])) as GlMap["tex"];
    gl.bindTexture(gl.TEXTURE_2D, this.tex.uBase); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.uStatic); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.uOwner); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16I, w, h);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.uUnrest); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, w, h);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.uSupplied); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, w, h);
    this.setPalette(new Uint8Array(4), new Int16Array(1));
    this.setRelations(new Uint8Array(1), 1);
    // Cached map colours, one texel per cell, filled by the composite pass.
    this.color = make();
    gl.bindTexture(gl.TEXTURE_2D, this.color); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    this.fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.color, 0);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!complete) throw new Error("framebuffer");
  }

  /** Upload a rectangle of a full-map typed array (row length = map width). */
  private sub(tex: WebGLTexture, data: ArrayBufferView, format: number, type: number, r?: CellRect) {
    const gl = this.gl;
    const x = r?.x0 ?? 0, y = r?.y0 ?? 0, rw = (r?.x1 ?? this.w) - x, rh = (r?.y1 ?? this.h) - y;
    if (rw <= 0 || rh <= 0) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, this.w);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, rw, rh, format, type, data);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  }

  /** Ground colours (RGBA per cell) — re-uploaded only when the theme changes. */
  setBase(rgba: Uint8ClampedArray | Uint8Array) {
    this.sub(this.tex.uBase, new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.length), this.gl.RGBA, this.gl.UNSIGNED_BYTE);
  }
  /** Terrain flags and relief from `staticLayer`. */
  setStatic(layer: Uint8Array) { this.sub(this.tex.uStatic, layer, this.gl.RGBA, this.gl.UNSIGNED_BYTE); }
  /** Ownership grid (country ID per cell, -1 = unclaimed); pass a rectangle for partial updates. */
  uploadOwner(owner: Int16Array, r?: CellRect) { this.sub(this.tex.uOwner, owner, this.gl.RED_INTEGER, this.gl.SHORT, r); }
  /** Connected-to-capital flags for the debug hatching. */
  uploadSupplied(supplied: Uint8Array, r?: CellRect) { this.sub(this.tex.uSupplied, supplied, this.gl.RED, this.gl.UNSIGNED_BYTE, r); }
  /** Unrest glow strength (0..1) per cell, quantised to a byte; only the given rectangle is converted. */
  uploadUnrest(unrest: Float32Array, revoltAt: number, r: CellRect) {
    if (this.scratch.length < unrest.length) this.scratch = new Uint8Array(unrest.length);
    const out = this.scratch, w = this.w;
    for (let y = r.y0; y < r.y1; y++) for (let i = y * w + r.x0, e = y * w + r.x1; i < e; i++) {
      const u = unrest[i];
      out[i] = u > 4 ? Math.round(Math.min(0.55, (u / revoltAt) * 0.55) * 255) : 0;
    }
    this.sub(this.tex.uUnrest, out, this.gl.RED, this.gl.UNSIGNED_BYTE, r);
  }

  /** Country colours (RGBA per ID) and bloc IDs (overlord or self). */
  setPalette(rgba: Uint8Array, blocs: Int16Array) {
    const gl = this.gl, n = blocs.length;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.uPal);
    if (n !== this.palW) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.uBloc);
    if (n !== this.palW) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16I, n, 1, 0, gl.RED_INTEGER, gl.SHORT, blocs);
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, 1, gl.RED_INTEGER, gl.SHORT, blocs);
    this.palW = n;
  }
  /** n×n matrix: row a, column b = 255 when a's armies may pass through b (allied ground). */
  setRelations(matrix: Uint8Array, n: number) {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.uTransit);
    if (n !== this.relW) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, matrix);
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RED, gl.UNSIGNED_BYTE, matrix);
    this.relW = n;
  }

  /** Recolour cells into the cached colour texture: the whole map, or only the given rectangles. */
  composite(style: GlMapStyle, rects?: readonly CellRect[]) {
    if (rects && !rects.length) return;
    const gl = this.gl, u = this.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    SAMPLERS.forEach((name, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[name]);
      gl.uniform1i(u[name], unit);
    });
    gl.uniform2f(u["uMap"], this.w, this.h);
    gl.uniform3f(u["uView"], 1, 0, 0);
    gl.uniform2f(u["uCanvas"], this.w, this.h);
    gl.uniform1f(u["uFlip"], 1);
    gl.uniform2i(u["uSize"], this.w, this.h);
    gl.uniform1i(u["uFlags"], style.flags);
    gl.uniform1i(u["uBridges"], style.bridges);
    gl.uniform1f(u["uBorderK"], style.borderK);
    gl.uniform3f(u["uRiver"], style.river[0], style.river[1], style.river[2]);
    if (!rects) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    else {
      // Framebuffer row r holds map row r, so cell rectangles are scissor boxes directly.
      gl.enable(gl.SCISSOR_TEST);
      for (const r of rects) {
        if (r.x1 <= r.x0 || r.y1 <= r.y0) continue;
        gl.scissor(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.disable(gl.SCISSOR_TEST);
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Present the cached colours through the camera: one texture lookup per screen pixel. */
  draw(v: View, dpr: number) {
    const gl = this.gl, c = gl.canvas as HTMLCanvasElement, u = this.pu;
    gl.viewport(0, 0, c.width, c.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.present);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.color);
    gl.uniform1i(u["uColor"], 0);
    gl.uniform2f(u["uMap"], this.w, this.h);
    gl.uniform3f(u["uView"], v.scale * dpr, v.ox * dpr, v.oy * dpr);
    gl.uniform2f(u["uCanvas"], c.width, c.height);
    gl.uniform1f(u["uFlip"], -1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  /** Read the cached cell colours back (row 0 = top of the map). For parity checks. */
  readCells(): Uint8Array {
    const gl = this.gl, out = new Uint8Array(this.w * this.h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.readPixels(0, 0, this.w, this.h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }

  dispose() {
    const gl = this.gl;
    for (const t of Object.values(this.tex)) gl.deleteTexture(t);
    gl.deleteTexture(this.color); gl.deleteFramebuffer(this.fb);
    gl.deleteBuffer(this.buf); gl.deleteVertexArray(this.vao); gl.deleteProgram(this.prog); gl.deleteProgram(this.present);
  }
}
