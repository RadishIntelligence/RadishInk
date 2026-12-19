import { renderHook, act, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPreviewWidthBounds, useSplitPane } from "./useSplitPane";

describe("getPreviewWidthBounds", () => {
  it("排版宽度限制在 354 到 677 像素，双侧留白和边框另算", () => {
    expect(getPreviewWidthBounds(1216)).toEqual({ min: 354, max: 677 });
    expect(getPreviewWidthBounds(1000)).toEqual({ min: 354, max: 610 });
  });

  it("窗口过窄放不下时仍保留最窄排版宽度", () => {
    expect(getPreviewWidthBounds(700)).toEqual({ min: 354, max: 354 });
  });
});

describe("useSplitPane", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("旧左栏宽度与比例不能改变默认预览，也不覆盖原键", () => {
    localStorage.setItem("wemd-editor-pane-width", "600");
    localStorage.setItem("wemd-editor-pane-ratio", "0.4");
    const { result } = renderHook(() => useSplitPane());
    expect(result.current.previewWidth).toBe(500);
    expect(result.current.previewPaneWidth).toBe(534);
    expect(result.current.workspaceMinWidth).toBe(340 + 16 + 534);
    expect(localStorage.getItem("radishink-preview-width")).toBeNull();
    expect(localStorage.getItem("wemd-editor-pane-width")).toBe("600");
    expect(localStorage.getItem("wemd-editor-pane-ratio")).toBe("0.4");
  });

  it("设定分隔线位置后改变预览正文宽度", () => {
    const { result } = renderHook(() => useSplitPane());
    act(() => result.current.setWidth(600));
    expect(result.current.previewWidth).toBe(600);
    expect(result.current.workspaceMinWidth).toBe(340 + 16 + 634);
  });

  it("向右超出范围时至少保留原来的 354px 排版空间", () => {
    const { result } = renderHook(() => useSplitPane());
    act(() => result.current.setWidth(100));
    expect(result.current.previewWidth).toBe(result.current.minWidth);
    expect(result.current.previewWidth).toBe(354);
  });

  it("按实际滚动条槽和面板边框扩大预览最小宽度", async () => {
    const pane = document.createElement("div");
    const scroller = document.createElement("div");
    Object.defineProperties(pane, {
      offsetWidth: { value: 434 },
      clientWidth: { value: 432 },
    });
    Object.defineProperties(scroller, {
      offsetWidth: { value: 432 },
      clientWidth: { value: 400 },
    });

    const { result } = renderHook(() => useSplitPane());
    act(() => {
      result.current.previewPaneRef(pane);
      result.current.previewContainerRef(scroller);
    });

    // 500px 画布 + 32px 实际 gutter + 2px 实际边框
    await waitFor(() => expect(result.current.previewPaneWidth).toBe(534));
  });

  it("尺寸指标变化时重新测量并在卸载时停止观察", async () => {
    let resizeCallback: ResizeObserverCallback | undefined;
    const observe = vi.fn();
    const disconnect = vi.fn();
    class ResizeObserverMock {
      constructor(callback: ResizeObserverCallback) {
        resizeCallback = callback;
      }
      observe = observe;
      disconnect = disconnect;
      unobserve = vi.fn();
    }
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);

    const workspace = document.createElement("div");
    const pane = document.createElement("div");
    const scroller = document.createElement("div");
    let scrollerClientWidth = 400;
    let workspaceWidth = 1000;
    Object.defineProperties(workspace, {
      clientWidth: { get: () => workspaceWidth },
    });
    Object.defineProperties(pane, {
      offsetWidth: { value: 434 },
      clientWidth: { value: 432 },
    });
    Object.defineProperties(scroller, {
      offsetWidth: { value: 432 },
      clientWidth: { get: () => scrollerClientWidth },
    });

    const { result, unmount } = renderHook(() => useSplitPane());
    act(() => {
      (
        result.current.containerRef as { current: HTMLDivElement | null }
      ).current = workspace;
      result.current.previewPaneRef(pane);
      result.current.previewContainerRef(scroller);
    });

    await waitFor(() => expect(result.current.maxWidth).toBe(610));
    expect(observe).toHaveBeenCalledWith(workspace);
    expect(observe).toHaveBeenCalledWith(pane);
    expect(observe).toHaveBeenCalledWith(scroller);

    scrollerClientWidth = 394;
    act(() => resizeCallback?.([], {} as ResizeObserver));
    await waitFor(() => expect(result.current.maxWidth).toBe(604));
    expect(result.current.previewWidth).toBe(500);
    expect(result.current.workspaceMinWidth).toBe(896);
    workspaceWidth += 256;
    act(() => resizeCallback?.([], {} as ResizeObserver));
    expect(result.current.maxWidth).toBe(677);
    expect(result.current.previewWidth).toBe(500);
    expect(localStorage.getItem("radishink-preview-width")).toBeNull();
    act(() => result.current.setWidth(524));
    expect(result.current.previewWidth).toBe(524);
    workspaceWidth = 800;
    act(() => resizeCallback?.([], {} as ResizeObserver));
    expect(result.current.workspaceMinWidth).toBe(340 + 16 + 564);
    expect(result.current.maxWidth).toBe(524);
    expect(result.current.previewWidth).toBe(524);
    workspaceWidth = 1200;
    act(() => resizeCallback?.([], {} as ResizeObserver));
    expect(result.current.maxWidth).toBe(677);
    expect(result.current.previewWidth).toBe(524);

    disconnect.mockClear();
    unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("限制排版宽度上限，避免主题不再变宽而只增大两侧留白", () => {
    const { result } = renderHook(() => useSplitPane());
    act(() => result.current.setWidth(2000));
    expect(result.current.previewWidth).toBe(677);
  });

  it("仅记住手动调整后的排版宽度，重置后恢复默认", () => {
    const { result } = renderHook(() => useSplitPane());
    act(() => result.current.setWidth(560));
    expect(localStorage.getItem("radishink-preview-width")).toBe("560");
    act(() => result.current.resetWidth());
    expect(result.current.previewWidth).toBe(500);
    expect(localStorage.getItem("radishink-preview-width")).toBe("500");
  });

  it.each(["-1", "2000", "420.7", "bad"])("忽略无效的预览宽度 %s", (value) => {
    localStorage.setItem("radishink-preview-width", value);
    const { result } = renderHook(() => useSplitPane());
    expect(result.current.previewWidth).toBe(500);
  });

  it("禁用时不读取或写入桌面分栏偏好", () => {
    const getItem = vi.fn(() => null);
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", {
      getItem,
      setItem,
      removeItem: vi.fn(),
      clear: vi.fn(),
    });

    const { result } = renderHook(() => useSplitPane({ enabled: false }));
    act(() => result.current.setWidth(560));

    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("从移动布局切回桌面时读取既有桌面宽度", async () => {
    const getItem = vi.fn((key: string) =>
      key === "radishink-preview-width" ? "560" : null,
    );
    vi.stubGlobal("localStorage", {
      getItem,
      setItem: vi.fn(),
      removeItem: vi.fn(),
      clear: vi.fn(),
    });
    const { result, rerender } = renderHook(
      ({ enabled }) => useSplitPane({ enabled }),
      { initialProps: { enabled: false } },
    );

    expect(getItem).not.toHaveBeenCalled();
    rerender({ enabled: true });

    await waitFor(() => expect(result.current.previewWidth).toBe(560));
  });
});
