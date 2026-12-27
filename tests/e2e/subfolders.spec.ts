import { test, expect, type Page } from "@playwright/test";
import type { Gallery } from "../../src/types";

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 960"><text x="50" y="75">U-Net</text></svg>';
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const folder = (page: Page, name: string) => button(page, "打开目录：" + name);
const image = (page: Page, name: string) => button(page, "打开图片：" + name);
const gallery = async (page: Page): Promise<Gallery> =>
  (await page.request.get("/api/gallery")).json();
const command = (page: Page, name: string) =>
  page.locator(".row-menu").getByRole("button", { name, exact: true }).click();

async function addChild(page: Page, parent: string, name: string) {
  await button(page, "目录操作：" + parent).click();
  await command(page, "新增子目录");
  const dialog = page.getByRole("dialog", { name: "新增子目录" });
  await expect(dialog).toContainText(parent);
  await dialog.getByRole("textbox", { name: "目录名称" }).fill(name);
  await button(page, "保存目录").click();
  await expect(dialog).toHaveCount(0);
  await expect(folder(page, name)).toHaveAttribute("aria-expanded", "true");
}

async function upload(page: Page, target: string, name: string) {
  await button(page, "目录操作：" + target).click();
  const pick = page.waitForEvent("filechooser");
  await command(page, "添加 SVG");
  await (
    await pick
  ).setFiles({
    name: name + ".svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(svg),
  });
  await expect(page.locator(".file-name")).toHaveText(name);
  await expect(page.locator(".image-item.selected")).toHaveText(name);
}

let rootId: string | undefined;
test.beforeEach(async ({ page }) => {
  rootId = undefined;
  const root = await page.request.post("/api/folders", {
    data: { name: "网络结构" },
  });
  expect(root.ok()).toBeTruthy();
  rootId = (await root.json()).gallery.activeFolderId;
});

test.afterEach(async ({ page }) => {
  const root = (await gallery(page)).folders.find((f) => f.id === rootId);
  if (root) {
    const response = await page.request.delete("/api/folders/" + root.id, {
      data: { revision: root.revision, recursive: true },
    });
    expect(response.ok()).toBeTruthy();
  }
});

test("parents and subfolders both accept uploads and keep separate navigation and progress", async ({
  page,
}) => {
  await page.goto("/admin");
  await upload(page, "网络结构", "01 总览");
  await folder(page, "网络结构").click();
  await addChild(page, "网络结构", "U-Net");
  await upload(page, "U-Net", "模块");
  await addChild(page, "U-Net", "编码器");
  await upload(page, "编码器", "卷积");
  await upload(page, "网络结构", "02 对比");
  const saved = await gallery(page);
  const id = (name: string) => saved.folders.find((f) => f.name === name)!.id;
  for (const [name, target] of [
    ["01 总览", "网络结构"],
    ["02 对比", "网络结构"],
    ["模块", "U-Net"],
    ["卷积", "编码器"],
  ]) {
    expect(saved.images.find((i) => i.name === name)?.folderId).toBe(
      id(target),
    );
  }
  await button(page, "上一张").click();
  await expect(page.locator(".file-name")).toHaveText("01 总览");
  await expect(button(page, "上一张")).toBeDisabled();
  await image(page, "卷积").click();
  await expect(page.locator(".path-folder")).toHaveText(
    "网络结构 / U-Net / 编码器",
  );
  await expect(button(page, "下一张")).toBeDisabled();
  await expect(button(page, "上一张")).toBeDisabled();
  await page.reload();
  await expect(image(page, "卷积")).toHaveAttribute("aria-pressed", "true");
  await page.goto("/");
  await expect(image(page, "卷积")).toBeVisible();
  await page.getByRole("checkbox", { name: "已复习" }).click();
  for (const [name, total] of [
    ["网络结构", 4],
    ["U-Net", 2],
    ["编码器", 1],
  ] as const) {
    await expect(folder(page, name).locator("small")).toHaveText(
      "1 / " + total,
    );
  }
  await folder(page, "U-Net").click();
  await expect(image(page, "卷积")).toHaveCount(0);
  await expect(image(page, "01 总览")).toBeVisible();
  await expect(page.locator(".file-name")).toHaveText("卷积");
  await expect(
    page.getByRole("button", { name: /目录操作|新增子目录/ }),
  ).toHaveCount(0);
  await button(page, "全部折叠").click();
  await button(page, "定位当前图片").click();
  await expect(image(page, "卷积")).toBeInViewport();
  const search = page.getByRole("textbox", { name: "搜索目录或图片" });
  await search.fill("u-net");
  await expect(image(page, "卷积")).toBeVisible();
  await expect(image(page, "模块")).toBeVisible();
  await expect(image(page, "01 总览")).toHaveCount(0);
  await search.fill("卷积");
  await expect(folder(page, "网络结构")).toBeVisible();
  await expect(folder(page, "U-Net")).toBeVisible();
  await expect(folder(page, "编码器")).toBeVisible();
  await expect(image(page, "模块")).toHaveCount(0);
});

test("move targets use full paths, and deleting a branch requires confirmation with all nested counts", async ({
  page,
}) => {
  const root = (await gallery(page)).activeFolderId;
  const add = async (name: string, parentId: string | null) => {
    const r = await page.request.post("/api/folders", {
      data: { name, parentId },
    });
    expect(r.ok()).toBeTruthy();
    return (await r.json()).gallery.activeFolderId;
  };
  const a = await add("U-Net", root);
  const b = await add("FCN", root);
  await add("编码器", a);
  const dest = await add("编码器", b);
  await page.goto("/admin");
  await upload(page, "网络结构", "总览");
  await upload(page, "网络结构", "特征提取");
  await button(page, "全部折叠").click();
  await folder(page, "网络结构").click();
  await button(page, "图片操作：特征提取").click();
  await command(page, "移动图片");
  const target = page.getByRole("combobox", { name: "目标目录" });
  await expect(
    target.getByRole("option", { name: "网络结构 / U-Net / 编码器" }),
  ).toHaveCount(1);
  const path = "网络结构 / FCN / 编码器";
  await target.selectOption({ label: path });
  await button(page, "确认移动").click();
  await expect(page.locator(".path-folder")).toHaveText(path);
  await expect(image(page, "特征提取")).toHaveAttribute("aria-pressed", "true");
  expect(
    (await gallery(page)).images.find((i) => i.name === "特征提取")!.folderId,
  ).toBe(dest);
  for (const confirm of [false, true]) {
    const message = page.waitForEvent("dialog").then(async (dialog) => {
      const result = dialog.message();
      if (confirm) await dialog.accept();
      else await dialog.dismiss();
      return result;
    });
    await button(page, "目录操作：FCN").click();
    await command(page, "删除目录");
    expect(await message).toContain("1 个子目录、1 张图片");
    if (!confirm) await expect(image(page, "特征提取")).toBeVisible();
  }
  await expect(folder(page, "FCN")).toHaveCount(0);
  await expect(folder(page, "U-Net")).toBeVisible();
  await expect(image(page, "总览")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#display-svg")).toBeVisible();
});

test.describe("touch drawer", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });
  test("nested results reopen their ancestors after closing search", async ({
    page,
  }) => {
    await page.goto("/admin");
    await button(page, "展开侧边栏").tap();
    await addChild(page, "网络结构", "编码器");
    await upload(page, "编码器", "特征图");
    await expect(page.locator(".viewer-tools")).toBeHidden();
    await button(page, "展开侧边栏").tap();
    await upload(page, "网络结构", "网络图");
    await expect(page.locator(".viewer-tools")).toBeHidden();
    await page.goto("/");
    await button(page, "展开侧边栏").tap();
    await button(page, "全部折叠").tap();
    await page.getByRole("textbox", { name: "搜索目录或图片" }).fill("特征图");
    await image(page, "特征图").tap();
    await expect(page.locator(".viewer-tools")).toBeHidden();
    await expect(page.locator(".path-folder")).toHaveText("网络结构 / 编码器");
    await button(page, "展开侧边栏").tap();
    await button(page, "清空搜索").tap();
    await expect(image(page, "特征图")).toBeInViewport();
    await expect(image(page, "网络图")).toBeInViewport();
    const list = page.locator(".folder-list");
    expect(await list.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
  });
});
