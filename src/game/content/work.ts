// Work types (data): the columns of the Work menu's Priorities (view/workUi.ts) and what Auto-Work chooses between
// (sim/autoWork.ts).
//
// ORDER MATTERS: it is the order of the columns, and between work types given the same number the one further left
// goes first. It runs: the keeper's own orders, then safety and food, then building, then raw materials, then what
// is made from them (ore is smelted before it is smithed), and carrying things about last.
//
// Adding a work type is one row here (priorities are saved by id, so old saves simply have no number for it). One
// with no `auto` shows in the menu and takes a number, but Auto-Work passes over it until it is built.
import type { ToolType } from "./tools";

/**
 * How Auto-Work does a work type.
 *   harvest    works whatever that tool type works (content/harvest.ts).
 *   construct  sees to blueprints, and to what is marked to be taken apart, fetching the materials (sim/constructing.ts).
 */
export type AutoRule = { kind: "harvest"; tool: ToolType } | { kind: "construct" };

export interface WorkTypeDef {
  id: string;
  /** Mixed case: shown as written. */
  name: string;
  desc: string;
  /** 11x11 pixel art: "#" the icon's colour, "+" its shade, "." nothing (as the rail's icons, ui/menus.ts). */
  icon: readonly string[];
  color: string;
  shade: string;
  auto?: AutoRule;
}

export const PRIORITY_MAX = 9;

export const WORK_TYPES: readonly WorkTypeDef[] = [
  {
    id: "custom", name: "Custom", desc: "Carry out your own custom orders.", color: "#f0d870", shade: "#a8883c",
    icon: [
      ".....#.....",
      ".....#.....",
      "....###....",
      "....###....",
      "###########",
      ".####+####.",
      "..##+++##..",
      "..###+###..",
      ".###...###.",
      ".##.....##.",
      ".#.......#.",
    ],
  },
  {
    id: "guarding", name: "Guarding", desc: "Keep watch and defend a place.", color: "#8ab0e8", shade: "#e8e0c8",
    icon: [
      "...........",
      ".#########.",
      ".###+++###.",
      ".##++#++##.",
      ".##+###+##.",
      ".##++#++##.",
      "..##+++##..",
      "..#######..",
      "...#####...",
      "....###....",
      ".....#.....",
    ],
  },
  {
    id: "cooking", name: "Cooking", desc: "Prepare meals.", color: "#e89868", shade: "#d8d8e0",
    icon: [
      "...+..+....",
      "....+..+...",
      "...+..+....",
      "...........",
      ".#########.",
      "###########",
      ".#########.",
      ".#########.",
      ".#########.",
      "..#######..",
      "...........",
    ],
  },
  {
    id: "constructing", name: "Constructing", desc: "Bring materials to blueprints and build them. Take apart what is marked.", color: "#d07858", shade: "#8a4a38",
    auto: { kind: "construct" },
    icon: [
      "...........",
      "####.#####.",
      "####.#####.",
      "...........",
      "##.#####.##",
      "##.#####.##",
      "...........",
      "####.#####.",
      "####.#####.",
      "...........",
      "##.#####.##",
    ],
  },
  {
    id: "digging", name: "Digging", desc: "Dig out earth and buried ways.", color: "#c8a878", shade: "#8a6a44",
    icon: [
      "....+++....",
      "....+.+....",
      "....+++....",
      ".....+.....",
      ".....+.....",
      ".....+.....",
      "...#####...",
      "...#####...",
      "...#####...",
      "....###....",
      ".....#.....",
    ],
  },
  {
    id: "mining", name: "Mining", desc: "Break rocks and iron veins for stone and ore.", color: "#c4ccd8", shade: "#a8743c",
    auto: { kind: "harvest", tool: "pickaxe" },
    icon: [
      "...........",
      "..######...",
      ".....####..",
      "......+###.",
      ".....+..##.",
      "....+...##.",
      "...+.....#.",
      "..+......#.",
      ".+.........",
      "+..........",
      "...........",
    ],
  },
  {
    id: "lumbering", name: "Lumbering", desc: "Fell trees and break up fallen logs for wood.", color: "#8ccf84", shade: "#a8743c",
    auto: { kind: "harvest", tool: "axe" },
    icon: [
      "......##...",
      ".....####..",
      "....######.",
      "...#####+##",
      "....###+##.",
      ".....#+....",
      ".....+.....",
      "....+......",
      "...+.......",
      "..+........",
      ".+.........",
    ],
  },
  {
    id: "smelting", name: "Smelting", desc: "Turn ore into ingots at a smelter.", color: "#ff8a40", shade: "#ffe070",
    icon: [
      ".....#.....",
      ".....##....",
      "....###....",
      "...####.#..",
      "..#####.##.",
      "..###+####.",
      ".###++####.",
      ".##++++###.",
      ".##++++##..",
      "..#++++#...",
      "...####....",
    ],
  },
  {
    id: "smithing", name: "Smithing", desc: "Forge and repair at an anvil.", color: "#a8d0f0", shade: "#687888",
    icon: [
      "...........",
      "...........",
      "###########",
      ".##########",
      "..########.",
      "....####...",
      "....####...",
      "...######..",
      "..########.",
      "..++++++++.",
      "...........",
    ],
  },
  {
    id: "crafting", name: "Crafting", desc: "Make things at a crafting bench.", color: "#e8d8a8", shade: "#a89868",
    icon: [
      "....###....",
      ".#..###..#.",
      ".#########.",
      "..###+###..",
      "####...####",
      "###+...+###",
      "####...####",
      "..###+###..",
      ".#########.",
      ".#..###..#.",
      "....###....",
    ],
  },
  {
    id: "hauling", name: "Hauling", desc: "Carry loose things to storage.", color: "#c89858", shade: "#6a4c2c",
    icon: [
      "###########",
      "##+++++++##",
      "#+#+++++#+#",
      "#++#+++#++#",
      "#+++#+#+++#",
      "#++++#++++#",
      "#+++#+#+++#",
      "#++#+++#++#",
      "#+#+++++#+#",
      "##+++++++##",
      "###########",
    ],
  },
];

export const workType = (id: string | undefined): WorkTypeDef | undefined => WORK_TYPES.find((t) => t.id === id);

/** The list a new world starts with, and the numbers in it: what Auto-Work can do today, at the middle. */
export const DEFAULT_WORK_LIST = "Standard";
export const DEFAULT_PRIORITIES: Readonly<Record<string, number>> = { constructing: 5, mining: 5, lumbering: 5 };
