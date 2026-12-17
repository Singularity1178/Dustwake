import { GOLEM_GUARD_FIGHT as fight } from "./content/combat";
import type { Facing } from "./golem";
import type { Pen } from "./util";

const ink = "#171924", joint = "#303344", shade = "#454f64", slate = "#68778c";
const light = "#97aabc", edge = "#cfdbdb", blue = "#426bc1", navy = "#253e79", brass = "#e5b86b";
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => value * value * (3 - 2 * value);

export function guardGolemPose(motion: { facing: Facing; phase: number; moving: boolean; t: number; swing: number; punching?: boolean }) {
  const { facing, phase, moving, swing, punching } = motion;
  const walking = moving && (swing < 0 || punching);
  const stride = walking ? Math.sin(phase) : 0;
  const step = walking ? Math.cos(phase) : 0;
  const haul = punching ? 0 : smooth(clamp(swing / (fight.windup - 0.24)));
  const fall = punching ? 0 : clamp(1 + (swing - fight.windup) / 0.15) ** 2;
  const recover = smooth(clamp((swing - fight.windup - 0.17) / (fight.swing - fight.windup - 0.17)));
  const lift = haul * (1 - fall), slam = fall * (1 - recover);
  const { windup, swing: duration } = fight.advance;
  const drive = punching ? smooth(clamp(1 + (swing - windup) / 0.14)) : 0;
  const draw = punching ? smooth(clamp(swing / (windup - 0.18))) * (1 - drive) : 0;
  const punch = drive * (1 - smooth(clamp((swing - windup - 0.1) / (duration - windup - 0.1))));
  const dip = Math.round(3 * slam - lift + 2 * punch - draw) + (Math.abs(stride) > 0.82 ? 1 : 0);
  return { facing, stride, step, stance: walking ? Math.round(stride * 4) : 2, lift, slam, dip, draw, punch, arc: 4 * fall * (1 - fall) };
}

function plate(pen: Pen, left: number, top: number, width: number, height: number) {
  pen.r(left + 1, top, width - 2, height, ink);
  pen.r(left, top + 1, width, height - 2, ink);
  pen.r(left + 1, top + 1, width - 2, height - 2, shade);
  pen.r(left + 1, top + 1, width - 3, height - 3, slate);
  pen.r(left + 1, top + 1, width - 2, 1, light);
  pen.p(left + 1, top + 1, edge);
}

export function drawGuardGolem(pen: Pen, x: number, y: number, pose: ReturnType<typeof guardGolemPose>) {
  const { facing, stride, step, lift, slam, dip, arc, draw, punch } = pose;
  const side = facing === "left" || facing === "right", back = facing === "up";
  pen.ox = Math.round(x); pen.oy = Math.round(y); pen.flip = facing === "left";
  const center = side ? Math.round(3 * slam - lift + 3 * punch - draw) : Math.round(stride);
  const top = -17 + dip;

  for (const sign of [-1, 1]) {
    const leg = sign * (side ? pose.stance : 3);
    const sole = -Math.round(2 * Math.max(0, sign * step));
    pen.r(leg - 2, top + 8, 4, sole - top - 9, ink);
    pen.r(leg - 1, top + 8, 2, 5, joint);
    plate(pen, leg - 3, sole - 5, 6, 5);
    if (side) pen.r(leg + 2, sole - 3, 2, 3, ink);
    pen.r(leg - 2, sole - 2, side ? 5 : 4, 1, shade);
  }

  function arm(sign: number) {
    const far = side && sign < 0;
    const shoulder = center + (side ? (far ? 2 : -2) : sign * 8);
    const striking = sign === (back ? -1 : 1);
    const swing = sign * stride * (1 - draw - punch);
    const hand = side ? shoulder + Math.round(2 - swing * 3 + 3 * lift + 10 * slam + 5 * arc + (striking ? 14 * punch - 6 * draw : 3 * draw - 6 * punch))
      : center + sign * Math.round(9 - 3 * lift + (back ? 1 : -5) * slam + (striking ? 2 * draw - 2 * punch : 0));
    const jab = side ? -6 * draw - 5 * punch : (back ? -19 : 11) * punch - 5 * draw;
    const wrist = Math.round(-8 - 16 * lift + (back ? -10 : 5) * slam - swing + (striking ? jab : -3 * draw));
    const distance = Math.max(Math.abs(hand - shoulder), Math.abs(wrist - top - 2));
    for (let index = 0; index < distance; index += 2) {
      const ratio = index / distance;
      const ax = Math.round(shoulder + (hand - shoulder) * ratio);
      const ay = Math.round(top + 2 + (wrist - top - 2) * ratio);
      pen.r(ax - 2, ay - 2, 4, 4, ink);
      pen.r(ax - 1, ay - 1, 2, 2, joint);
    }
    plate(pen, shoulder - 4, top - 1, 8, 7);
    pen.r(shoulder - 3, top + 2, 6, 2, navy);
    pen.r(shoulder - 3, top + 2, 5, 1, blue);
    pen.p(shoulder - 1, top + 2, brass);
    const knuckle = !side && striking ? Math.round(2 * punch) : 0;
    plate(pen, hand - 3 - knuckle, wrist - 4, 6 + 2 * knuckle, 8);
    if (knuckle) pen.r(hand - 2 - knuckle, wrist + 2, 4 + 2 * knuckle, 1, blue);
    pen.r(hand - 2, wrist - 2, 4, 1, far ? joint : light);
    pen.r(hand - 2, wrist, 4, 2, far ? joint : shade);
    pen.r(hand - 1, wrist, 1, 2, ink);
    pen.p(hand + 1, wrist, ink);
  }

  const behind = back && (slam > 0 || punch > 0);
  if (side || behind) arm(-1);
  if (behind) arm(1);
  const half = side ? 5 : 7;
  plate(pen, center - half + 2, top + 6, half * 2 - 4, 6);
  plate(pen, center - half, top, half * 2, 9);
  pen.r(center - half + 1, top + 2, half * 2 - 2, 2, navy);
  pen.r(center - half + 2, top + 2, half * 2 - 4, 1, blue);
  if (back) {
    pen.r(center - 4, top + 3, 8, 5, joint);
    for (const offset of [-3, -1, 1]) pen.g(center + offset, top + 4, 1, 3, "#d44432");
  } else {
    const core = center + (side ? 4 : 0);
    pen.r(core - 3, top + 3, 6, 3, navy);
    pen.r(core - 2, top + 4, 4, 4, ink);
    pen.g(core - 1, top + 5, 2, 2, "#ff5235");
    pen.gp(core - 1, top + 5, "#ffcc81");
    pen.r(core - 1, top + 8, 2, 1, brass);
  }

  const helm = center + (side ? 2 : 0);
  plate(pen, helm - 5, top - 7, 10, 9);
  pen.r(helm - (side ? 5 : 2), top - 10, side ? 8 : 4, 4, ink);
  pen.r(helm - (side ? 4 : 1), top - 9, side ? 6 : 2, 3, navy);
  pen.r(helm - (side ? 4 : 1), top - 9, side ? 6 : 2, 1, blue);
  if (back) {
    pen.r(helm - 1, top - 6, 2, 6, shade);
    pen.p(helm - 1, top - 2, brass);
  } else {
    const eye = helm + (side ? 3 : 0);
    pen.r(helm + (side ? 0 : -4), top - 4, side ? 5 : 8, 3, ink);
    pen.r(helm + (side ? 0 : -4), top - 5, side ? 5 : 8, 1, light);
    pen.g(eye - 2, top - 3, 4, 1, "#ff3926");
    pen.g(eye - 1, top - 3, 2, 1, "#ffbc77");
    pen.r(eye - 1, top - 1, 2, 2, joint);
  }
  if (!behind) {
    if (!side) arm(-1);
    arm(1);
  }
}
