// TESTING AID, not a game feature: open the page with ?mobilecontrol (index.html?mobilecontrol) to get on-screen
// buttons that send the same keys the keyboard does, so the game can be poked at on a phone when no PC is around.
// Every button is a held key: pointer down = keyDown, pointer up / cancel = keyUp (multi-touch works, so you can
// walk and slam at once). Nothing here is rendered, or even imported into the game, without the flag.

import { useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";

export interface TouchSink {
  keyDown(k: string): void;
  keyUp(k: string): void;
  /** Ctrl+0..6, the debug keybinds. */
  debugKey(n: number): void;
}

/** True when the page was opened with ?mobilecontrol (or ?mobilecontrols), with or without a value. */
export function mobileControlsRequested(): boolean {
  if (typeof window === "undefined") return false;
  const q = new URLSearchParams(window.location.search);
  return q.has("mobilecontrol") || q.has("mobilecontrols");
}

interface KeyDef { label: string; key: string; wide?: boolean }

const EXTRA_KEYS: KeyDef[] = [
  { label: "B", key: "b" }, { label: "V", key: "v" }, { label: "C", key: "c" }, { label: "Z", key: "z" },
  { label: "M", key: "m" }, { label: "X", key: "x" }, { label: "T", key: "t" }, { label: "F", key: "f" },
  { label: "G", key: "g" }, { label: "O", key: "o" }, { label: "K", key: "k" }, { label: "L", key: "l" },
  { label: "P", key: "p" }, { label: "/", key: "/" }, { label: "Tab", key: "Tab" }, { label: "Enter", key: "Enter" },
  { label: "⌫", key: "Backspace" }, { label: "PgUp", key: "PageUp" }, { label: "PgDn", key: "PageDown" },
  { label: "1", key: "1" }, { label: "2", key: "2" }, { label: "3", key: "3" }, { label: "4", key: "4" },
  { label: "5", key: "5" }, { label: "6", key: "6" }, { label: "7", key: "7" },
];

const BTN = "pointer-events-auto flex items-center justify-center rounded-xl border border-white/30 bg-white/15 " +
  "font-mono font-bold text-white/90 backdrop-blur-sm select-none active:bg-white/40 data-[down=true]:bg-white/45";
const NO_SCROLL: CSSProperties = { touchAction: "none", WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none" };

function KeyButton({ def, sink, className = "", style }: { def: KeyDef; sink: TouchSink; className?: string; style?: CSSProperties }) {
  const [down, setDown] = useState(false);
  const press = (e: RPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId); // so the release is ours even if the finger slides off
    if (down) return;
    setDown(true);
    sink.keyDown(def.key);
  };
  const release = () => {
    if (!down) return;
    setDown(false);
    sink.keyUp(def.key);
  };
  return (
    <button
      type="button"
      data-down={down}
      className={`${BTN} ${className}`}
      style={{ ...NO_SCROLL, ...style }}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      {def.label}
    </button>
  );
}

export default function MobileControls({ sink }: { sink: TouchSink }) {
  const [more, setMore] = useState(false);
  const [hidden, setHidden] = useState(false);
  const k = (label: string, key: string): KeyDef => ({ label, key });
  const small = "h-10 min-w-10 px-2 text-xs";

  if (hidden) {
    return (
      <button
        type="button"
        className={`${BTN} fixed right-2 top-2 z-50 h-9 px-3 text-xs`}
        style={NO_SCROLL}
        onClick={() => setHidden(false)}
      >
        SHOW PAD
      </button>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-50" style={NO_SCROLL} onContextMenu={(e) => e.preventDefault()}>
      {/* top right: panel toggles */}
      <div className="absolute right-2 top-2 flex gap-2">
        <button type="button" className={`${BTN} h-9 px-3 text-xs`} style={NO_SCROLL} onClick={() => setMore((m) => !m)}>
          {more ? "LESS" : "MORE"}
        </button>
        <button type="button" className={`${BTN} h-9 px-3 text-xs`} style={NO_SCROLL} onClick={() => setHidden(true)}>
          HIDE
        </button>
      </div>

      {/* the rest of the keyboard, plus the debug keybinds */}
      {more && (
        <div className="pointer-events-auto absolute right-2 top-14 max-h-[60%] w-[min(22rem,70vw)] overflow-y-auto rounded-xl border border-white/20 bg-black/60 p-2 backdrop-blur-sm" style={{ touchAction: "pan-y" }}>
          <div className="flex flex-wrap gap-1.5">
            {EXTRA_KEYS.map((d) => <KeyButton key={d.label} def={d} sink={sink} className={small} />)}
          </div>
          <div className="mt-2 border-t border-white/20 pt-2">
            <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-white/60">Debug (Ctrl+n)</div>
            <div className="flex flex-wrap gap-1.5">
              {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`${BTN} ${small}`}
                  style={NO_SCROLL}
                  onPointerDown={(e) => { e.preventDefault(); sink.debugKey(n); }}
                >
                  ^{n}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* bottom left: movement (arrow keys) */}
      <div className="absolute bottom-3 left-3 grid grid-cols-3 grid-rows-3 gap-1.5" style={{ width: "min(11.5rem, 34vw)", height: "min(11.5rem, 34vw)" }}>
        <span />
        <KeyButton def={k("▲", "ArrowUp")} sink={sink} className="text-xl" />
        <span />
        <KeyButton def={k("◀", "ArrowLeft")} sink={sink} className="text-xl" />
        <span />
        <KeyButton def={k("▶", "ArrowRight")} sink={sink} className="text-xl" />
        <span />
        <KeyButton def={k("▼", "ArrowDown")} sink={sink} className="text-xl" />
        <span />
      </div>

      {/* bottom right: actions */}
      <div className="absolute bottom-3 right-3 flex flex-col items-end gap-1.5">
        <div className="flex gap-1.5">
          <KeyButton def={k("Q", "q")} sink={sink} className="h-11 w-11 text-sm" />
          <KeyButton def={k("R", "r")} sink={sink} className="h-11 w-11 text-sm" />
          <KeyButton def={k("I", "i")} sink={sink} className="h-11 w-11 text-sm" />
          <KeyButton def={k("ESC", "Escape")} sink={sink} className="h-11 w-14 text-sm" />
        </div>
        <div className="flex items-end gap-1.5">
          <KeyButton def={k("SPACE", " ")} sink={sink} className="h-16 w-24 text-sm" />
          <KeyButton def={k("E", "e")} sink={sink} className="h-20 w-20 rounded-full text-2xl" />
        </div>
      </div>
    </div>
  );
}
