// The management menus on the left rail (view/menuRail.ts): which there are, in what order, their icons, and the shape
// of each one's placeholder body. Data only. A menu that gets built for real keeps its row here and swaps its
// placeholder for a body of its own.

export type MenuId = "build" | "zones" | "people" | "work" | "research" | "relations" | "factions" | "log";

/** The placeholder layout drawn in a menu's window until the real one exists. */
export type MenuBody =
  /** A palette of square tool buttons (RimWorld's architect gizmos). */
  | { kind: "tiles" }
  /** Column headings over empty rows. `cols`: heading and share of the width. */
  | { kind: "table"; cols: readonly (readonly [string, number])[] }
  /** People down the side, work types across, a cell for each priority. */
  | { kind: "matrix" }
  /** Linked nodes, with a strip for the picked one's details. */
  | { kind: "tree" }
  /** A list on the left, the picked entry's details on the right. */
  | { kind: "split" }
  /** Rows with an emblem, a name and a standing meter. */
  | { kind: "meters" }
  /** Timestamped lines. */
  | { kind: "feed" };

export interface MenuDef {
  id: MenuId;
  label: string;
  /** Items of one group sit together; a rule separates the groups. */
  group: number;
  /** 11x11 pixel art: "#" the icon's colour, "+" its shade, "." nothing. */
  icon: readonly string[];
  color: string;
  shade: string;
  /** The window's category tabs, each with the placeholder it shows. */
  tabs: readonly { label: string; body: MenuBody }[];
}

export const ICON_SIZE = 11;

export const MENUS: readonly MenuDef[] = [
  {
    id: "build", label: "Build", group: 0, color: "#d0c8b8", shade: "#a8743c",
    icon: [
      "...........",
      "..######...",
      ".########..",
      ".###++###..",
      ".##.++.....",
      "....++.....",
      "....++.....",
      "....++.....",
      "....++.....",
      "....++.....",
      "...........",
    ],
    tabs: [
      { label: "Structure", body: { kind: "tiles" } },
      { label: "Furniture", body: { kind: "tiles" } },
      { label: "Utility", body: { kind: "tiles" } },
    ],
  },
  {
    id: "zones", label: "Zones", group: 0, color: "#8ccf84", shade: "#47704a",
    icon: [
      "###.###.###",
      "#.........#",
      "#.+++++++.#",
      "..+++++++..",
      "#.+++++++.#",
      "#.+++++++.#",
      "#.+++++++.#",
      "..+++++++..",
      "#.+++++++.#",
      "#.........#",
      "###.###.###",
    ],
    tabs: [
      { label: "Storage", body: { kind: "table", cols: [["Zone", 0.6], ["Holds", 0.4]] } },
      { label: "Growing", body: { kind: "table", cols: [["Zone", 0.6], ["Crop", 0.4]] } },
      { label: "Areas", body: { kind: "table", cols: [["Area", 0.6], ["Allowed", 0.4]] } },
    ],
  },
  {
    id: "people", label: "People", group: 0, color: "#e8c498", shade: "#8a7ab8",
    icon: [
      "...###.....",
      "..#####....",
      "..#####.##.",
      "...###.####",
      ".......####",
      ".+++++..##.",
      "+++++++....",
      "+++++++.+++",
      "+++++++.+++",
      "+++++++.+++",
      "...........",
    ],
    tabs: [
      { label: "Roster", body: { kind: "table", cols: [["Name", 0.4], ["Role", 0.3], ["Doing", 0.3]] } },
      { label: "Orders", body: { kind: "table", cols: [["Name", 0.4], ["Order", 0.35], ["State", 0.25]] } },
      { label: "Needs", body: { kind: "table", cols: [["Name", 0.4], ["Mood", 0.3], ["Rest", 0.3]] } },
    ],
  },
  {
    id: "work", label: "Work", group: 0, color: "#e0d8c0", shade: "#6ab86a",
    icon: [
      "....###....",
      ".#########.",
      ".#.......#.",
      ".#.....+.#.",
      ".#.+..+..#.",
      ".#..++...#.",
      ".#.......#.",
      ".#.+++++.#.",
      ".#.......#.",
      ".#########.",
      "...........",
    ],
    tabs: [
      { label: "Priorities", body: { kind: "matrix" } },
      { label: "Schedule", body: { kind: "matrix" } },
    ],
  },
  {
    id: "research", label: "Research", group: 1, color: "#c8e4ec", shade: "#4ab8c8",
    icon: [
      "...#####...",
      "....#.#....",
      "....#.#....",
      "....#.#....",
      "...#...#...",
      "...#...#...",
      "..#+++++#..",
      ".#+++++++#.",
      "#+++++++++#",
      "###########",
      "...........",
    ],
    tabs: [
      { label: "Available", body: { kind: "tree" } },
      { label: "Completed", body: { kind: "tree" } },
    ],
  },
  {
    id: "relations", label: "Relations", group: 2, color: "#e8787a", shade: "#f4b4a8",
    icon: [
      "...........",
      "..##...##..",
      ".#++#.####.",
      "#++########",
      "#+#########",
      "###########",
      ".#########.",
      "..#######..",
      "...#####...",
      "....###....",
      ".....#.....",
    ],
    tabs: [
      { label: "Opinions", body: { kind: "split" } },
      { label: "Social", body: { kind: "split" } },
    ],
  },
  {
    id: "factions", label: "Factions", group: 2, color: "#e8b85a", shade: "#9a8a78",
    icon: [
      ".+.........",
      ".+#####....",
      ".+########.",
      ".+########.",
      ".+########.",
      ".+########.",
      ".+...#####.",
      ".+.........",
      ".+.........",
      ".+.........",
      "+++........",
    ],
    tabs: [
      { label: "Known", body: { kind: "meters" } },
      { label: "Standing", body: { kind: "meters" } },
    ],
  },
  {
    id: "log", label: "Log", group: 3, color: "#d8ccac", shade: "#7a6a50",
    icon: [
      ".########..",
      ".#######+#.",
      ".########+#",
      ".#++++++###",
      ".#########.",
      ".#++++++##.",
      ".#########.",
      ".#++++++##.",
      ".#########.",
      ".#########.",
      "...........",
    ],
    tabs: [
      { label: "All", body: { kind: "feed" } },
      { label: "Alerts", body: { kind: "feed" } },
      { label: "Talk", body: { kind: "feed" } },
    ],
  },
];

export const menuDef = (id: MenuId): MenuDef => MENUS.find((m) => m.id === id)!;
