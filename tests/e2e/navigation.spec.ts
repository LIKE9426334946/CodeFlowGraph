import { expect, test, type Page } from "@playwright/test";
import type { Gallery } from "../../src/types";

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 1800"><rect width="500" height="1800" fill="white"/></svg>';
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const gallery = async (page: Page): Promise<Gallery> =>
  (await page.request.get("/api/gallery")).json();
async function seed(page: Page, count = 3) {
  for (const folder of (await gallery(page)).folders) {
    const response = await page.request.delete("/api/folders/" + folder.id, {
      data: { revision: folder.revision },
    });
    expect(response.ok()).toBeTruthy();
  }
  const post = async (path: string, data: object) => {
    const response = await page.request.post("/api/" + path, { data });
    expect(response.ok()).toBeTruthy();
    return response.json();
  };
  const add = async (folderId: string, name: string) =>
    (
      await post("images", {
        folderId,
        name,
        svg: { name: name + ".svg", content: svg },
        code: "def forward(x):\n    return x",
      })
    ).image.id;
  const models = (await post("folders", { name: "分割模型" })).gallery
    .activeFolderId;
  const first = await add(models, "1 编码器");
  for (let n = count; n >= 2; n--) await add(models, n + " 编码器");
  const other = (await post("folders", { name: "注意力" })).gallery
    .activeFolderId;
  const target = await add(other, "CBAM");
  await post("folders", { name: "待整理" });
  await post("gallery/open", { id: first });
  return { models, first, target };
}

test("long lists keep their position across navigation, search and reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 650 });
  await seed(page, 32);
  await page.goto("/");
  const list = page.locator(".folder-list");
  const top = () => list.evaluate((el) => el.scrollTop);
  const item = button(page, "打开图片：22 编码器");
  const search = page.getByRole("textbox", { name: "搜索目录或图片" });
  await expect(button(page, "上一张")).toBeDisabled();
  await item.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const before = await top();
  expect(before).toBeGreaterThan(300);
  await item.click();
  await expect(item).toHaveAttribute("aria-pressed", "true");
  expect(await top()).toBe(before);
  await button(page, "下一张").click();
  await expect(page.locator(".file-name")).toHaveText("23 编码器");
  await button(page, "上一张").click();
  await expect(page.locator(".file-name")).toHaveText("22 编码器");
  expect(await top()).toBe(before);
  await search.fill("注意力");
  await expect(button(page, "打开图片：CBAM")).toBeVisible();
  await search.press("Escape");
  await expect.poll(top).toBe(before);
  await page.reload();
  await expect(item).toBeInViewport();
  expect(await top()).toBe(before);
  await search.fill("cbam");
  await button(page, "打开图片：CBAM").click();
  await expect(page.locator(".file-name")).toHaveText("CBAM");
  await button(page, "清空搜索").click();
  await expect(button(page, "打开图片：CBAM")).toBeInViewport();
  await expect(button(page, "打开目录：分割模型")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(button(page, "下一张")).toBeDisabled();
  await button(page, "全部折叠").click();
  await expect(page.locator(".image-item")).toHaveCount(0);
  await button(page, "定位当前图片").click();
  await expect(page.locator(".image-item")).toHaveCount(1);
  await button(page, "全部展开").click();
  await expect(page.locator(".image-item")).toHaveCount(33);
  await expect(page.getByText("此目录暂无图片")).toBeVisible();
});

test("expanding other folders never switches the active drawing or resets its zoom", async ({
  page,
}) => {
  const { first } = await seed(page, 10);
  await page.goto("/");
  await button(page, "放大图片").click();
  const viewport = page.locator(".svg-viewport");
  await viewport.evaluate((el) => {
    el.scrollTop = 360;
  });
  const drawing = await page.locator("#display-svg").elementHandle();
  const scale = await page.locator(".zoom-label").textContent();
  for (const name of ["注意力", "分割模型", "待整理", "分割模型"])
    await button(page, "打开目录：" + name).click();
  await expect(page.locator(".folder-item[aria-expanded=true]")).toHaveCount(3);
  expect(await drawing!.evaluate((el) => el.isConnected)).toBe(true);
  expect(await viewport.evaluate((el) => el.scrollTop)).toBe(360);
  await expect(page.locator(".zoom-label")).toHaveText(scale!);
  expect((await gallery(page)).activeImageId).toBe(first);
  const review = page.getByRole("checkbox", { name: "已复习" });
  await review.click();
  await expect(review).toBeChecked();
  await expect(button(page, "打开目录：分割模型").locator("small")).toHaveText(
    "1 / 10",
  );
  await expect(
    page.locator(".image-row.active.done .reviewed-mark"),
  ).toBeVisible();
  await button(page, "下一张").click();
  await expect(page.locator(".file-name")).toHaveText("2 编码器");
});

test("row menus target the chosen image and folder independently of the viewer", async ({
  page,
}) => {
  const { models, first, target } = await seed(page);
  await page.goto("/admin");
  await button(page, "打开目录：注意力").click();
  const command = async (name: string, action: string) => {
    await button(page, "图片操作：" + name).click();
    await page
      .locator(".row-menu")
      .getByRole("button", { name: action, exact: true })
      .click();
  };
  await command("CBAM", "锁定图片");
  await expect(
    button(page, "打开图片：CBAM").getByLabel("图片已锁定"),
  ).toBeVisible();
  await command("CBAM", "重命名图片");
  await page.getByRole("textbox", { name: "图片名称" }).fill("通道注意力");
  await button(page, "保存名称").click();
  await command("通道注意力", "移动图片");
  await page.getByRole("combobox", { name: "目标目录" }).selectOption(models);
  await button(page, "确认移动").click();
  await expect(button(page, "打开目录：分割模型").locator("small")).toHaveText(
    "0 / 4",
  );
  const updated = await gallery(page);
  expect(updated.images.find((i) => i.id === target)).toMatchObject({
    name: "通道注意力",
    folderId: models,
    locked: true,
  });
  expect(updated.activeImageId).toBe(first);
  page.once("dialog", (d) => d.accept());
  await command("通道注意力", "删除图片");
  await expect(button(page, "打开图片：通道注意力")).toHaveCount(0);
  await expect(page.locator(".file-name")).toHaveText("1 编码器");
  expect((await gallery(page)).activeImageId).toBe(first);
  await button(page, "目录操作：待整理").click();
  const picker = page.waitForEvent("filechooser");
  await page
    .locator(".row-menu")
    .getByRole("button", { name: "添加 SVG" })
    .click();
  await (
    await picker
  ).setFiles({
    name: "ViT.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(svg),
  });
  await expect(page.locator(".file-name")).toHaveText("ViT");
  await expect(page.locator(".path-folder")).toHaveText("待整理");
  await expect(button(page, "打开图片：ViT")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a menu action also picks up concurrent changes to the open image", async ({
  page,
}) => {
  const { first, target } = await seed(page);
  await page.goto("/admin");
  await button(page, "打开目录：注意力").click();
  // Prevent background polling from masking a stale mutation response.
  const snapshot = await gallery(page);
  await page.route("**/api/gallery", (route) =>
    route.fulfill({ json: snapshot }),
  );
  const revision = snapshot.images.find((item) => item.id === first)!.revision;
  const update = await page.request.patch("/api/images/" + first, {
    data: { revision, name: "编码器（已更新）", locked: true },
  });
  expect(update.ok()).toBeTruthy();
  await button(page, "图片操作：CBAM").click();
  await page
    .locator(".row-menu")
    .getByRole("button", { name: "锁定图片" })
    .click();
  await expect(page.locator(".file-name")).toHaveText("编码器（已更新）");
  await expect(button(page, "添加标签")).toBeDisabled();
  const saved = await gallery(page);
  expect(saved.activeImageId).toBe(first);
  expect(saved.images.find((item) => item.id === target)?.locked).toBe(true);
});

test("desktop dividers remember widths and hidden panels preserve code drafts", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/admin");
  const sidebar = page.getByRole("separator", { name: "调整目录宽度" });
  const code = page.getByRole("separator", { name: "调整代码宽度" });
  await expect(sidebar).toHaveAttribute("aria-valuenow", "260");
  const bounds = (await sidebar.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  await page.mouse.move(x, 300);
  await page.mouse.down();
  await page.mouse.move(x + 60, 300, { steps: 4 });
  await page.mouse.up();
  await expect(sidebar).toHaveAttribute("aria-valuenow", "320");
  const previous = Number(await code.getAttribute("aria-valuenow"));
  await code.press("ArrowRight");
  await expect(code).toHaveAttribute("aria-valuenow", String(previous + 16));
  await page.reload();
  await expect(sidebar).toHaveAttribute("aria-valuenow", "320");
  await expect(code).toHaveAttribute("aria-valuenow", String(previous + 16));
  await sidebar.dblclick();
  await expect(sidebar).toHaveAttribute("aria-valuenow", "260");
  await button(page, "隐藏侧边栏").click();
  await button(page, "隐藏代码").click();
  await page.reload();
  await expect(page.locator("#display-svg")).toBeVisible();
  await expect(page.locator(".viewer-tools")).toBeHidden();
  await expect(page.locator(".code-panel")).toBeHidden();
  await button(page, "编辑图片代码").click();
  const draft = page.getByRole("textbox", { name: "代码内容" });
  await draft.fill("    x = self.conv(x)");
  await button(page, "隐藏代码").click();
  await button(page, "展开侧边栏").click();
  await button(page, "显示代码").click();
  await expect(draft).toHaveValue("    x = self.conv(x)");
  await button(page, "取消").click();
  await button(page, "收起缩放工具栏").click();
  await expect(button(page, "放大图片")).toBeHidden();
  await button(page, "下一张").click();
  await expect(page.locator(".file-name")).toHaveText("2 编码器");
  await expect(button(page, "放大图片")).toBeHidden();
  await button(page, "展开缩放工具栏").click();
  await expect(button(page, "放大图片")).toBeVisible();
});

test.describe("compact navigation", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 695 } });
  test("the drawer closes on selection and switching to code keeps the drawing position", async ({
    page,
  }) => {
    await seed(page);
    await page.goto("/admin");
    await expect(page.locator(".viewer-tools")).toBeHidden();
    await button(page, "展开侧边栏").tap();
    await expect(page.getByRole("main")).toHaveCount(0);
    await button(page, "打开图片：2 编码器").tap();
    await expect(page.locator(".file-name")).toHaveText("2 编码器");
    await expect(page.locator(".viewer-tools")).toBeHidden();
    await button(page, "放大图片").tap();
    const viewport = page.locator(".svg-viewport");
    await viewport.evaluate((el) => {
      el.scrollTop = 210;
    });
    const scale = await page.locator(".zoom-label").textContent();
    await button(page, "显示代码").tap();
    await expect(page.locator(".code-panel")).toBeVisible();
    await expect(viewport).toBeHidden();
    await button(page, "查看图片").tap();
    await expect(viewport).toBeVisible();
    await expect(page.locator(".zoom-label")).toHaveText(scale!);
    expect(await viewport.evaluate((el) => el.scrollTop)).toBe(210);
    for (const selector of [
      ".viewer-header",
      ".image-actions",
      ".zoom-controls",
    ]) {
      expect(
        await page
          .locator(selector)
          .evaluate(
            (el) =>
              el.scrollWidth <= el.clientWidth &&
              el.getBoundingClientRect().right <= innerWidth,
          ),
      ).toBe(true);
    }
    await page.setViewportSize({ width: 1024, height: 768 });
    await button(page, "展开侧边栏").tap();
    await expect(page.locator(".drawer-scrim")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".viewer-tools")).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 768 });
    await expect(page.locator(".viewer-tools")).toBeVisible();
    await expect(page.locator(".code-panel")).toBeVisible();
  });
});
