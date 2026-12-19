import { Blob as NodeBlob } from "node:buffer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import toast from "react-hot-toast";
import { copyToWechat } from "../../services/wechatCopyService";
import type { WechatImageChoice } from "../../services/wechatArticleImages";
import { builtInThemes } from "../../store/themes/builtInThemes";

vi.mock("react-hot-toast", () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("../../services/wechatMermaidRenderer", () => ({
  renderMermaidBlocks: vi.fn(),
}));
vi.mock("../../services/wechatMathCompat", () => ({
  renderHighRiskMathAsImages: vi.fn(async () => ({
    imageCount: 0,
    fallbackCount: 0,
  })),
  stripHiddenMathMarkupForWechat: vi.fn(),
}));

const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGPQ6AloAAADaQGFqnByCwAAAABJRU5ErkJggg==";
const gif = "R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";
const blob = (base64: string) =>
  new NodeBlob([Buffer.from(base64, "base64")]) as unknown as Blob;
const original = { path: "asset/图 1.png", bytes: blob(png) };
const second = { path: "asset/2.gif", bytes: blob(gif) };
const markdown = [
  "前文 **重点**",
  "![图注一](<asset/图 1.png>){.cover}",
  "中间 ![插图](asset/2.gif) 继续",
  '<img src="asset/%E5%9B%BE%201.png" srcset="asset/wrong.png 2x" data-src="blob:wrong" onerror="bad()">',
  "![站点](/pwa/icon-192.png)",
  "![外链](https://example.org/sample.png)",
  "尾段",
].join("\n\n");
const written = new Map<string, string>();
const exec = vi.fn(() => {
  const event = new Event("copy", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      setData: (type: string, data: string) => written.set(type, data),
    },
  });
  document.dispatchEvent(event);
  return true;
});
function choice(overrides: Partial<WechatImageChoice> = {}): WechatImageChoice {
  return {
    mode: "embed",
    assets: [second, original],
    isCurrent: () => true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  written.clear();
  vi.stubGlobal("localStorage", { getItem: () => null });
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ width: 1, height: 1, close: vi.fn() })),
  );
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: exec,
  });
});
afterEach(() => {
  Reflect.deleteProperty(document, "execCommand");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("本地图片复制到公众号", () => {
  it("莫兰迪森林保留首图、图注和段内强调，收紧手写与自动追加的参考资料", async () => {
    const url = "https://example.org/reading?lang=zh&v=1#page=7";
    const article = [
      "# 文章标题",
      "![封面说明](asset/2.gif)",
      "带**重点**、==高亮==和[扩展阅读](https://example.org/extra)的正文。",
      "![插图说明](<asset/图 1.png>)",
      "接下来的内容。",
      "用于对照段距的普通段落。",
      "## 参考资料",
      "〔1〕 资料名称",
      url,
    ].join("\n\n");
    const css = builtInThemes.find(
      (theme) => theme.id === "morandi-forest",
    )!.css;
    await copyToWechat(article, css, {
      omitLeadingTitle: true,
      chooseLocalImages: async () => choice(),
    });
    const html = written.get("text/html")!;
    expect(html).not.toMatch(/gradient\(|data-ignore-dm|文章标题/);
    expect(written.get("text/plain")).not.toContain("文章标题");
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector("strong")?.textContent).toBe("重点");
    expect(doc.querySelector("mark")?.textContent).toBe("高亮");
    expect(doc.querySelector("h2")?.textContent).toContain("参考资料");
    expect(doc.images).toHaveLength(2);
    const paragraphGap =
      doc.querySelector<HTMLElement>("p + p")!.style.marginBottom;
    expect(paragraphGap).toBe("26px");
    expect(doc.querySelector("figure, figcaption")).toBeNull();
    for (const image of doc.images) {
      const figure = image.parentElement!;
      expect(figure.tagName).toBe("SECTION");
      expect(figure.style.lineHeight).toBe("0");
      expect(figure.style.marginTop).toBe("0px");
      expect(figure.style.marginBottom).toBe("0px");
      expect(figure.style.paddingLeft).toBe("22px");
      expect(figure.style.paddingRight).toBe("22px");
      expect(figure.previousSibling).toBe(figure.previousElementSibling);
      expect(figure.nextSibling).toBe(figure.nextElementSibling);
      expect(image.style.marginBottom).toBe("0px");
      const caption = image.nextSibling as HTMLElement;
      expect(caption.tagName).toBe("SECTION");
      expect(caption.style.marginTop).toBe("6px");
      expect(caption.style.lineHeight).toBe("19.5px");
      expect(caption.textContent).toBe(image.alt);
    }
    const body = doc.images[0].parentElement!.nextElementSibling as HTMLElement;
    expect(body.style.marginTop).toBe("0px");
    expect(body.style.marginBottom).toBe("0px");
    expect(body.nextSibling).toBe(doc.images[1].parentElement);
    expect(body.style.lineHeight).toBe("32px");
    const after = doc.images[1].parentElement!
      .nextElementSibling as HTMLElement;
    expect(after.style.marginTop).toBe("0px");
    expect(after.style.marginBottom).toBe(paragraphGap);
    const label = doc.querySelector<HTMLElement>(".reference-label")!;
    expect(label.style.marginBottom).toBe("2px");
    const addresses = [
      ...doc.querySelectorAll<HTMLElement>(
        ".reference-url, .footnote-item p + p",
      ),
    ];
    expect(addresses.map((p) => p.textContent)).toEqual([
      url,
      "https://example.org/extra",
    ]);
    for (const address of addresses) {
      expect(address.style.marginTop).toBe("0px");
      expect(address.style.marginBottom).toBe("12px");
      expect(address.style.lineHeight).toBe("21px");
      expect(address.style.wordBreak).toBe("break-all");
    }
  });

  it("只清零图组和相邻正文接触的外距，保留段间、左右和图注样式", async () => {
    const input = "上一段\n\n图前\n\n![说明](asset/2.gif)\n\n图后\n\n下一段";
    const css = `
      #wemd p { margin: 16px 4px 20px 8px; }
      #wemd figure { margin: 22px 3px 18px 5px; }
      #wemd figcaption { margin-top: 7px; }
    `;
    await copyToWechat(input, css, { chooseLocalImages: async () => choice() });
    const doc = new DOMParser().parseFromString(
      written.get("text/html")!,
      "text/html",
    );
    const margins = (node: HTMLElement) => {
      const { marginTop, marginRight, marginBottom, marginLeft } = node.style;
      return [marginTop, marginRight, marginBottom, marginLeft];
    };
    expect([...doc.querySelectorAll("p")].map(margins)).toEqual([
      ["16px", "4px", "20px", "8px"],
      ["16px", "4px", "0px", "8px"],
      ["0px", "4px", "20px", "8px"],
      ["16px", "4px", "20px", "8px"],
    ]);
    expect(margins(doc.images[0].parentElement!)).toEqual([
      "0px",
      "3px",
      "0px",
      "5px",
    ]);
    expect(
      (doc.images[0].nextElementSibling as HTMLElement).style.marginTop,
    ).toBe("7px");
  });

  it("带图复制保留原字节、重复引用顺序、图注和主题，不把路径或备用来源带入剪贴板", async () => {
    const chooseLocalImages = vi.fn(async () => choice());
    await copyToWechat(markdown, "#wemd img.cover {border-radius: 9px}", {
      chooseLocalImages,
    });
    expect(chooseLocalImages).toHaveBeenCalledWith(3);
    expect(createImageBitmap).toHaveBeenCalledTimes(2);
    expect(exec).toHaveBeenCalledTimes(1);
    const html = written.get("text/html")!;
    const doc = new DOMParser().parseFromString(html, "text/html");
    const images = [...doc.images];
    expect(images.map((img) => img.getAttribute("src"))).toEqual([
      "data:image/png;base64," + png,
      "data:image/gif;base64," + gif,
      "data:image/png;base64," + png,
      new URL("/pwa/icon-192.png", window.location.href).href,
      "https://example.org/sample.png",
    ]);
    expect(images[0].style.borderRadius).toBe("9px");
    expect(images[0].getAttribute("data-w")).toBe("1");
    expect(images[0].nextElementSibling?.textContent).toBe("图注一");
    expect(images[0].parentElement?.tagName).toBe("SECTION");
    expect(images[1].parentElement?.tagName).toBe("P");
    expect(
      images[3].closest("figure")?.querySelector("figcaption")?.textContent,
    ).toBe("站点");
    expect(
      images[4].closest("figure")?.querySelector("figcaption")?.textContent,
    ).toBe("外链");
    expect(html).not.toMatch(/asset\/|blob:|data-ri-local|srcset|onerror/);
    expect(written.get("text/plain")).toMatch(/前文.*重点[\s\S]*尾段/);
    expect(toast.success).toHaveBeenCalledWith(
      expect.stringContaining("3 张本地图片"),
      expect.anything(),
    );
  });

  it("连续插图支持无图注和图片链接，保留图注内联内容与行高", async () => {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) =>
        key === "wemd-link-to-footnote" ? "false" : null,
    });
    const input =
      "![](asset/2.gif)\n\n[![一段**图注**](asset/2.gif)](https://example.org/)";
    await copyToWechat(input, "#wemd figcaption { line-height: 23px }", {
      chooseLocalImages: async () => choice(),
    });
    const doc = new DOMParser().parseFromString(
      written.get("text/html")!,
      "text/html",
    );
    const first = doc.images[0].parentElement!;
    expect(first.tagName).toBe("SECTION");
    expect(first.childNodes).toHaveLength(1);
    const link = doc.images[1].closest("a")!;
    expect(link.getAttribute("href")).toBe("https://example.org/");
    expect(link.parentElement?.tagName).toBe("SECTION");
    expect(first.nextSibling).toBe(link.parentElement);
    const caption = link.nextSibling as HTMLElement;
    expect(caption.style.lineHeight).toBe("23px");
    expect(caption.querySelector("strong")?.textContent).toBe("图注");
  });

  it("默认链接转脚注时，含编号的图组仍保留编号、图注和目标网址", async () => {
    await copyToWechat("[![图注](asset/2.gif)](https://example.org/)", "", {
      chooseLocalImages: async () => choice(),
    });
    const doc = new DOMParser().parseFromString(
      written.get("text/html")!,
      "text/html",
    );
    const group = doc.images[0].closest("figure")!;
    expect(group.style.lineHeight).not.toBe("0");
    expect(group.querySelector("sup")?.textContent).toBe("[1]");
    expect(group.querySelector("figcaption")?.textContent).toBe("图注");
    expect(doc.querySelector(".footnotes")?.textContent).toContain(
      "https://example.org/",
    );
  });

  it("手写图文混排不应用零行高，不删除正文或显式换行", async () => {
    await copyToWechat(
      '<figure>说明<img src="asset/2.gif"><br>下一行</figure>',
      "",
      {
        chooseLocalImages: async () => choice(),
      },
    );
    const doc = new DOMParser().parseFromString(
      written.get("text/html")!,
      "text/html",
    );
    const figure = doc.querySelector("figure")!;
    expect(figure.textContent).toBe("说明下一行");
    expect(figure.style.lineHeight).not.toBe("0");
    expect(figure.querySelector("img + br")).not.toBeNull();
  });

  it("仅正文无需读取资源，保留编号位置、图注和外链", async () => {
    const write = vi.fn(async (_payload: { html: string; text: string }) => ({
      success: true,
    }));
    vi.stubGlobal("electron", {
      isElectron: true,
      platform: "darwin",
      clipboard: { writeHTML: write },
    });
    await copyToWechat(markdown, "", {
      chooseLocalImages: async () =>
        choice({ mode: "placeholders", assets: [] }),
    });
    const { html, text } = write.mock.calls[0][0];
    expect(text).toMatch(
      /【待插图 1】[\s\S]*图注一[\s\S]*中间 【待插图 2】 继续[\s\S]*【待插图 3】/,
    );
    expect(html).not.toMatch(/asset\/|blob:|data-ri-local|srcset|data:image/);
    expect(html).toContain("https://example.org/sample.png");
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it("取消后不写入也不报成功，清除临时 DOM", async () => {
    const nodes = document.body.childElementCount;
    await copyToWechat(markdown, "", { chooseLocalImages: async () => null });
    expect(document.body.childElementCount).toBe(nodes);
    expect(exec).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("重复引用按嵌入次数计入 32 MiB 上限", async () => {
    // 模拟大图的文件大小，避免在测试进程中分配几十 MiB 的剪贴板副本。
    const bytes = blob(png);
    Object.defineProperty(bytes, "size", { value: 9 * 1024 * 1024 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      copyToWechat("![图](asset/large.png)\n\n".repeat(4), "", {
        chooseLocalImages: async () =>
          choice({ assets: [{ path: "asset/large.png", bytes }] }),
      }),
    ).rejects.toThrow(/第 4 张.*32 MiB/);
    expect(exec).not.toHaveBeenCalled();
  });

  it("图片头有效但实际解码失败时保留剪贴板", async () => {
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error("解码失败"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      copyToWechat("![图](asset/2.gif)", "", {
        chooseLocalImages: async () => choice(),
      }),
    ).rejects.toThrow(/第 1 张.*解码失败/);
    expect(exec).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it.each([
    [
      "中途缺图",
      "![首图](asset/2.gif)\n\n![缺图](asset/missing.png)",
      /第 2 张/,
    ],
    ["越界", "![图](asset/%2E%2E%2Fsecret.png)", /无法嵌入/],
    ["临时 URL", '<img src="blob:private">', /无法嵌入/],
    ["伪装图片", "![图](asset/bad.png)", /格式/],
  ])("%s时不写入部分正文", async (_, input, message) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      copyToWechat(input, "", {
        chooseLocalImages: async () =>
          choice({
            assets: [
              second,
              { path: "asset/bad.png", bytes: blob("PHN2Zy8+") },
            ],
          }),
      }),
    ).rejects.toThrow(message);
    expect(toast.success).not.toHaveBeenCalled();
    expect(exec).not.toHaveBeenCalled();
  });

  it("异步解码期间切换文章会取消复制", async () => {
    let current = true;
    vi.mocked(createImageBitmap).mockImplementationOnce(async () => {
      current = false;
      return { width: 1, height: 1, close: vi.fn() } as ImageBitmap;
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      copyToWechat("![图](asset/2.gif)", "", {
        chooseLocalImages: async () => choice({ isCurrent: () => current }),
      }),
    ).rejects.toThrow("文章或工作区已变化");
    expect(exec).not.toHaveBeenCalled();
  });
});
