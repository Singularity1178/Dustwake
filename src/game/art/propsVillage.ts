import type { Pen } from "../util";
import type { PropArt } from "./common";
import { WD, GD, BN, IR } from "./palette";

const ink = "#191414";
const shadow = "rgba(0,0,0,0.32)";

export function hiveFlight(scene: CanvasRenderingContext2D, left: number, top: number, time: number, seed: number) {
  for (let bee = 0; bee < 3; bee++) {
    const beat = time * (2.1 + bee * 0.13) + seed + bee * 23;
    const east = Math.round(left + Math.cos(beat) * 12 + Math.sin(beat * 2.6) * 4);
    const south = Math.round(top - 12 + Math.sin(beat * 1.6) * 9 + Math.cos(beat * 4) * 2);
    scene.fillStyle = ink; scene.fillRect(east, south, 3, 2);
    scene.fillStyle = "#efbb44"; scene.fillRect(east + 1, south, 1, 1);
    if (Math.sin(beat * 28) > 0) { scene.fillStyle = "#d8ddbf"; scene.fillRect(east, south - 1, 2, 1); }
  }
}

export function eelRipple(scene: CanvasRenderingContext2D, left: number, top: number, time: number, seed: number) {
  const phase = time * 0.72 + seed;
  const east = Math.round(left + 8 * Math.cos(phase)), south = Math.round(top + Math.sin(phase) * 3);
  const direction = Math.sin(phase) < 0 ? 1 : -1;
  for (let segment = 0; segment < 13; segment++) {
    const offset = Math.round(Math.sin(phase * 11 - segment * 0.55) * (1 + segment / 9));
    scene.fillStyle = segment < 3 ? "#142e31" : "#1c3637";
    scene.fillRect(east - direction * segment, south + offset, 1, segment < 9 ? 2 : 1);
  }
  scene.fillStyle = "#588080"; scene.fillRect(east - 2, south + 3, 5, 1);
}

function trestle(pen: Pen, width: number, height: number) {
  pen.r(1, height - 4, width - 2, 4, shadow);
  for (const left of [4, width - 7]) {
    pen.r(left, height - 9, 4, 9, ink); pen.r(left + 1, height - 7, 2, 6, WD.l);
  }
  pen.r(1, height - 12, width - 2, 7, ink); pen.r(2, height - 11, width - 4, 4, WD.l);
  pen.r(2, height - 11, width - 4, 1, WD.h); pen.r(2, height - 8, width - 4, 2, WD.d);
}

function tradePlate(pen: Pen, variant: number) {
  pen.r(2, 4, 20, 14, WD.o); pen.r(3, 5, 18, 12, WD.h); pen.r(4, 6, 16, 10, ["#59351b", "#3e4b2e", "#1c3e4b"][variant]);
  for (const col of [3, 20]) { pen.p(col, 5, BN.m); pen.p(col, 16, WD.d); }
  if (variant === 0) {
    pen.r(8, 7, 3, 3, BN.l); pen.r(12, 7, 3, 3, BN.l); pen.r(7, 10, 10, 4, GD.l);
    for (const col of [9, 12, 15]) pen.r(col, 10, 1, 4, ink);
  } else if (variant === 1) {
    pen.r(7, 9, 8, 5, BN.l); pen.r(9, 8, 5, 2, BN.l); pen.r(14, 9, 3, 3, WD.o);
    pen.p(8, 14, BN.m); pen.p(13, 14, BN.m);
  } else {
    for (let col = 0; col < 12; col++) pen.r(6 + col, 10 + Math.round(Math.sin(col * 0.58) * 2), 1, 2, "#84cccd");
    pen.r(15, 8, 3, 3, "#84cccd"); pen.p(16, 8, ink);
  }
}

export const VILLAGE_ART: Record<string, PropArt> = {
  fingerpost: (variant, _alt, make) => make(24, 29, (pen) => {
    pen.r(6, 26, 13, 3, shadow); pen.r(9, 1, 6, 27, WD.o); pen.r(10, 2, 4, 25, WD.m); pen.r(10, 2, 1, 24, WD.h);
    tradePlate(pen, variant);
    pen.r(10, 20, 4, 2, [GD.l, BN.l, "#84cccd"][variant]);
  }),
  tradeplate: (variant, _alt, make) => make(24, 20, (pen) => {
    pen.r(6, 1, 12, 2, WD.d); pen.r(9, 2, 6, 3, WD.o);
    tradePlate(pen, variant);
  }),
  burn: (_variant, _alt, make) => make(42, 28, (pen, rng) => {
    pen.r(2, 21, 38, 7, shadow);
    for (let row = 0; row < 21; row++) {
      const span = Math.floor(19 * Math.sqrt(1 - Math.pow((row - 16) / 17, 2)));
      pen.r(20 - span, row + 4, span * 2 + 2, 2, ink);
      for (let col = -span; col < span; col++) {
        const light = row + col * 0.35 + rng() * 6;
        pen.p(21 + col, row + 4, light < 6 ? "#827362" : light < 12 ? "#5a5247" : light < 19 ? "#463c35" : "#2c2827");
      }
    }
    for (const left of [5, 11, 18, 25, 32]) {
      pen.r(left, 19, 3, 7, WD.o); pen.r(left, 18, 2, 6, WD.l); pen.r(left, 18, 2, 1, WD.h);
    }
    pen.r(17, 3, 9, 4, ink); pen.r(18, 3, 7, 1, IR.m);
    for (const left of [9, 22, 29]) { pen.r(left, 16, 2, 3, ink); pen.g(left, 18, 1, 1, "#ed7529"); }
  }),
  skep: (variant, _alt, make) => make(20, 21, (pen) => {
    pen.r(1, 17, 18, 4, shadow); pen.r(1, 15, 18, 3, ink); pen.r(2, 15, 16, 1, WD.h);
    for (const left of [3, 15]) pen.r(left, 17, 2, 3, WD.d);
    for (let row = 0; row < 7; row++) {
      const span = [2, 4, 5, 6, 6, 7, 7][row], top = row * 2 + 2;
      pen.r(9 - span, top - 1, span * 2 + 2, 3, ink); pen.r(10 - span, top, span * 2, 2, GD.d);
      pen.r(10 - span, top, span * 2 - 1, 1, GD.m); pen.r(10 - span, top, span, 1, variant === 1 ? "#c7a85e" : GD.l);
    }
    pen.r(8, 12, 4, 3, WD.o); pen.r(7, 15, 6, 1, WD.h);
  }),
  honeybench: (_variant, _alt, make) => make(30, 23, (pen) => {
    trestle(pen, 30, 23);
    for (const left of [3, 11, 19]) {
      const top = left === 11 ? 1 : 4;
      pen.r(left + 1, top, 6, 13 - top, ink); pen.r(left, top + 3, 8, 9 - top, WD.o);
      pen.r(left + 1, top + 3, 6, 8 - top, "#b4621c"); pen.r(left + 1, top + 3, 3, 8 - top, "#e2992d");
      pen.r(left + 1, top, 6, 2, BN.m); pen.r(left + 2, top + 4, 1, 2, "#ffda63");
    }
  }),
  clip: (_variant, _alt, make) => make(25, 19, (pen, rng) => {
    pen.r(0, 13, 25, 6, shadow); pen.r(1, 4, 23, 13, ink); pen.r(3, 2, 19, 16, ink);
    for (let col = 2; col < 23; col++) for (let row = 3; row <= 16; row++) {
      const level = row + (col > 18 ? 4 : 0) + rng() * 4;
      pen.p(col, row, level < 10 ? "#e3daca" : level < 16 ? BN.m : BN.d);
    }
    for (const col of [6, 17]) { pen.r(col, 2, 2, 16, WD.d); pen.r(col, 3, 1, 13, WD.h); }
    pen.r(2, 8, 21, 1, "#5a7686"); pen.r(11, 7, 3, 3, "#395971");
  }),
  meatstall: (_variant, _alt, make) => make(36, 32, (pen) => {
    trestle(pen, 36, 32);
    for (const col of [3, 30]) { pen.r(col, 6, 3, 16, WD.o); pen.r(col + 1, 6, 1, 14, WD.h); }
    for (const col of [8, 16, 24]) {
      pen.r(col + 2, 9, 1, 5, BN.l); pen.r(col + 1, 12, 4, 6, "#7a3126"); pen.r(col, 14, 6, 4, "#a94d38");
      pen.r(col + 1, 15, 2, 2, "#d7835f"); pen.r(col + 1, 18, 4, 1, "#633228");
    }
    pen.r(1, 1, 34, 9, ink);
    for (let col = 2; col < 34; col += 4) {
      const red = col % 8 === 2;
      pen.r(col, 2, 4, 6, red ? "#a74839" : "#d5b876"); pen.r(col, 8, 4, 3, red ? "#682b24" : "#96723f");
    }
  }),
  bulrush: (variant, _alt, make) => make(20, 23, (pen, rng) => {
    pen.r(2, 20, 16, 2, "#263e32");
    for (let stalk = 0; stalk < 13; stalk++) {
      const base = 4 + Math.floor(rng() * 12), tall = stalk % 4 === 0, length = tall ? 13 + variant : 4 + Math.floor(rng() * 10);
      const sway = (rng() - 0.5) * (tall ? 4 : 12);
      for (let row = 0; row <= length; row++) pen.p(base + Math.round(sway * (row / length) ** 2), 20 - row, ["#435627", "#6e8032", "#a09a46"][stalk % 3]);
      if (tall) { pen.r(base + Math.round(sway), 16 - length, 2, 5, "#673e21"); pen.r(base + Math.round(sway), 16 - length, 1, 3, "#ad7834"); }
    }
  }),
  mooring: (_variant, _alt, make) => make(9, 17, (pen) => {
    pen.r(0, 13, 9, 4, shadow); pen.r(1, 1, 7, 15, WD.o); pen.r(2, 2, 5, 13, WD.m); pen.r(2, 2, 2, 12, WD.l);
    pen.r(2, 1, 5, 3, WD.h); pen.p(4, 2, WD.m); pen.r(1, 6, 7, 3, GD.d); pen.r(1, 6, 6, 1, BN.m);
  }),
  eelpot: (_variant, _alt, make) => make(21, 14, (pen) => {
    pen.r(1, 10, 19, 4, shadow); pen.r(2, 1, 16, 12, WD.o); pen.r(1, 3, 19, 8, WD.d);
    for (let row = 2; row < 12; row += 2) pen.r(3, row, 14, 1, row < 6 ? "#b48b52" : WD.l);
    for (const col of [4, 9, 14]) pen.r(col, 1, 1, 12, GD.d);
    pen.r(14, 3, 5, 8, WD.h); pen.r(15, 4, 3, 6, ink); pen.r(15, 5, 1, 3, "#425544");
  }),
  smokehouse: (_variant, _alt, make) => make(34, 24, (pen) => {
    pen.r(1, 19, 32, 5, shadow); pen.r(5, 18, 24, 4, IR.d);
    for (let col = 6; col < 29; col += 4) pen.g(col, 19, 2, 1, "#c05123");
    for (const col of [2, 29]) { pen.r(col, 0, 3, 23, WD.o); pen.r(col, 0, 1, 22, WD.h); }
    pen.r(1, 2, 32, 3, WD.m); pen.r(1, 2, 32, 1, WD.h);
    for (let col = 7; col < 29; col += 4) {
      pen.p(col, 4, BN.l);
      for (let row = 5; row < 16 + col % 3; row++) {
        const left = col + Math.round(Math.sin(row / 2 + col));
        pen.r(left, row, 2, 1, WD.o); pen.p(left, row, row < 13 ? "#bb783d" : "#88512d");
      }
    }
  }),
  reedshock: (variant, _alt, make) => make(19, 26, (pen, rng) => {
    pen.r(1, 21, 17, 5, shadow);
    for (let col = -7; col <= 7; col++) {
      const start = 1 + Math.floor(rng() * 5);
      for (let row = start; row < 24; row++) {
        const flare = 0.54 + Math.abs(row - 12) / 25;
        pen.p(9 + Math.round(col * flare), row, ["#a37c36", "#857237", "#ccb354", "#706029"][(col + variant + 8) % 4]);
      }
    }
    for (const row of [9, 16]) { pen.r(4, row, 11, 2, WD.d); pen.r(4, row, 8, 1, WD.h); }
  }),
  punt: (_variant, _alt, make) => make(42, 17, (pen) => {
    for (let row = 0; row < 13; row++) {
      const inset = Math.round(Math.abs(row - 5) ** 1.3 * 0.8);
      pen.r(inset, row + 2, 42 - inset * 2, 2, ink);
      pen.r(inset + 1, row + 2, 40 - inset * 2, 1, row === 0 || row === 10 ? WD.h : row < 4 || row > 10 ? WD.d : WD.m);
    }
    for (const col of [10, 28]) { pen.r(col, 3, 4, 9, WD.o); pen.r(col, 3, 3, 8, WD.h); }
    for (let col = 3; col < 39; col++) pen.p(col, 3 + Math.floor(col / 4), "#b89561");
  }),
};
