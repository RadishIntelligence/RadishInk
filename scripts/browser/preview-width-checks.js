// 独立 Chromium，Playwright CLI run-code --filename。只在回环预览用合成稿检查换行。
// prettier-ignore
async (page) => {
  const origin = new URL(page.url()).origin;
  if (!origin.startsWith("http://127.0.0.1:")) throw new Error("仅用于本机预览");
  const context = await page.context().browser().newContext({
    viewport: { width: 1380, height: 850 },
  });
  const target = await context.newPage();
  target.setDefaultTimeout(8000);
  const errors = [];
  target.on("pageerror", e => errors.push(e.message));
  const ensure = (ok, reason) => { if (!ok) throw new Error(reason); };
  const button = name => target.getByRole("button", { name, exact: true });
  const separator = target.getByRole("separator", { name: "调整编辑器与预览宽度" });
  const resize = width => target.setViewportSize({ width, height: 850 });
  const measure = async () => {
    await target.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(document.querySelector(".app-main").getAnimations().map(a => a.finished));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    return target.evaluate(() => {
      const width = selector => document.querySelector(selector).getBoundingClientRect().width;
      const p = document.querySelector(".preview-content #wemd > p");
      const range = document.createRange();
      const text = p.firstChild;
      let y;
      const lines = [];
      for (let i = 0; i < text.length; ++i) {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const top = range.getBoundingClientRect().top;
        if (y !== top) { lines.push(i); y = top; }
      }
      const main = document.querySelector("#root");
      return {
        viewport: window.innerWidth, editor: width(".editor-pane"), pane: width(".preview-pane"),
        canvas: width(".preview-content"), text: width(".preview-content #wemd > p"),
        lines: lines.join(), overflow: main.scrollWidth - main.clientWidth,
        stored: localStorage.getItem("radishink-preview-width"),
      };
    });
  };
  const sidebar = async visible => {
    await button(visible ? "显示文件栏" : "隐藏文件栏").click();
    await target.waitForFunction(show => document.querySelector(".history-pane").offsetWidth === (show ? 256 : 0), visible);
  };
  const same = (a, b) => {
    ensure(a.pane === b.pane && a.canvas === b.canvas && a.text === b.text && a.lines === b.lines,
      "非手动调整改变换行 " + JSON.stringify([a, b]));
  };
  try {
    await target.goto(origin);
    await target.locator(".cm-content").waitFor();
    const picking = target.waitForEvent("filechooser");
    await button("文件").click();
    await target.getByRole("menuitem", { name: "导入 Markdown 为新文章…", exact: true }).click();
    const paragraph = "河边有一排柳树，风吹过来，水面上就多了一道微微起伏的绿线。沿着石阶走到桥下，可以看到两只白鹭停在浅滩上。";
    const article = ["---\ntitle: 河边散记\ntheme: morandi-forest\nthemeName: 莫兰迪森林\n---", "# 河边散记", paragraph.repeat(3), "## 桥下的白鹭", paragraph, "另一个段落。"].join("\n\n");
    await (await picking).setFiles({ name: "width.md", mimeType: "text/markdown", buffer: Buffer.from(article) });
    await target.locator(".preview-content h1").getByText("河边散记").first().waitFor();
    const initial = await measure();
    ensure(initial.canvas === 500 && initial.text === 456 && initial.lines.includes(",") && !initial.overflow && initial.stored === null, JSON.stringify(initial));
    await sidebar(false);
    const collapsed = await measure();
    same(initial, collapsed);
    ensure(collapsed.editor === initial.editor + 256, "左栏未吸收侧栏宽度");
    await target.screenshot({ path: "output/playwright/preview-width-collapsed.png" });
    await resize(1680);
    const wide = await measure();
    same(initial, wide);
    ensure(wide.editor > collapsed.editor, "加宽窗口时左栏未变宽");
    const box = await separator.boundingBox();
    await target.mouse.move(box.x + 7, box.y + 100);
    await target.mouse.down();
    await target.mouse.move(box.x + 107, box.y + 100, { steps: 10 });
    await target.mouse.up();
    const manual = await measure();
    ensure(manual.canvas === 400 && manual.lines !== initial.lines && manual.stored === "400", "拖动未重排 " + JSON.stringify(manual));
    await resize(1280);
    await sidebar(true);
    same(manual, await measure());
    const resized = await separator.boundingBox();
    await target.mouse.move(resized.x + 7, resized.y + 100);
    await target.mouse.down();
    await target.mouse.move(resized.x + 7 - 124, resized.y + 100, { steps: 8 });
    await target.mouse.up();
    const custom = await measure();
    ensure(custom.canvas === 524 && custom.stored === "524", "自定义宽度未记住 " + JSON.stringify(custom));
    await target.reload();
    await target.locator(".preview-content h1").getByText("河边散记").first().waitFor();
    same(custom, await measure());
    await button("恢复默认预览宽度").click();
    const reset = await measure();
    same(initial, reset);
    ensure(!reset.overflow, "1280px 桌面不应溢出 " + JSON.stringify(reset));
    await separator.press("ArrowRight");
    ensure((await measure()).canvas === 484, "键盘调整错误");
    await separator.dblclick();
    same(initial, await measure());
    await resize(1120);
    const narrow = await measure();
    same(initial, narrow);
    ensure(narrow.editor === 340 && narrow.overflow > 0, "左栏过窄或右栏遭裁切 " + JSON.stringify(narrow));
    const right = await target.evaluate(() => {
      const root = document.querySelector("#root");
      root.scrollLeft = root.scrollWidth;
      const edge = document.querySelector(".preview-pane").getBoundingClientRect().right;
      root.scrollLeft = 0;
      return edge;
    });
    ensure(right <= narrow.viewport, "横向滚动后预览仍被遮挡");
    await sidebar(false);
    const narrowCollapsed = await measure();
    same(initial, narrowCollapsed);
    ensure(!narrowCollapsed.overflow, "收起侧栏后有多余滚动");
    ensure(!errors.length, errors.join(" | "));
    return { initial, collapsed, wide, manual, custom, reset, narrow, narrowCollapsed, errors };
  } catch (error) {
    await target.screenshot({ path: "output/playwright/preview-width-failure.png" });
    throw error;
  } finally {
    await context.close();
  }
}
