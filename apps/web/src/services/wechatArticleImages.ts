import {
  IMAGE_LIMITS,
  validateImageBlob,
} from "../components/ArticleAssets/imagePolicy";
import type { ArticleAsset } from "../storage/articles/articleContract";
import {
  articleAssetPathFromSource,
  localImageElements,
} from "../utils/articleImageSources";

export interface WechatImageChoice {
  mode: "embed" | "placeholders";
  assets: readonly ArticleAsset[];
  isCurrent: () => boolean;
}

const marker = "data-ri-local-image";

const isLayoutSpace = (node: Node) =>
  node.nodeType === Node.TEXT_NODE &&
  /^[\t\r\n ]*$/.test(node.textContent ?? "");

/** 先确定公众号正文范围，再取出本地路径，避免请求站点或反复解析大段 Base64。 */
export function prepareWechatBody(html: string, omitLeadingTitle = false) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const root = template.content;
  // 公众号有独立标题栏。只移除正文前的文字标题，避免丢失图片或复制出空稿。
  const first = root.firstElementChild;
  const omitTitle =
    omitLeadingTitle &&
    first?.tagName === "H1" &&
    first.nextElementSibling &&
    !first.querySelector("img, svg, video, audio, picture") &&
    !first.previousSibling?.textContent?.trim();
  if (omitTitle) first.remove();
  const images = localImageElements(root);
  const candidates = root.querySelectorAll("img[srcset], source[srcset]");
  const figures = root.querySelectorAll("figure");
  if (!omitTitle && !images.length && !candidates.length && !figures.length)
    return { html, sources: [] };

  // 只去掉块间由 Markdown 渲染出来的排版换行，避免粘贴时被解释为空行。
  for (const figure of figures) {
    for (const node of [figure.previousSibling, figure.nextSibling]) {
      if (node && isLayoutSpace(node) && node.textContent?.includes("\n"))
        node.remove();
    }
  }
  for (const element of candidates) element.removeAttribute("srcset");
  for (const element of root.querySelectorAll(`[${marker}]`))
    element.removeAttribute(marker);
  const sources = images.map((image, index) => {
    const source = image.getAttribute("src")!;
    image.removeAttribute("src");
    image.removeAttribute("data-src");
    image.setAttribute(marker, String(index));
    const link = image.closest("a[href]");
    if (link?.getAttribute("href") === source) link.removeAttribute("href");
    return source;
  });
  return { html: template.innerHTML.trimStart(), sources };
}

function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("读取图片失败"));
    reader.onabort = () => reject(new Error("图片读取已取消"));
    reader.readAsDataURL(blob);
  });
}

async function encodeImage(bytes: Blob) {
  const { blob, width } = await validateImageBlob(bytes);
  return { url: await readDataUrl(blob), width };
}

export function assertCopyCurrent(choice: WechatImageChoice) {
  if (!choice.isCurrent()) throw new Error("文章或工作区已变化，请重新复制");
}

function replaceWithSection(
  element: HTMLElement,
  children = [...element.childNodes],
) {
  const section = document.createElement("section");
  for (const { name, value } of element.attributes)
    section.setAttribute(name, value);
  section.append(...children);
  element.replaceWith(section);
  return section;
}

/** CSS 内联、图注行高冻结之后再调整公众号副本，保留预览的主题样式。 */
function normalizeEmbeddedFigure(image: HTMLImageElement) {
  const media =
    image.parentElement?.tagName === "A" ? image.parentElement : image;
  const figure = media.parentElement;
  if (figure?.tagName !== "FIGURE") return;
  // 仅处理独立图片或图片链接。手写的混排内容不能继承图片的零行高。
  if (
    media !== image &&
    [...media.childNodes].some((node) => node !== image && !isLayoutSpace(node))
  )
    return;
  const children = [...figure.childNodes].filter(
    (node) => !isLayoutSpace(node),
  );
  const caption = figure.querySelector<HTMLElement>(":scope > figcaption");
  if (children[0] !== media || children.length !== (caption ? 2 : 1)) return;

  for (const node of [figure.previousSibling, figure.nextSibling]) {
    if (node && isLayoutSpace(node)) node.remove();
  }
  const group = replaceWithSection(figure, children);
  group.style.lineHeight = "0";
  // 公众号实贴仍有图组留白，只清零图组和相邻段落相接的外距。
  group.style.marginTop = "0";
  group.style.marginBottom = "0";
  const before = group.previousSibling;
  const after = group.nextSibling;
  if (before instanceof HTMLParagraphElement) before.style.marginBottom = "0";
  if (after instanceof HTMLParagraphElement) after.style.marginTop = "0";
  if (caption) {
    const label = replaceWithSection(caption);
    if (
      !label.style.lineHeight ||
      /^(inherit|unset)$/.test(label.style.lineHeight)
    )
      label.style.lineHeight = "normal";
  }
}

/** 仅处理本次正文实际引用的图片。任何一张失败都不能写入一份缺图的富文本。 */
export async function applyWechatImages(
  container: HTMLElement,
  sources: string[],
  choice: WechatImageChoice,
) {
  const images = [
    ...container.querySelectorAll<HTMLImageElement>(`img[${marker}]`),
  ];
  if (
    images.length !== sources.length ||
    images.some((image, i) => image.getAttribute(marker) !== String(i))
  )
    throw new Error("排版后图片位置发生变化，请检查原稿");

  const assets = new Map(choice.assets.map(({ path, bytes }) => [path, bytes]));
  const encoded = new Map<string, Awaited<ReturnType<typeof encodeImage>>>();
  let total = 0;
  for (const [index, image] of images.entries()) {
    assertCopyCurrent(choice);
    image.removeAttribute(marker);
    if (choice.mode === "placeholders") {
      image.replaceWith(`【待插图 ${index + 1}】`);
      continue;
    }
    try {
      const path = articleAssetPathFromSource(sources[index]);
      const bytes = assets.get(path);
      if (!bytes) throw new Error("当前文章缺少原图");
      // 同一文件只解码一次，但每次嵌入都会增加剪贴板体积。
      total += bytes.size;
      if (total > IMAGE_LIMITS.batchBytes)
        throw new Error("本地图片合计超过 32 MiB");
      let data = encoded.get(path);
      if (!data) {
        data = await encodeImage(bytes);
        encoded.set(path, data);
      }
      normalizeEmbeddedFigure(image);
      image.setAttribute("src", data.url);
      image.setAttribute("data-w", String(data.width));
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new Error(
        `第 ${index + 1} 张本地图片无法嵌入（${reason}）。可改选“仅复制正文”后手工插图。`,
        { cause },
      );
    }
  }
}
