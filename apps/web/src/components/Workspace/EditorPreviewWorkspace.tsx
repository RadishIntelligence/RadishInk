import { useLayoutEffect, type CSSProperties } from "react";
import { Loader2 } from "lucide-react";
import { MarkdownEditor } from "../Editor/MarkdownEditor";
import { MarkdownPreview } from "../Preview/MarkdownPreview";
import { ResizeHandle } from "./ResizeHandle";
import { useEditorPreviewScrollSync } from "./useEditorPreviewScrollSync";
import { useSplitPane } from "./useSplitPane";
import "./EditorPreviewWorkspace.css";

interface EditorPreviewWorkspaceProps {
  loading: boolean;
  unavailableMessage?: string;
  mobileView?: "editor" | "preview";
  onWorkspaceMinimumWidthChange?: (width: number) => void;
}

const Loading = () => (
  <div className="workspace-loading">
    <Loader2 className="animate-spin" size={24} />
    <p>正在加载文章</p>
  </div>
);

export function EditorPreviewWorkspace({
  loading,
  unavailableMessage,
  mobileView,
  onWorkspaceMinimumWidthChange,
}: EditorPreviewWorkspaceProps) {
  const { registerEditor, registerPreview } = useEditorPreviewScrollSync();
  const isMobileLayout = mobileView !== undefined;
  const {
    containerRef,
    previewPaneRef,
    previewContainerRef,
    previewWidth,
    previewPaneWidth,
    workspaceMinWidth,
    minWidth,
    maxWidth,
    keyboardStep,
    keyboardStepLarge,
    isDragging,
    setDragging,
    setWidth,
    resetWidth,
  } = useSplitPane({ enabled: !isMobileLayout });
  useLayoutEffect(() => {
    if (!isMobileLayout) onWorkspaceMinimumWidthChange?.(workspaceMinWidth);
  }, [isMobileLayout, workspaceMinWidth, onWorkspaceMinimumWidthChange]);
  const style = isMobileLayout
    ? undefined
    : ({
        "--preview-pane-width": `${previewPaneWidth}px`,
        "--preview-width": `${previewWidth}px`,
        minWidth: workspaceMinWidth,
      } as CSSProperties);

  return (
    <div
      ref={containerRef}
      className={`workspace ${isDragging ? "is-resizing" : ""}`}
      style={style}
      data-mobile-view={mobileView}
    >
      <div className="editor-pane">
        {unavailableMessage ? (
          <div className="workspace-loading">
            <p>{unavailableMessage}</p>
          </div>
        ) : loading ? (
          <Loading />
        ) : (
          <MarkdownEditor onScrollSyncReady={registerEditor} />
        )}
      </div>
      {!isMobileLayout && (
        <ResizeHandle
          width={previewWidth}
          minWidth={minWidth}
          maxWidth={maxWidth}
          step={keyboardStep}
          stepLarge={keyboardStepLarge}
          onWidthChange={setWidth}
          onReset={resetWidth}
          onDraggingChange={setDragging}
        />
      )}
      <div ref={previewPaneRef} className="preview-pane">
        {unavailableMessage ? (
          <div className="workspace-loading">
            <p>{unavailableMessage}</p>
          </div>
        ) : loading ? (
          <Loading />
        ) : (
          <MarkdownPreview
            onScrollSyncReady={registerPreview}
            onScrollContainerChange={previewContainerRef}
            previewWidth={isMobileLayout ? undefined : previewWidth}
            onResetWidth={resetWidth}
          />
        )}
      </div>
    </div>
  );
}
