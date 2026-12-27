import { useRef } from "react";
import type { Pane } from "../lib/workspace";

export function PaneDivider({ pane, label }: { pane: Pane; label: string }) {
  const origin = useRef(0);
  const { width, min, max, resize } = pane;
  return (
    <div
      className="pane-divider"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      title={label + " · 双击恢复默认宽度"}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.preventDefault();
        origin.current = e.clientX - width;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          resize(e.clientX - origin.current);
      }}
      onDoubleClick={() => resize(null)}
      onKeyDown={(e) => {
        switch (e.key) {
          case "ArrowLeft":
            resize(width - 16);
            break;
          case "ArrowRight":
            resize(width + 16);
            break;
          case "Home":
            resize(min);
            break;
          case "End":
            resize(max);
            break;
          case "Enter":
            resize(null);
            break;
          default:
            return;
        }
        e.preventDefault();
      }}
    />
  );
}
