import { assertAssetPath } from "../storage/articles/articleContract";
import { resolveAppAssetPath } from "./assetPath";

const appImageSources = new Set(
  ["images/writing.svg", "images/mac-sign.svg", "pwa/icon-192.png"].flatMap(
    (path) => [resolveAppAssetPath(path), `/${path}`, `./${path}`],
  ),
);

export function isArticleImageSource(source: string): boolean {
  return (
    !!source &&
    !appImageSources.has(source) &&
    !/^(?:https?:|data:|\/\/)/i.test(source)
  );
}

/** Markdown 解析器会编码中文和空格；只解码一次，随后仍按文章资源契约验证。 */
export function articleAssetPathFromSource(source: string) {
  if (!source.startsWith("asset/"))
    throw new Error("只支持 asset/ 相对资源路径");
  const path = decodeURIComponent(source);
  assertAssetPath(path);
  return path;
}

/** 在 inert template 中解析，替换完成前不能挂到活动 DOM 发起错误 HTTP 请求。 */
export function resolveArticleImages(
  html: string,
  urls: ReadonlyMap<string, string>,
) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const missing: string[] = [];
  for (const image of template.content.querySelectorAll("img")) {
    const source = image.getAttribute("src") ?? "";
    // srcset 可绕过 src 解析；预览统一使用经解析的单一 src。
    image.removeAttribute("srcset");
    if (!isArticleImageSource(source)) continue;
    let url: string | undefined;
    try {
      url = urls.get(articleAssetPathFromSource(source));
    } catch {
      /* 非包内路径不解析。 */
    }
    if (url) image.setAttribute("src", url);
    else {
      missing.push(source);
      image.removeAttribute("src");
      image.setAttribute(
        "alt",
        `${image.getAttribute("alt") || "图片"}（资源缺失或路径不支持）`,
      );
    }
  }
  for (const source of template.content.querySelectorAll("source"))
    source.removeAttribute("srcset");
  return { html: template.innerHTML, missing };
}

export function localImageElements(root: ParentNode) {
  return [...root.querySelectorAll("img")].filter((image) =>
    isArticleImageSource(image.getAttribute("src") ?? ""),
  );
}

export function assertCopyableImages(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const count = localImageElements(template.content).length;
  if (count)
    throw new Error(
      `文章含 ${count} 张本地图片，本次未复制。请使用“复制到公众号”选择带图复制，或导出文章 ZIP 保留原图后手工插入。`,
    );
}
