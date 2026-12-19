// 固定 Web 构建，Playwright CLI run-code --filename。仅在独立临时 Chromium 中使用合成稿。
// prettier-ignore
async (page) => {
  const origin = new URL(page.url()).origin;
  if (!origin.startsWith("http://127.0.0.1:")) throw new Error("仅用于本机预览");
  const context = await page.context().browser().newContext({ acceptDownloads: true, hasTouch: true });
  const target = await context.newPage();
  target.setDefaultTimeout(12000);
  const errors = [];
  target.on("pageerror", error => errors.push(error.message));
  target.on("request", request => {
    if (/\/asset\//.test(request.url())) errors.push("本地资源发起了 HTTP 请求");
  });
  const ensure = (ok, reason) => {
    if (!ok) throw new Error(reason);
  };
  const button = name => target.getByRole("button", { name, exact: true });
  const dialog = target.getByRole("dialog");
  const editor = target.locator(".cm-content");
  const firstUrl = "https://example.org/articles/test/reading-for-this-example?lang=zh&v=1#page=7";
  const secondUrl = "https://example.org/other";
  const toggleTitle = async () => {
    const label = /^复制到公众号时保留标题/;
    const direct = target.getByRole("button", { name: label });
    if (await direct.isVisible()) await direct.click();
    else {
      await button("更多编辑工具").click();
      await target.getByRole("menuitemcheckbox", { name: label }).click();
    }
  };
  const importFile = async (label, file) => {
    const importing = target.waitForEvent("filechooser");
    await button("文件").click();
    await target.getByRole("menuitem", { name: label, exact: true }).click();
    await (await importing).setFiles(file);
    await target.getByText("已导入为新文章", { exact: true }).first().waitFor();
  };
  const copy = async () => {
    await button("复制到公众号").click();
    await dialog.getByText("正文含 3 张本地图片").waitFor();
  };
  const embed = async () => {
    await button("连同本地图片复制（实验性）").click();
    await target.getByText(/已复制正文和 3 张本地图片/).first().waitFor();
    await dialog.waitFor({ state: "hidden" });
  };
  const read = () => target.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const html = await (await item.getType("text/html")).text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    return {
      images: [...doc.images].map(image => image.getAttribute("src")),
      captions: [...doc.images].map(image => image.nextElementSibling?.textContent),
      body: doc.body.textContent,
      strong: doc.querySelector("strong")?.textContent,
      title: doc.querySelector("h1")?.textContent.trim(),
      gradient: /gradient\(|data-ignore-dm/i.test(html),
      paragraphGap: doc.querySelector("p + p")?.previousElementSibling.style.marginBottom,
      figures: [...doc.images].map(image => {
        const group = image.parentElement;
        const caption = image.nextElementSibling;
        return [
          group.style.marginTop, group.style.marginBottom, image.style.marginBottom,
          caption?.style.marginTop, group.nextElementSibling?.style.marginTop,
          group.previousElementSibling?.style.marginBottom,
          group.nextSibling === group.nextElementSibling && group.previousSibling === group.previousElementSibling &&
            group.firstChild === image && image.nextSibling === caption && group.lastChild === caption,
          group.localName, group.style.lineHeight, caption?.localName, caption?.style.lineHeight,
        ];
      }),
      labels: [...doc.querySelectorAll(".reference-label")].map(p => p.style.marginBottom),
      urls: [...doc.querySelectorAll(".reference-url")].map(p => [
        p.textContent, p.style.marginTop, p.style.marginBottom, p.style.lineHeight, p.style.wordBreak,
      ]),
      leaks: /asset\/|blob:|data-ri-local-image/.test(html),
    };
  });
  try {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    await target.goto(origin);
    await editor.waitFor();
    const images = await target.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 960;
      canvas.height = 360;
      const ctx = canvas.getContext("2d");
      return ["#136449", "#235083", "#95431f"].map((color, i) => {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 960, 360);
        ctx.fillStyle = "#fff";
        ctx.font = "bold 88px sans-serif";
        ctx.fillText("本地图片   0" + (i + 1), 66, 164);
        ctx.font = "36px sans-serif";
        ctx.fillText("RadishInk    /    公众号转存测试    ·    960 × 360", 70, 260);
        return canvas.toDataURL("image/png");
      });
    });
    await importFile("导入 Markdown 为新文章…", {
      name: "公众号图片测试.md", mimeType: "text/markdown",
      buffer: Buffer.from("---\ntitle: 公众号图片测试\ntheme: morandi-forest\nthemeName: 莫兰迪森林\n---\n\n# 公众号图片测试"),
    });
    await editor.press("ControlOrMeta+End");
    const picking = target.waitForEvent("filechooser");
    await button("选择图片").click();
    await (await picking).setFiles(images.map((url, i) => ({
      name: "test-" + i + ".png", mimeType: "image/png",
      buffer: Buffer.from(url.split(",")[1], "base64"),
    })));
    await target.locator('.preview-content img[src^="blob:"]').nth(2).waitFor();
    const paths = (await editor.innerText()).match(/asset\/image-[a-z0-9-]+\.png/g);
    ensure(paths?.length === 3, "插图数量错误");
    const article = [
      "# 公众号图片测试",
      "![图一 · 绿色](" + paths[0] + ")",
      "开始。请检查三张图片的**顺序和清晰度**。",
      "请比较这段文字前后的留白。",
      "![图二 · 蓝色](" + paths[1] + ")",
      "第二张与第三张之间有这一段。",
      "![图三 · 橙色](" + paths[2] + ")",
      "结束。保存并重开草稿，再核对三张图片与图注。",
      "## 参考资料",
      "〔1〕 第一条说明",
      firstUrl,
      "〔2〕 第二条说明",
      secondUrl,
    ].join("\n\n");
    await editor.fill(article);
    await target.locator(".preview-content figcaption").getByText("图三 · 橙色").waitFor();
    await target.locator(".preview-content h1").getByText("公众号图片测试").first().waitFor();
    const preview = await target.locator(".preview-content .reference-url").first().evaluate(p => getComputedStyle(p).lineHeight);
    ensure(preview === "21px", "预览参考资料行高不正确 " + preview);
    const gaps = await target.locator(".preview-content figure").nth(1).evaluate(f => {
      const image = f.querySelector("img").getBoundingClientRect();
      const caption = f.querySelector("figcaption").getBoundingClientRect();
      const before = f.previousElementSibling.getBoundingClientRect();
      return [
        before.top - f.previousElementSibling.previousElementSibling.getBoundingClientRect().bottom,
        image.top - before.bottom,
        caption.top - image.bottom,
        f.nextElementSibling.getBoundingClientRect().top - caption.bottom,
      ];
    });
    const [paragraphGap, before, caption, after] = gaps;
    ensure(paragraphGap === 26 && before === paragraphGap && caption === 6 && after === paragraphGap, "预览图文间距错误 " + gaps);
    const original = await editor.innerText();
    await copy();
    await dialog.screenshot({ path: "output/playwright/wechat-local-copy.png" });
    await embed();
    const checkImages = async (includeTitle = false) => {
      const result = await read();
      ensure(JSON.stringify(result.images) === JSON.stringify(images), "原图字节或顺序错误");
      ensure(result.captions.join("|") === "图一 · 绿色|图二 · 蓝色|图三 · 橙色", "图注丢失");
      ensure(!result.leaks && result.strong === "顺序和清晰度" && result.body.includes("结束。"), "格式、正文或图片地址错误");
      ensure(!result.gradient, "仍有渐变或跳过检测属性");
      ensure(includeTitle ? result.title === "公众号图片测试" : !result.body.includes("公众号图片测试"), "开头标题处理错误");
      ensure(result.paragraphGap === paragraphGap + "px", "普通段距被更改 " + result.paragraphGap);
      ensure(result.figures.length === 3 && result.figures.every(([top, bottom, imgBottom, caption, next, prev, adjacent, ...layout], i) =>
        top === "0px" && bottom === "0px" && imgBottom === "0px" && caption === "6px" && next === "0px" &&
        (i === 0 || prev === "0px") && adjacent && layout.join() === "section,0,section,19.5px"
      ), "图文间距错误 " + JSON.stringify(result.figures));
      ensure(result.labels.join() === "2px,2px" && result.urls.length === 2 && result.urls.every(([url, ...style], i) =>
        url === [firstUrl, secondUrl][i] && style.join() === "0px,12px,21px,break-all"
      ), "参考资料间距或网址错误 " + JSON.stringify([result.labels, result.urls]));
    };
    await checkImages();
    await toggleTitle();
    await copy();
    await embed();
    await checkImages(true);
    await toggleTitle();
    await copy();
    await embed();
    await checkImages();
    await copy();
    await button("取消").click();
    await dialog.waitFor({ state: "hidden" });
    await checkImages();
    await copy();
    await button("仅复制正文，保留插图位置").click();
    await dialog.waitFor({ state: "hidden" });
    const text = await read();
    ensure(!text.images.length && !text.leaks && /【待插图 1】[\s\S]*图一[\s\S]*【待插图 2】[\s\S]*图二[\s\S]*【待插图 3】[\s\S]*图三/.test(text.body), "缺少位置或图注");
    ensure(await editor.innerText() === original, "修改了原始文章");
    await target.locator(".premium-toast").first().waitFor({ state: "hidden" });
    const download = target.waitForEvent("download");
    await button("文件").click();
    await target.getByRole("menuitem", { name: "导出当前文章包（.zip）", exact: true }).click();
    const zip = await download;
    await zip.saveAs("output/playwright/wechat-morandi-images.zip");
    await target.evaluate(() => {
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("wechat-copy-fixture", { create: true });
    });
    await button("存储模式").click();
    await target.getByRole("button", { name: /^本地文件夹 / }).click();
    await button("关闭").click();
    const stream = await zip.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    await importFile("导入文章包（.zip）…", {
      name: "公众号图片测试.zip", mimeType: "application/zip", buffer: Buffer.concat(chunks),
    });
    await target.locator('.preview-content img[src^="blob:"]').nth(2).waitFor();
    await target.setViewportSize({ width: 390, height: 844 });
    await target.locator('.mobile-toolbar button[aria-label="复制到公众号"]').waitFor();
    await copy();
    await target.screenshot({ path: "output/playwright/wechat-local-mobile.png", animations: "disabled" });
    const box = await dialog.boundingBox();
    ensure(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844, "移动端对话框被裁切");
    await embed();
    await checkImages();
    ensure(!errors.length, errors.join(" | "));
    return { version: context.browser().version(), images: images.length, gaps, checks: ["浏览器存储", "剪贴板原字节与顺序", "莫兰迪森林图注及加粗", "首标题开关", "参考资料间距和网址", "取消", "正文占位", "原稿不变", "ZIP 回导到 OPFS 目录", "390px 带图复制"], errors };
  } catch (error) {
    await target.screenshot({ path: "output/playwright/wechat-check-failure.png" });
    throw new Error(String(error) + " " + errors.join(" | "));
  } finally {
    await context.close();
  }
}
