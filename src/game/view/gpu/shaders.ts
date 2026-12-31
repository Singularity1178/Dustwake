// The shaders of the GPU lighting pass (view/gpu/gpuLighting.ts): GLSL ES 3.00, for WebGL2.
//
// Each one is the per-pixel loop of the CPU engine (light.ts: Lighting, view/shadows.ts: ShadowPass), written out for
// one pixel. They read pixels by index (texelFetch), never by filtered lookup, and work in the same units as the CPU
// code (albedo and emissive 0..255, light 0..~1.7, masks 0..1), so the two engines draw the same picture: the CPU
// one stays the reference (the snapshot tests hold it), and `scripts/gpuCheck.mjs` compares the two frame by frame.
//
// Every framebuffer texture keeps row 0 at the top of the view, like the typed arrays do. Only the last pass, drawn
// onto the canvas itself, flips (`uFlip`), because a canvas's row 0 is its bottom row.
//
// The numbers shared with the CPU engine (the tile size, the dither matrix, the bloom's knee and cap) are written
// into the source from the engine's own constants, so they cannot drift apart.
import { TS } from "../../content/tiles";
import { BAYER, BLOOM_KNEE, BLOOM_CAP, SHADOW_EYE, ZONE } from "../../light";

/** A number as a GLSL float literal. */
const fl = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

const FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

/** One triangle over the whole target. */
export const VS_FULL = `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

/** What kind of receiver a pixel is, 0..3, from the receiver map. */
const RC = `int rcAt(ivec2 q) { return int(texelFetch(uRecv, q, 0).r * 255.0 + 0.5); }
`;

// ---------------------------------------------------------------- the receiver map (ShadowPass.receivers)
/**
 * Floor, sprite, wall face or wall top. A pixel the frame's sprites changed (the scene now against the ground as it
 * was before anything stood on it) is a sprite; otherwise the ground layer's own class says (`uCls`: ShadowPass.classes).
 */
export const FS_RECV = `${FRAG}
uniform sampler2D uGround;
uniform sampler2D uScene;
uniform sampler2D uCls;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  // (a wall's top laid over itself, half clear, may come out a shade off: shadows.ts: differs)
  bool sprite = any(greaterThan(abs(texelFetch(uGround, p, 0).rgb - texelFetch(uScene, p, 0).rgb), vec3(2.5 / 255.0)));
  o = vec4(sprite ? 1.0 / 255.0 : texelFetch(uCls, p, 0).r, 0.0, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------- the lamps (Lighting.accumulate + falloff)
/** One instance per light: a quad over the light's reach. */
export const VS_LIGHT = `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPosRad;   // x, y, radius, n (the side of its visibility grid)
layout(location = 2) in vec4 aColor;    // r, g, b (times its strength), and their sum
layout(location = 3) in vec4 aGrid;     // the grid's origin in tiles (ox, oy), and its place in the atlas (x, y)
layout(location = 4) in vec4 aCover;    // the shut roof it stands under (x0, y0, x1, y1): none of its light is seen in there
uniform vec2 uCam;
uniform vec2 uView;
flat out vec4 vPosRad;
flat out vec4 vColor;
flat out vec4 vGrid;
flat out vec4 vCover;
void main() {
  vec2 lo = floor(aPosRad.xy - aPosRad.z - uCam);
  vec2 hi = ceil(aPosRad.xy + aPosRad.z - uCam) + 1.0;
  vec2 px = mix(lo, hi, aCorner);
  vPosRad = aPosRad; vColor = aColor; vGrid = aGrid; vCover = aCover;
  gl_Position = vec4(px / uView * 2.0 - 1.0, 0.0, 1.0);
}
`;

/**
 * A light's falloff at one pixel, added to the sum (the blend is additive): (1 - d/r)^2 times its traced visibility,
 * blended between the tiles and eased. With `dir`, the second output gathers where the light comes from (surface
 * relief): the light-weighted sum of vectors toward the lights.
 */
export const fsLight = (dir: boolean) => `${FRAG}
uniform sampler2D uVis;
uniform vec2 uCam;
flat in vec4 vPosRad;
flat in vec4 vColor;
flat in vec4 vGrid;
flat in vec4 vCover;
layout(location = 0) out vec4 oLight;
${dir ? "layout(location = 1) out vec4 oDir;" : ""}
float visAt(ivec2 g) { return texelFetch(uVis, ivec2(vGrid.zw) + g, 0).r; }
void main() {
  vec2 w = floor(gl_FragCoord.xy) + uCam;
  vec2 d = w - vPosRad.xy;
  float rad = vPosRad.z, n = vPosRad.w, d2 = dot(d, d);
  if (d2 >= rad * rad) discard;
  if (all(greaterThanEqual(w, vCover.xy)) && all(lessThan(w, vCover.zw))) discard;
  vec2 g = w / ${fl(TS)} - 0.5 - vGrid.xy;
  vec2 g0 = floor(g);
  if (g0.x < 0.0 || g0.y < 0.0 || g0.x >= n - 1.0 || g0.y >= n - 1.0) discard;
  vec2 f = g - g0;
  ivec2 gi = ivec2(g0);
  float a0 = visAt(gi), a1 = visAt(gi + ivec2(1, 0)), b0 = visAt(gi + ivec2(0, 1)), b1 = visAt(gi + ivec2(1, 1));
  float v = (a0 + (a1 - a0) * f.x) * (1.0 - f.y) + (b0 + (b1 - b0) * f.x) * f.y;
  if (v <= 0.001) discard;
  v = v * v * (3.0 - 2.0 * v);
  float dist = sqrt(d2);
  float fall = 1.0 - dist / rad;
  fall = fall * fall * v;
  oLight = vec4(vColor.rgb * fall, 0.0);
${dir ? `  float wgt = fall / (dist + 4.0) * vColor.a;
  oDir = vec4(-d.x * wgt, -d.y * wgt, 0.0, 0.0);` : ""}
}
`;

// ---------------------------------------------------------------- sprites' shade and relief (ShadowPass.surface)
/**
 * Per pixel, into (r, g, b): the building shadow a sprite pixel stands in (the sun mask, as the walls and houses left
 * it, on the ground just under the lowest pixel of its column of sprite), and the surface normal (x, y; -127..127).
 */
export const FS_SURF = `${FRAG}
uniform sampler2D uRecv;
uniform sampler2D uWallSun;
uniform ivec2 uSize;
uniform bool uFoot;
uniform bool uRelief;
out vec4 o;
${RC}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int r = rcAt(p);
  float spr = 0.0, nx = 0.0, ny = 0.0;
  if (r == 1) {
    if (uFoot) {
      int y = p.y;
      for (int i = 0; i < uSize.y; i++) {
        if (y + 1 >= uSize.y) break;
        if (rcAt(ivec2(p.x, y + 1)) != 1) break;
        y++;
      }
      spr = texelFetch(uWallSun, ivec2(p.x, min(uSize.y - 1, y + 2)), 0).r;
    }
    if (uRelief) {
      // the run of sprite pixels along this row (rounded across it), and how far below the sprite's top edge this is
      int a = p.x, b = p.x;
      for (int i = 0; i < uSize.x; i++) { if (a - 1 < 0) break; if (rcAt(ivec2(a - 1, p.y)) != 1) break; a--; }
      for (int i = 0; i < uSize.x; i++) { if (b + 1 >= uSize.x) break; if (rcAt(ivec2(b + 1, p.y)) != 1) break; b++; }
      int dn = 0;
      for (int i = 0; i < 22; i++) { int yy = p.y - 1 - i; if (yy < 0) break; if (rcAt(ivec2(p.x, yy)) != 1) break; dn++; }
      float rw = float(b - a + 1), mid = float(a + b) * 0.5;
      float inv = rw > 1.0 ? 0.74 / max(1.2, rw * 0.5) : 0.0;
      float vx = clamp((float(p.x) - mid) * inv, -0.82, 0.82);
      float vy = dn == 0 ? -0.68 : (dn == 1 ? -0.36 : min(0.42, -0.22 + min(1.0, float(dn) / 22.0) * 0.64));
      nx = trunc(vx * 127.0);
      ny = trunc(vy * 127.0);
    }
  } else if (uRelief) {
    if (r == 2) ny = 74.0;
    else if (r == 3) ny = -36.0;
  }
  o = vec4(spr, nx, ny, 0.0);
}
`;

/** One instance per house in view: its rect (the normals of its front and roof go over the tiles' own). */
export const VS_ROOF = `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aBox;    // x, y (view px), w, h
layout(location = 2) in vec4 aRoof;   // roof depth, the ridge's row, ridge runs north-south, flat (1) + twice how far the eaves hang out
uniform vec2 uView;
flat out vec4 vBox;
flat out vec4 vRoof;
void main() {
  float ov = floor(aRoof.w * 0.5);
  vec2 lo = floor(aBox.xy - vec2(ov, 0.0));
  vec2 hi = ceil(aBox.xy + aBox.zw + vec2(ov, 0.0));
  vec2 px = mix(lo, hi, aCorner);
  vBox = aBox; vRoof = aRoof;
  gl_Position = vec4(px / uView * 2.0 - 1.0, 0.0, 1.0);
}
`;

/** A house's front faces the street; its roof slopes away from the ridge. Written to the normal only (g, b). */
export const FS_ROOF = `${FRAG}
uniform sampler2D uRecv;
flat in vec4 vBox;
flat in vec4 vRoof;
out vec4 o;
${RC}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (rcAt(p) < 2) discard;
  vec2 l = vec2(p) - vBox.xy;
  float nx = 0.0, ny = 0.0;
  if (l.y >= vRoof.x) { ny = 76.0; nx = l.x < 3.0 ? -42.0 : (l.x >= vBox.z - 3.0 ? 42.0 : 0.0); }
  else if (mod(vRoof.w, 2.0) > 0.5) { ny = -24.0; }
  else if (vRoof.z > 0.5) { nx = l.x < vBox.z * 0.5 ? -58.0 : 58.0; ny = 18.0; }
  else { ny = l.y < vRoof.y ? -56.0 : 46.0; }
  o = vec4(0.0, nx, ny, 0.0);
}
`;

// ---------------------------------------------------------------- the bloom (Lighting.bloomFrom)
/**
 * The emissive layer above the knee, quartered: all 16 pixels of each world-aligned 4x4 cell, as the CPU pass reads
 * it (0..255), so 1-px emissive strokes never flicker or step when the camera moves.
 */
export const FS_BLOOM_DOWN = `${FRAG}
uniform sampler2D uEmit;
uniform ivec2 uSize;
uniform ivec2 uCam;
out vec4 o;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  ivec2 bo = uCam & 3;
  vec3 acc = vec3(0.0);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    ivec2 q = c * 4 - bo + ivec2(i, j);
    if (q.x < 0 || q.y < 0 || q.x >= uSize.x || q.y >= uSize.y) continue;
    vec3 e = floor(texelFetch(uEmit, q, 0).rgb * 255.0 + 0.5);
    float mx = max(e.r, max(e.g, e.b));
    if (mx > ${fl(BLOOM_KNEE)}) acc += e * ((mx - ${fl(BLOOM_KNEE)}) / mx);
  }
  o = vec4(acc, 0.0);
}
`;

/**
 * One direction of a 5-tap box at quarter size, edges clamped, scaled by `uK`. The alpha it writes is the brightest
 * channel (the compose adds no bloom where that is faint). `fold`: the last pass of the wide halo, which lays the
 * wide halo into the tight one (`uBase`) so the compose reads one texture.
 */
export const fsBlur = (fold: boolean) => `${FRAG}
uniform sampler2D uSrc;
${fold ? "uniform sampler2D uBase;" : ""}
uniform ivec2 uBSize;
uniform ivec2 uStep;
uniform float uK;
out vec4 o;
float max3(vec3 v) { return max(v.r, max(v.g, v.b)); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 hi = uBSize - 1;
  vec3 s = vec3(0.0);
  for (int k = -2; k <= 2; k++) s += texelFetch(uSrc, clamp(p + uStep * k, ivec2(0), hi), 0).rgb;
  s *= uK;
${fold ? `  vec3 base = texelFetch(uBase, p, 0).rgb;
  o = vec4(base + s * 0.55, max(max3(base), max3(s) * 2.0));` : `  o = vec4(s, max3(s));`}
}
`;

// ---------------------------------------------------------------- the compose (Lighting.compose / composeFx / composeEpic)
/**
 * The lit frame. `uMode` 0 is the classic compose (the ambient plus the lamps, in dithered steps, clipped at 1.5);
 * 1 is the full compose with whichever of the shadow masks, the sprites' shade, the relief, the sky / sun split, the
 * vignette and the bloom the frame has (the flags).
 */
export const FS_COMPOSE = `${FRAG}
uniform sampler2D uScene;
uniform sampler2D uEmit;
uniform sampler2D uLight;
uniform sampler2D uDir;
uniform sampler2D uRecv;
uniform sampler2D uSun;
uniform sampler2D uLamp;
uniform sampler2D uAo;
uniform sampler2D uSurf;
uniform sampler2D uBloom;
uniform sampler2D uZone;
uniform ivec2 uSize;
uniform ivec2 uBSize;
uniform ivec2 uCam;
uniform bool uFlip;
uniform int uMode;
uniform vec3 uAmb;
uniform float uSteps;
uniform float uGain;
uniform bool uHasSun;
uniform bool uHasLamp;
uniform bool uHasAo;
uniform bool uHasSpr;
uniform bool uHasNorm;
uniform bool uHasBloom;
uniform bool uVignette;
uniform bool uSplit;
uniform float uSunK;
uniform float uLampK;
uniform float uAoK;
uniform float uSprK;
uniform float uBloomK;
uniform vec4 uAoBy;
uniform vec2 uSunDir;
uniform vec3 uSky;
uniform vec3 uDirect;
uniform bool uHasZone;
uniform vec3 uRoomAmb;
uniform float uRoomGain;
out vec4 o;
const float BAYER[16] = float[16](${BAYER.map(fl).join(", ")});
${RC}
// a soft shoulder: past a little over full brightness light keeps rising, ever more slowly, to about 1.7 (in the
// same 1/512 steps as the CPU engine's table)
float shoulder(float l) {
  if (l <= 1.1) return l;
  float i = l < 9.0 ? floor((l - 1.1) * 512.0) : 4095.0;
  return 1.1 + 0.6 * (1.0 - exp(-((i + 0.5) / 512.0) * 1.6667));
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (uFlip) p.y = uSize.y - 1 - p.y;
  vec3 scene = floor(texelFetch(uScene, p, 0).rgb * 255.0 + 0.5);
  vec3 emit = floor(texelFetch(uEmit, p, 0).rgb * 255.0 + 0.5);
  int rc = uMode == 0 ? 0 : rcAt(p);
  // under a roof, on one, or the upper part of a wall's face (light.ts: ZONE)
  int zone = uHasZone ? int(texelFetch(uZone, p, 0).r * 255.0 + 0.5) : 0;
  if (rc == 1) zone &= ${ZONE.room};
  bool inside = (zone & ${ZONE.room}) != 0;
  vec3 ambient = inside ? uRoomAmb : uAmb;
  float gain = (zone & ${ZONE.roof}) != 0 ? 0.0 : (inside ? uRoomGain : uGain);
  ivec2 lp = ivec2(p.x, min(p.y + (zone >> 3), uSize.y - 1));
  vec3 lit = texelFetch(uLight, lp, 0).rgb;
  ivec2 bo = uCam & 3;
  float bay = BAYER[((p.y + bo.y) & 3) * 4 + ((p.x + bo.x) & 3)];
  // the dithered band each channel falls in, a whole number: the light is band / steps
  vec3 band;
  if (uMode == 0) {
    band = min(floor((ambient + lit * gain) * uSteps + bay), vec3(1.5 * uSteps));
  } else {
    // the shadow this pixel stands in: the floor's own, or for a sprite the one at its foot
    float s = 0.0;
    if (uHasSun && !inside) {
      if (rc == 0) s = texelFetch(uSun, p, 0).r * uSunK;
      else if (uHasSpr && rc == 1) s = texelFetch(uSurf, p, 0).r * uSprK;
    }
    // which way it faces the sun (walls, roofs, sprites)
    vec2 nrm = vec2(0.0);
    float sunN = 1.0;
    if (uHasNorm && rc != 0) {
      nrm = texelFetch(uSurf, p, 0).gb / 127.0;
      if (!inside) sunN = clamp(1.0 + 0.45 * dot(nrm, uSunDir), 0.6, 1.3);
    }
    vec3 a;
    if (uSplit && !inside) {
      float kd = (1.0 - s) * sunN, ks = 1.0 - s * 0.12;
      a = uSky * ks + uDirect * kd;
    } else {
      a = ambient;
      if (s > 0.0) a *= vec3(1.0 - s, 1.0 - s * 0.94, 1.0 - s * 0.8);
      if (sunN != 1.0) a *= 1.0 + (sunN - 1.0) * 0.5;
    }
    float lf = gain;
    // (the lamps' shadows: uLamp is the light they keep off; the darker, the more of the light there is their own lamp's: light.ts, unshadowed)
    vec3 lamps = lit;
    if (uHasLamp && rc == 0) {
      vec3 b = min(texelFetch(uLamp, p, 0).rgb, lit);
      vec3 left = lit - uLampK * ${fl(1 + SHADOW_EYE)} * b * lit / max(b + ${fl(SHADOW_EYE)} * lit, vec3(1e-20));
      lamps = mix(lit, left, vec3(greaterThan(b, vec3(0.0))));
    }
    // which way it faces the lamps
    if (uHasNorm && rc != 0) {
      float tot = lit.r + lit.g + lit.b;
      if (tot > 0.004) lf *= clamp(1.0 + 0.55 * (dot(nrm, texelFetch(uDir, lp, 0).rg) / tot), 0.5, 1.45);
    }
    vec3 l = a + lamps * lf;
    float m = 1.0;
    if (uHasAo) m -= texelFetch(uAo, p, 0).r * uAoK * uAoBy[rc];
    if (uVignette) {
      vec2 dv = (vec2(p) + 0.5) / vec2(uSize) * 2.0 - 1.0;
      float t = clamp((sqrt(dv.x * dv.x * 0.85 + dv.y * dv.y * 1.1) - 0.45) / 0.85, 0.0, 1.0);
      m *= 1.0 - 0.12 * t * t * (3.0 - 2.0 * t);
    }
    l *= m;
    l = vec3(shoulder(l.r), shoulder(l.g), shoulder(l.b));
    band = floor(l * uSteps + bay);
    if (uHasBloom) {
      // the quarter-size halo, read between its four nearest world-aligned cells (capped: a broad bright glow gets a halo, not a white-out)
      vec2 f = (vec2(p + bo) + 0.5) / 4.0 - 0.5;
      ivec2 b0 = clamp(ivec2(floor(f)), ivec2(0), max(ivec2(0), uBSize - 2));
      vec2 w = clamp(f - vec2(b0), 0.0, 1.0);
      vec4 t00 = texelFetch(uBloom, b0, 0), t01 = texelFetch(uBloom, b0 + ivec2(1, 0), 0);
      vec4 t10 = texelFetch(uBloom, b0 + ivec2(0, 1), 0), t11 = texelFetch(uBloom, b0 + ivec2(1, 1), 0);
      if (max(max(t00.a, t01.a), max(t10.a, t11.a)) > 0.6) {
        vec3 glow = (t00.rgb * ((1.0 - w.x) * (1.0 - w.y)) + t01.rgb * (w.x * (1.0 - w.y)) + t10.rgb * ((1.0 - w.x) * w.y) + t11.rgb * (w.x * w.y)) * uBloomK;
        emit += min(glow, vec3(${fl(BLOOM_CAP)}));
      }
    }
  }
  // Albedo times band is a whole number, so a level that lands exactly halfway between two is exactly halfway here
  // too, and goes to the even one, as the CPU engine's Uint8ClampedArray does.
  o = vec4(roundEven(scene * band / uSteps + emit) / 255.0, 1.0);
}
`;
