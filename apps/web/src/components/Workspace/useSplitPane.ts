import { useCallback, useLayoutEffect, useRef, useState } from "react";

// 旧 wemd-editor-pane-width / ratio 表示左栏，不能直接换算成跨窗口稳定的排版宽度。
const STORAGE_KEY = "radishink-preview-width";
export const DEFAULT_PREVIEW_WIDTH = 500;
const MIN_PREVIEW_WIDTH = 354;
const MAX_PREVIEW_WIDTH = 677;
const DIVIDER_WIDTH = 16;
const MIN_EDITOR_WIDTH = 340;
const PREVIEW_SIDE_SPACE = 16;
const DEFAULT_FRAME_WIDTH = PREVIEW_SIDE_SPACE * 2 + 2;

const loadPreviewWidth = () => {
  try {
    const value = Number(window.localStorage.getItem(STORAGE_KEY));
    if (
      Number.isInteger(value) &&
      value >= MIN_PREVIEW_WIDTH &&
      value <= MAX_PREVIEW_WIDTH
    )
      return value;
  } catch {
    // 禁用站点存储时仍可在当前页面调整。
  }
  return DEFAULT_PREVIEW_WIDTH;
};

export const getPreviewWidthBounds = (
  containerWidth: number,
  frameWidth = DEFAULT_FRAME_WIDTH,
) => {
  const available =
    containerWidth - DIVIDER_WIDTH - frameWidth - MIN_EDITOR_WIDTH;
  return {
    min: MIN_PREVIEW_WIDTH,
    max: Math.min(MAX_PREVIEW_WIDTH, Math.max(MIN_PREVIEW_WIDTH, available)),
  };
};

export function useSplitPane({ enabled = true }: { enabled?: boolean } = {}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [previewPaneElement, setPreviewPaneElement] =
    useState<HTMLDivElement | null>(null);
  const [previewContainerElement, setPreviewContainerElement] =
    useState<HTMLDivElement | null>(null);
  const [frameWidth, setFrameWidth] = useState(DEFAULT_FRAME_WIDTH);
  const [previewWidth, setPreviewWidth] = useState<number | null>(() =>
    enabled ? loadPreviewWidth() : null,
  );
  const [containerWidth, setContainerWidth] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  useLayoutEffect(() => {
    if (!enabled) return;
    if (previewWidth == null) setPreviewWidth(loadPreviewWidth());
  }, [enabled, previewWidth]);

  useLayoutEffect(() => {
    if (!enabled) return;
    const container = containerRef.current;
    const updateLayoutMetrics = () => {
      if (container) setContainerWidth(container.clientWidth);
      if (!previewPaneElement || !previewContainerElement) return;
      const border =
        previewPaneElement.offsetWidth - previewPaneElement.clientWidth;
      const gutter =
        previewContainerElement.offsetWidth -
        previewContainerElement.clientWidth;
      // 双侧滚动条槽优先占用留白，不挤压正文或改变换行。
      setFrameWidth(border + Math.max(PREVIEW_SIDE_SPACE * 2, gutter));
    };
    updateLayoutMetrics();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateLayoutMetrics);
      return () => window.removeEventListener("resize", updateLayoutMetrics);
    }

    const observer = new ResizeObserver(updateLayoutMetrics);
    if (container) observer.observe(container);
    if (previewPaneElement) observer.observe(previewPaneElement);
    if (previewContainerElement) observer.observe(previewContainerElement);
    return () => observer.disconnect();
  }, [enabled, previewContainerElement, previewPaneElement]);

  const canvasWidth = previewWidth ?? DEFAULT_PREVIEW_WIDTH;
  const previewPaneWidth = canvasWidth + frameWidth;
  const workspaceMinWidth = MIN_EDITOR_WIDTH + DIVIDER_WIDTH + previewPaneWidth;
  const bounds = getPreviewWidthBounds(
    Math.max(containerWidth || 1200, workspaceMinWidth),
    frameWidth,
  );

  const savePreviewWidth = useCallback(
    (width: number) => {
      if (!enabled) return;
      setPreviewWidth(width);
      try {
        window.localStorage.setItem(STORAGE_KEY, String(width));
      } catch {
        // 本地存储不可用时只保留本次调整。
      }
    },
    [enabled],
  );

  const setWidth = useCallback(
    (nextWidth: number) => {
      if (!Number.isFinite(nextWidth)) return;
      savePreviewWidth(
        Math.min(bounds.max, Math.max(bounds.min, Math.round(nextWidth))),
      );
    },
    [bounds.min, bounds.max, savePreviewWidth],
  );

  const resetWidth = useCallback(() => {
    savePreviewWidth(DEFAULT_PREVIEW_WIDTH);
  }, [savePreviewWidth]);

  return {
    containerRef,
    previewPaneRef: setPreviewPaneElement,
    previewContainerRef: setPreviewContainerElement,
    previewWidth: canvasWidth,
    previewPaneWidth,
    workspaceMinWidth,
    minWidth: bounds.min,
    maxWidth: bounds.max,
    keyboardStep: 16,
    keyboardStepLarge: 64,
    isDragging,
    setDragging: setIsDragging,
    setWidth,
    resetWidth,
  };
}
