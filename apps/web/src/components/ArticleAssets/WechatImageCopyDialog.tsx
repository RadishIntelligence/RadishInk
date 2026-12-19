import { useRef, useState } from "react";
import { Image, Text } from "lucide-react";
import type { WechatImagePrompt } from "../../store/editorStore";
import { Modal } from "../common/Modal";
import { useArticleWorkspace } from "./ArticleWorkspaceContext";
import "./WechatImageCopyDialog.css";

export function WechatImageCopyDialog({
  prompt,
}: {
  prompt: WechatImagePrompt;
}) {
  const currentWorkspace = useArticleWorkspace();
  const [workspace] = useState(currentWorkspace);
  const current = useRef(currentWorkspace);
  current.current = currentWorkspace;
  const [busy, setBusy] = useState(false);

  const cancel = () => {
    if (!busy) prompt.choose(null);
  };
  const copy = (mode: "embed" | "placeholders") => {
    const target = workspace && !workspace.error ? workspace.capture() : null;
    setBusy(true);
    prompt.choose({
      mode,
      assets: target?.assets ?? [],
      isCurrent: () =>
        current.current?.identity === workspace?.identity &&
        current.current?.revision === workspace?.revision &&
        (target?.isCurrent() ?? true),
    });
  };
  const unavailable = workspace?.error ?? "当前文章无法读取原图";

  return (
    <Modal
      open
      title={`正文含 ${prompt.count} 张本地图片`}
      description="复制到公众号"
      onClose={cancel}
      closeDisabled={busy}
      className="wechat-image-dialog"
      bodyClassName="wechat-image-options"
    >
      <p>
        {unavailable ||
          "原图会随正文写入剪贴板。粘贴后请保存并重开公众号草稿，检查图片是否完整。"}
      </p>
      <button
        type="button"
        className="wechat-image-embed"
        disabled={busy || !!unavailable}
        onClick={() => copy("embed")}
      >
        <Image size={17} aria-hidden="true" />
        连同本地图片复制（实验性）
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => copy("placeholders")}
      >
        <Text size={17} aria-hidden="true" />
        仅复制正文，保留插图位置
      </button>
      <p role="status">
        {busy
          ? "正在准备复制…"
          : "需要手工补图时，可从“文件”导出文章 ZIP，解压后在 asset 文件夹中找到原图。"}
      </p>
      <button
        type="button"
        className="wechat-image-cancel"
        disabled={busy}
        onClick={cancel}
      >
        取消
      </button>
    </Modal>
  );
}
