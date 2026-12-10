// TESTING AID, not a game feature: on-screen buttons that send the same keys the keyboard does, so the game can be
// poked at on a phone when no PC is around. The PAD button at the top right turns them on and off; the debug menu
// (Ctrl+0, WORLD) shows or hides that button. Every other button is a held key: pointer down = keyDown, pointer
// up / cancel = keyUp (multi-touch works, so you can walk and slam at once).

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";

export interface TouchSink {
  keyDown(k: string): void;
  keyUp(k: string): void;
  /** Ctrl+0..6, the debug keybinds. */
  debugKey(n: number): void;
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
  const held = useRef(false);
  // Turning the controls off (or closing MORE) under a finger must not leave the key held.
  useEffect(() => () => { if (held.current) sink.keyUp(def.key); }, [sink, def.key]);
  const press = (e: RPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId); // so the release is ours even if the finger slides off
    if (down) return;
    held.current = true;
    setDown(true);
    sink.keyDown(def.key);
  };
  const release = () => {
    if (!down) return;
    held.current = false;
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

interface Props {
  sink: TouchSink;
  /** The controls are up. */
  on: boolean;
  /** The PAD button is on screen (the debug menu hides it). */
  showButton: boolean;
  onToggle(): void;
}

export default function MobileControls({ sink, on, showButton, onToggle }: Props) {
  const [more, setMore] = useState(false);
  const k = (label: string, key: string): KeyDef => ({ label, key });
  const small = "h-10 min-w-10 px-2 text-xs";
  const top = "h-8 px-2.5 text-[11px]";

  // top right: MORE and the PAD toggle. preventDefault on pointer down keeps keyboard focus off the buttons.
  const bar = (
    <div className="fixed right-1 top-1 z-[51] flex gap-1.5">
      {on && (
        <button type="button" tabIndex={-1} className={`${BTN} ${top}`} style={NO_SCROLL} onPointerDown={(e) => e.preventDefault()} onClick={() => setMore((m) => !m)}>
          {more ? "LESS" : "MORE"}
        </button>
      )}
      {showButton && (
        <button
          type="button"
          tabIndex={-1}
          aria-pressed={on}
          aria-label="Touch controls"
          className={`${BTN} ${top} ${on ? "!bg-white/40" : "opacity-70"}`}
          style={NO_SCROLL}
          onPointerDown={(e) => e.preventDefault()}
          onClick={onToggle}
        >
          PAD
        </button>
      )}
    </div>
  );

  if (!on) return bar;

  return (
    <>
    {bar}
    <div className="pointer-events-none fixed inset-0 z-50" style={NO_SCROLL} onContextMenu={(e) => e.preventDefault()}>
      {/* the rest of the keyboard, plus the debug keybinds */}
      {more && (
        <div className="pointer-events-auto absolute right-2 top-11 max-h-[60%] w-[min(22rem,70vw)] overflow-y-auto rounded-xl border border-white/20 bg-black/60 p-2 backdrop-blur-sm" style={{ touchAction: "pan-y" }}>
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
    </>
  );
}
