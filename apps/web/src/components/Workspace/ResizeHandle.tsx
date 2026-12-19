import { useRef, type PointerEvent as ReactPointerEvent } from "react";

interface ResizeHandleProps {
  width: number;
  minWidth: number;
  maxWidth: number;
  step?: number;
  stepLarge?: number;
  onWidthChange: (width: number) => void;
  onReset: () => void;
  onDraggingChange?: (dragging: boolean) => void;
}

export function ResizeHandle({
  width,
  minWidth,
  maxWidth,
  step = 16,
  stepLarge = 64,
  onWidthChange,
  onReset,
  onDraggingChange,
}: ResizeHandleProps) {
  const drag = useRef<{ x: number; width: number; pointerId: number } | null>(
    null,
  );

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current || event.button !== 0) return;
    drag.current = { x: event.clientX, width, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
    onDraggingChange?.(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || event.pointerId !== start.pointerId) return;
    onWidthChange(start.width + start.x - event.clientX);
  };

  const finishDragging = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current || event.pointerId !== drag.current.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    onDraggingChange?.(false);
  };

  return (
    <div
      className="workspace-resize-handle"
      role="separator"
      aria-label="调整编辑器与预览宽度"
      title="拖动或用左右方向键调整预览宽度，双击恢复默认宽度"
      aria-orientation="vertical"
      aria-valuemin={Math.round(minWidth)}
      aria-valuemax={Math.round(maxWidth)}
      aria-valuenow={Math.round(width)}
      aria-valuetext={`预览宽度 ${width} 像素`}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDragging}
      onPointerCancel={finishDragging}
      onLostPointerCapture={finishDragging}
      onDoubleClick={onReset}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const direction = event.key === "ArrowLeft" ? 1 : -1;
        const delta = event.shiftKey ? stepLarge : step;
        onWidthChange(width + direction * delta);
      }}
    >
      <span className="workspace-resize-handle__line" aria-hidden="true" />
    </div>
  );
}
