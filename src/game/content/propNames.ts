// What things are called, where a prop's id is not its name in words (pure data; bitmap font: uppercase). A kind that is in
// neither this table nor has a `title` of its own (content/props.ts) goes by its id: BARREL, CRATE, LECTERN.
// The player reads these in golem vision, over the selection and in what the golem says of a thing that broke.
export const PROP_NAMES: Readonly<Record<string, string>> = {
  // ---- the halls
  shelfrow: "SHELF ROW", shelf_fallen: "FALLEN SHELF", cellbars: "CELL BARS", cellrail: "CELL BARS", celldoor: "CELL DOOR", cellcot: "CELL COT",
  slopbucket: "SLOP BUCKET", weaponrack: "WEAPON RACK", limbrack: "LIMB RACK", armorstand: "ARMOR STAND", statue_fallen: "FALLEN STATUE",
  statue_toppled: "TOPPLED STATUE", maptable: "MAP TABLE", toolboard: "TOOL BOARD", runetable: "RUNE TABLE", clayvat: "CLAY VAT",
  husk: "UNFINISHED GOLEM", staffrack: "STAFF RACK", wallhooks: "WALL PEGS", armorpile: "ARMOR PILE", stairfall: "STAIR FALL",
  stairpost: "STAIR POST", staircheek: "STAIR WALL", stairlight: "STAIR LAMP", slab: "STONE SLAB", longtable: "LONG TABLE", parts: "GOLEM PARTS",
  runesite: "TRANSLOCATION CIRCLE", runecircle: "RUNE CIRCLE", runestand: "RUNE STAND", candlestand: "CANDLE STAND", rockpile: "ROCK PILE",
  roomwindow: "WINDOW",
  // ---- the wild
  ironore: "IRON ORE", buriedgate: "BURIED GATE", tallgrass: "TALL GRASS", youngtree: "YOUNG TREE", wallstub: "OLD MASONRY", stoneslab: "STONE SLAB",
  standingstone: "STANDING STONE", drystone: "DRYSTONE WALL", drystone_v: "DRYSTONE WALL", bulrush: "BULRUSHES",
  // ---- the villages and the roads between them
  roll_bracken: "VILLAGE ROLL", roll_dale: "VILLAGE ROLL", roll_marshend: "VILLAGE ROLL", way_bracken: "SIGNPOST", way_dale: "SIGNPOST",
  way_marshend: "SIGNPOST", plaque_bracken: "PLAQUE", plaque_dale: "PLAQUE", plaque_marshend: "PLAQUE", wool_rest: "DROVERS SHELTER",
  fen_stack: "REED BUNDLES", scuttle: "COAL SCUTTLE", burn: "CHARCOAL CLAMP", skep: "STRAW HIVE", honeybench: "HONEY BENCH", clip: "WOOL BALES",
  meatstall: "MEAT STALL", eelpot: "EEL POT", reedshock: "CUT REEDS", well_bracken: "WELL", well_dale: "WELL", collierhut: "COLLIERS HUT",
  cordwood: "CORD WOOD", charsacks: "CHARCOAL SACKS", waxpress: "HONEY PRESS", tenter: "CLOTH FRAME", dyevat: "DYE VAT", shepherdhut: "SHEPHERDS HUT",
  woolscale: "WOOL SCALE", netrack: "NET RACK", fogbell: "FOG BELL", eeltank: "EEL CASK", herbrail: "HERB RAIL", yarnrail: "YARN RAIL",
  eelrail: "EEL RAIL", taperrail: "TAPER RAIL", netwall: "HUNG NETS", waymark: "SIGNPOST", kingsmilestone: "MILESTONE", kingsmilestone_w: "MILESTONE",
  // ---- the town
  winglow: "LIT WINDOW", winglow_rune: "LIT WINDOW", winglow_up: "LIT WINDOW", shopsign: "SHOP SIGN", sign_smithy: "SMITHY SIGN",
  sign_armory: "ARMORY SIGN", sign_jeweler: "JEWELER SIGN", sign_tailor: "TAILOR SIGN", sign_tavern: "TAVERN SIGN", sign_guild: "GUILD SIGN",
  sign_bakery: "BAKERY SIGN", sign_apothecary: "APOTHECARY SIGN", sign_reeve: "REEVE SIGN", sign_watch: "WATCH SIGN", sign_stable: "STABLE SIGN",
  sign_cooper: "COOPER SIGN", sign_warehouse: "WAREHOUSE SIGN", keepstatue: "OLD STATUE", keepstone: "OLD STONE", marketcross: "CHARTER STONE",
  noticeboard: "NOTICE BOARD", golempad: "GOLEM STAND", yokerack: "YOKE RACK", tallyboard: "TALLY SLATE", stonestack: "STACKED STONE",
  timberstack: "STACKED TIMBER", stall: "MARKET STALL", haybale: "HAY BALE", hitchpost: "HITCHING POST", woodpile: "WOOD PILE", fence_v: "FENCE",
  coop: "CHICKEN COOP", bannerpole: "BANNER POLE", towntree: "TREE", townanvil: "ANVIL", shoprack: "SHOP RACK", shopstand: "SHOP STAND",
  goodshelf: "GOODS SHELF", displaycase: "DISPLAY CASE", clothrack: "CLOTH RACK", kegrack: "KEG RACK", roundtable: "ROUND TABLE",
  roundtable_lit: "ROUND TABLE", stairs_up: "STAIRS", dummy: "TRAINING DUMMY", smithforge: "FORGE", quench: "QUENCHING TUB", toolrack: "TOOL RACK",
  coalbin: "COAL BIN", shieldwall: "HUNG SHIELDS", armordisplay: "ARMOR DISPLAY", gembench: "GEM BENCH", cellarhatch: "CELLAR HATCH",
  crownplaque: "TIN CROWN", questboard: "QUEST BOARD",
  // ---- camps
  leanto: "LEAN-TO", peltrack: "PELT RACK", seatlog: "LOG SEAT", goblin_racks: "GOBLIN RACK", goblin_perch: "GOBLIN WATCHTOWER",
  // ---- homes
  homebed: "BED", doublebed: "DOUBLE BED", homechair: "CHAIR", hometable: "TABLE", rocker: "ROCKING CHAIR", homehearth: "HEARTH",
  chimneybreast: "CHIMNEY BREAST", firepan: "FIRE PAN", bakeoven: "BAKE OVEN", logbasket: "LOG BASKET", homelamp: "LAMP", homerune: "RUNE LAMP",
  tradepegs: "TOOL PEGS", keepshelf: "KEEPSAKE SHELF", dutyboard: "DUTY BOARD", homebooks: "BOOKSHELF", homedesk: "WRITING DESK",
  doughtrough: "DOUGH TROUGH", breadrack: "BREAD RACK", spinwheel: "SPINNING WHEEL", lambpen: "LAMB PEN", shavehorse: "SHAVING HORSE",
};
