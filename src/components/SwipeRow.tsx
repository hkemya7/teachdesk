import { useRef, useState, type ReactNode } from 'react';

export interface SwipeAction { label: ReactNode; onClick: () => void; color: string }

/**
 * List row that reveals action buttons when swiped toward the start
 * (left in English, right in Arabic). Tapping the row still works normally.
 */
export function SwipeRow({ children, actions, onTap }: { children: ReactNode; actions: SwipeAction[]; onTap?: () => void }) {
  const W = 80 * actions.length;
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; base: number } | null>(null);
  const moved = useRef(false);
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
  const sign = rtl ? 1 : -1; // direction that opens the actions

  const onPointerDown = (e: React.PointerEvent) => {
    start.current = { x: e.clientX, y: e.clientY, base: dx };
    moved.current = false;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    const ddx = e.clientX - start.current.x;
    const ddy = e.clientY - start.current.y;
    if (!moved.current && Math.abs(ddx) < 8) return;
    if (!moved.current && Math.abs(ddy) > Math.abs(ddx)) { start.current = null; return; } // vertical scroll
    moved.current = true;
    // "open" = how far the actions are revealed (0..W), independent of text direction.
    const open = Math.max(0, Math.min(W, start.current.base * sign + ddx * sign));
    setDx(open * sign);
  };
  const onPointerUp = () => {
    if (!start.current) return;
    start.current = null;
    setDx(Math.abs(dx) > W / 2 ? sign * W : 0);
  };

  return (
    <div className="relative overflow-hidden">
      {/* Hidden until the row moves, so the buttons never peek through row dividers. */}
      <div className="absolute inset-y-0 end-0 flex" style={{ visibility: dx === 0 ? 'hidden' : 'visible' }}>
        {actions.map((a, i) => (
          <button key={i} style={{ width: 80 }} className={`flex items-center justify-center text-sm font-semibold text-white ${a.color}`}
            onClick={() => { setDx(0); a.onClick(); }}>
            {a.label}
          </button>
        ))}
      </div>
      <div
        className="relative touch-pan-y bg-white transition-transform duration-150 dark:bg-slate-900"
        style={{ transform: `translateX(${dx}px)` }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onClickCapture={(e) => {
          if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; return; }
          if (dx !== 0) { e.stopPropagation(); setDx(0); return; }
          onTap?.();
        }}>
        {children}
      </div>
    </div>
  );
}
