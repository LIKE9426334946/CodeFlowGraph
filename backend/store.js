import { constants, promises as fs } from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const validId = (value) =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const readJSON = async (file) => JSON.parse(await fs.readFile(file, "utf8"));
async function atomicJSON(file, value) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  const handle = await fs.open(temporary, "wx");
  try {
    await handle.writeFile(JSON.stringify(value, null, 2));
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.rename(temporary, file);
}
function validateFile(file) {
  if (
    !file ||
    typeof file.name !== "string" ||
    !file.name.trim() ||
    file.name.length > 150 ||
    /[/\\\x00-\x1f]/.test(file.name) ||
    typeof file.content !== "string"
  )
    throw new HttpError(400, "文件格式无效");
  if (Buffer.byteLength(file.content, "utf8") > 30_000_000)
    throw new HttpError(413, "SVG 不能超过 30 MB");
  if (
    !file.name.toLowerCase().endsWith(".svg") ||
    !/<svg[\s>]/i.test(file.content)
  )
    throw new HttpError(400, "请选择有效的 SVG 文件");
  return { name: file.name, content: file.content };
}

function validateCode(code) {
  if (typeof code !== "string" || code.length > 200_000)
    throw new HttpError(400, "代码需要为文本，且不能超过 200000 个字符");
  // Whitespace is source content: preserve indentation, tabs and blank lines.
  return code;
}

function validateLabels(labels) {
  if (!Array.isArray(labels) || labels.length > 1000)
    throw new HttpError(400, "标签数量不能超过 1000 个");
  const ids = new Set();
  return labels.map((label) => {
    if (
      !label ||
      !validId(label.id) ||
      ids.has(label.id) ||
      typeof label.text !== "string" ||
      !label.text.trim() ||
      label.text.length > 1000 ||
      !Number.isFinite(label.x) ||
      Math.abs(label.x) > 2e8 ||
      !Number.isFinite(label.y) ||
      Math.abs(label.y) > 2e8 ||
      !Number.isFinite(label.fontSize) ||
      label.fontSize < 0.01 ||
      label.fontSize > 100000
    )
      throw new HttpError(400, "标签需要有效的文字、坐标和字号");
    ids.add(label.id);
    return {
      id: label.id,
      text: label.text.trim(),
      x: label.x,
      y: label.y,
      fontSize: label.fontSize,
    };
  });
}

// Import only the previous SVG. Old source files and project folders stay intact.
async function readLegacy(root) {
  let activeId;
  try {
    activeId = (await readJSON(path.join(root, "workspace.json")))
      .activeProjectId;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const directory = path.join(root, "projects");
  let ids;
  try {
    ids = (await fs.readdir(directory, { withFileTypes: true }))
      .filter((e) => e.isDirectory() && validId(e.name))
      .map((e) => e.name);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  if (ids.includes(activeId)) ids = [activeId];
  const candidates = [];
  for (const id of ids) {
    const folder = path.join(directory, id);
    let pointer;
    try {
      pointer = await readJSON(path.join(folder, "current.json"));
    } catch (error) {
      if (error.code === "ENOENT" && id !== activeId) continue;
      throw error;
    }
    if (!validId(pointer.version)) throw new Error("旧版项目版本格式无效");
    const snapshot = path.join(folder, "versions", pointer.version);
    const project = await readJSON(path.join(snapshot, "project.json"));
    candidates.push({ id, snapshot, project });
  }
  const selected =
    candidates.find((p) => p.id === activeId) ||
    candidates.sort((a, b) =>
      String(b.project.updatedAt).localeCompare(String(a.project.updatedAt)),
    )[0];
  if (!selected) return null;
  const { project, snapshot } = selected;
  return {
    svg: project.svg
      ? {
          name: project.svg.name,
          content: await fs.readFile(
            path.join(snapshot, "network.svg"),
            "utf8",
          ),
        }
      : null,
  };
}

function validateName(name, kind = "图片") {
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.trim().length > 150 ||
    /[\x00-\x1f]/.test(name)
  )
    throw new HttpError(400, `${kind}名称需要 1～150 个字符`);
  return name.trim();
}
function validateDescription(value = "") {
  if (typeof value !== "string" || value.length > 200)
    throw new HttpError(400, "目录说明不能超过 200 个字符");
  return value.trim();
}
const newFolder = (name, description = "", parentId = null) => {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    parentId,
    name: validateName(name, "目录"),
    description: validateDescription(description),
    revision: 1,
    createdAt: now,
    updatedAt: now,
  };
};
// A confirmation to delete a branch is stale if its membership changes at
// any depth. A move within one branch must only increment each ancestor once.
function touchFolders(folders, ids) {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const changed = new Set();
  for (const id of ids) {
    let folder = byId.get(id);
    while (folder && !changed.has(folder.id)) {
      changed.add(folder.id);
      folder = byId.get(folder.parentId);
    }
  }
  return folders.map((folder) =>
    changed.has(folder.id)
      ? {
          ...folder,
          revision: folder.revision + 1,
          updatedAt: new Date().toISOString(),
        }
      : folder,
  );
}
function branchIds(folders, rootId) {
  const children = new Map();
  for (const { id, parentId } of folders) {
    if (parentId === null) continue;
    if (!children.has(parentId)) children.set(parentId, []);
    children.get(parentId).push(id);
  }
  const ids = new Set([rootId]);
  for (const id of ids) {
    for (const child of children.get(id) ?? []) ids.add(child);
  }
  return ids;
}
function checkFolderName(folders, parentId, name, exceptId) {
  if (
    folders.some(
      (item) =>
        item.id !== exceptId &&
        item.parentId === parentId &&
        item.name === name,
    )
  )
    throw new HttpError(409, "同一层级下已存在同名目录");
}
const imageSummary = ({
  id,
  folderId,
  name,
  locked,
  reviewed,
  revision,
  createdAt,
  updatedAt,
  labels,
}) => ({
  id,
  folderId,
  name,
  locked,
  reviewed,
  revision,
  createdAt,
  updatedAt,
  labelCount: labels.length,
});
const gallerySummary = (gallery) => ({
  schemaVersion: 5,
  revision: gallery.revision,
  activeFolderId: gallery.activeFolderId,
  activeImageId: gallery.activeImageId,
  folders: gallery.folders,
  images: gallery.images.map(imageSummary),
  updatedAt: gallery.updatedAt,
});

export function createStore(dataDir) {
  const root = path.resolve(dataDir),
    metadataPath = path.join(root, "gallery.json");
  const svgDir = path.join(root, "gallery-svg");
  let loaded,
    queue = Promise.resolve();
  async function saveSvg(svg) {
    const hash = createHash("sha256").update(svg.content).digest("hex");
    const file = path.join(svgDir, `${hash}.svg`);
    await fs.mkdir(svgDir, { recursive: true });
    try {
      await fs.access(file);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      const temporary = `${file}.${randomUUID()}.tmp`;
      const handle = await fs.open(temporary, "wx");
      try {
        await handle.writeFile(svg.content);
        await handle.sync();
      } finally {
        await handle.close();
      }
      await fs.rename(temporary, file);
    }
    return { name: svg.name, hash };
  }
  async function initialize() {
    await fs.mkdir(root, { recursive: true });
    try {
      const gallery = await readJSON(metadataPath);
      if (![4, 5].includes(gallery.schemaVersion))
        throw new Error("不支持的图片库版本");
      // Older galleries have no lock/review fields; preserve their defaults.
      gallery.images = gallery.images.map((image) => ({
        ...image,
        locked: image.locked === true,
        reviewed: image.reviewed === true,
        code: typeof image.code === "string" ? image.code : "",
      }));
      if (gallery.schemaVersion === 4) {
        // Keep the pre-folder metadata before atomically migrating it.
        try {
          await fs.copyFile(
            metadataPath,
            path.join(root, "gallery.v4.backup.json"),
            constants.COPYFILE_EXCL,
          );
        } catch (error) {
          if (error.code !== "EEXIST") throw error;
        }
        const folder = gallery.images.length ? newFolder("默认目录") : null;
        const migrated = {
          ...gallery,
          schemaVersion: 5,
          revision: gallery.revision + 1,
          activeFolderId: folder?.id || null,
          folders: folder ? [folder] : [],
          images: gallery.images.map((image) => ({
            ...image,
            folderId: folder.id,
          })),
          updatedAt: new Date().toISOString(),
        };
        await atomicJSON(metadataPath, migrated);
        return migrated;
      }
      // Flat v5 galleries predate parentId. Existing folders remain roots.
      gallery.folders = gallery.folders.map((folder) => ({
        ...folder,
        parentId: folder.parentId ?? null,
      }));
      return gallery;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    // Read the previous document once. Keep all legacy files untouched as a backup.
    let old;
    try {
      old = await readJSON(path.join(root, "content.json"));
      if (![2, 3].includes(old.schemaVersion))
        throw new Error("不支持的旧版内容版本");
      if (old.svg)
        old = {
          ...old,
          svg: {
            name: old.svg.name,
            content: await fs.readFile(
              path.join(root, "svg", `${old.svg.hash}.svg`),
              "utf8",
            ),
          },
        };
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      // A missing referenced SVG is an error; it must not silently create an empty gallery.
      if (old) throw error;
      old = await readLegacy(root);
    }
    const now = new Date().toISOString();
    const folder = old?.svg ? newFolder("默认目录") : null;
    const image = old?.svg
      ? {
          id: randomUUID(),
          folderId: folder.id,
          name: validateName(
            old.svg.name.replace(/\.svg$/i, "") || old.svg.name,
          ),
          revision: 1,
          locked: false,
          reviewed: false,
          svg: await saveSvg(validateFile(old.svg)),
          labels: validateLabels(old.labels || []),
          code: "",
          createdAt: old.updatedAt || now,
          updatedAt: now,
        }
      : null;
    const gallery = {
      schemaVersion: 5,
      revision: 1,
      activeFolderId: folder?.id || null,
      folders: folder ? [folder] : [],
      activeImageId: image?.id || null,
      images: image ? [image] : [],
      updatedAt: now,
    };
    await atomicJSON(metadataPath, gallery);
    return gallery;
  }
  const metadata = () =>
    (loaded ||= initialize().catch((error) => {
      loaded = null;
      throw error;
    }));
  const exclusive = (work) => {
    const operation = queue.catch(() => {}).then(work);
    queue = operation;
    return operation;
  };
  const find = (gallery, id) => {
    const image = validId(id) && gallery.images.find((item) => item.id === id);
    if (!image)
      throw new HttpError(404, "这张图片已被删除或不存在，请刷新图片列表");
    return image;
  };
  const findFolder = (gallery, id) => {
    const folder =
      validId(id) && gallery.folders.find((item) => item.id === id);
    if (!folder)
      throw new HttpError(404, "目录不存在或已被删除，请重新选择目录");
    return folder;
  };
  const checkFolderRevision = (folder, input) => {
    if (input?.revision !== folder.revision)
      throw new HttpError(409, "目录或其中的图片已更新，请刷新目录后重试");
  };
  const expand = async (image) => ({
    ...image,
    svg: {
      name: image.svg.name,
      content: await fs.readFile(
        path.join(svgDir, `${image.svg.hash}.svg`),
        "utf8",
      ),
    },
  });
  const checkRevision = (image, input) => {
    if (input?.revision !== image.revision)
      throw new HttpError(
        409,
        "这张图片已在其他页面更新，本页修改暂未保存。请保留标签文字和代码后刷新，再继续编辑。",
      );
  };
  async function commit(old, patch) {
    const next = {
      ...old,
      ...patch,
      revision: old.revision + 1,
      updatedAt: new Date().toISOString(),
    };
    await atomicJSON(metadataPath, next);
    loaded = Promise.resolve(next);
    return next;
  }
  async function cleanSvg(removed, remaining) {
    const retained = new Set(remaining.map((image) => image.svg.hash));
    for (const hash of new Set(removed.map((image) => image.svg.hash))) {
      if (retained.has(hash)) continue;
      try {
        await fs.unlink(path.join(svgDir, `${hash}.svg`));
      } catch (error) {
        if (error.code !== "ENOENT")
          console.error("无法清理已删除的 SVG 文件", error);
      }
    }
  }
  return {
    async list() {
      return gallerySummary(await metadata());
    },
    async read(id) {
      return expand(find(await metadata(), id));
    },
    createFolder(input) {
      return exclusive(async () => {
        const old = await metadata();
        const parentId = input?.parentId ?? null;
        if (parentId !== null) findFolder(old, parentId);
        const folder = newFolder(input?.name, input?.description, parentId);
        checkFolderName(old.folders, parentId, folder.name);
        const next = await commit(old, {
          folders: [...touchFolders(old.folders, [parentId]), folder],
          activeFolderId: folder.id,
          activeImageId: null,
        });
        return { gallery: gallerySummary(next), image: null };
      });
    },
    saveFolder(id, input) {
      return exclusive(async () => {
        const old = await metadata(),
          folder = findFolder(old, id);
        checkFolderRevision(folder, input);
        if (
          Object.hasOwn(input, "parentId") &&
          input.parentId !== folder.parentId
        )
          throw new HttpError(400, "编辑目录时不能更改上级目录");
        const name = validateName(input.name, "目录"),
          description = validateDescription(input.description);
        checkFolderName(old.folders, folder.parentId, name, id);
        const next = await commit(old, {
          folders: touchFolders(old.folders, [id]).map((item) =>
            item.id === id ? { ...item, name, description } : item,
          ),
        });
        return { gallery: gallerySummary(next) };
      });
    },
    openFolder(id) {
      return exclusive(async () => {
        const old = await metadata();
        findFolder(old, id);
        const selected =
          old.images.find(
            (image) => image.id === old.activeImageId && image.folderId === id,
          ) || old.images.find((image) => image.folderId === id);
        const image = selected ? await expand(selected) : null;
        const next =
          old.activeFolderId === id && old.activeImageId === (image?.id || null)
            ? old
            : await commit(old, {
                activeFolderId: id,
                activeImageId: image?.id || null,
              });
        return { gallery: gallerySummary(next), image };
      });
    },
    removeFolder(id, input) {
      return exclusive(async () => {
        const old = await metadata(),
          folder = findFolder(old, id);
        // Membership changes invalidate the confirmation, including a new upload.
        checkFolderRevision(folder, input);
        const branch = branchIds(old.folders, id);
        // Old clients only confirm the direct images, never a whole tree.
        if (branch.size > 1 && input.recursive !== true)
          throw new HttpError(
            409,
            "此目录包含子目录，请确认删除整个目录及其内容",
          );
        const folders = touchFolders(
          old.folders.filter((item) => !branch.has(item.id)),
          [folder.parentId],
        );
        const removed = old.images.filter((image) =>
          branch.has(image.folderId),
        );
        const images = old.images.filter(
          (image) => !branch.has(image.folderId),
        );
        const activeFolderId = branch.has(old.activeFolderId)
          ? (folder.parentId ?? folders[0]?.id ?? null)
          : old.activeFolderId;
        const activeImageId =
          images.find(
            (image) =>
              image.id === old.activeImageId &&
              image.folderId === activeFolderId,
          )?.id ||
          images.find((image) => image.folderId === activeFolderId)?.id ||
          null;
        const next = await commit(old, {
          folders,
          images,
          activeFolderId,
          activeImageId,
        });
        await cleanSvg(removed, images);
        return { gallery: gallerySummary(next) };
      });
    },
    create(input) {
      return exclusive(async () => {
        const old = await metadata(),
          svg = validateFile(input?.svg);
        if (!input?.folderId)
          throw new HttpError(400, "请先选择目录，再添加 SVG 图片");
        const folder = findFolder(old, input.folderId);
        const name = validateName(
          input?.name ??
            (svg.name.replace(/\.svg$/i, "").trim() || "未命名图片"),
        );
        const labels = validateLabels(input?.labels ?? []),
          code = validateCode(input?.code === undefined ? "" : input.code),
          now = new Date().toISOString();
        const image = {
          id: randomUUID(),
          folderId: folder.id,
          name,
          revision: 1,
          locked: false,
          reviewed: false,
          svg: await saveSvg(svg),
          labels,
          code,
          createdAt: now,
          updatedAt: now,
        };
        const next = await commit(old, {
          images: [image, ...old.images],
          folders: touchFolders(old.folders, [folder.id]),
          activeFolderId: folder.id,
          activeImageId: image.id,
        });
        return { gallery: gallerySummary(next), image: { ...image, svg } };
      });
    },
    open(id) {
      return exclusive(async () => {
        const old = await metadata(),
          image = await expand(find(old, id));
        const next =
          old.activeImageId === id
            ? old
            : await commit(old, {
                activeImageId: id,
                activeFolderId: image.folderId,
              });
        return { gallery: gallerySummary(next), image };
      });
    },
    save(id, input) {
      return exclusive(async () => {
        const old = await metadata(),
          image = find(old, id);
        checkRevision(image, input);
        if (
          Object.keys(input).some(
            (key) =>
              ![
                "revision",
                "name",
                "labels",
                "code",
                "locked",
                "reviewed",
                "folderId",
              ].includes(key),
          )
        )
          throw new HttpError(
            400,
            "仅支持修改图片名称、标签、代码、锁定状态、复习状态和所属目录",
          );
        const folderId = Object.hasOwn(input, "folderId")
          ? findFolder(old, input.folderId).id
          : image.folderId;
        if (Object.hasOwn(input, "locked") && typeof input.locked !== "boolean")
          throw new HttpError(400, "图片锁定状态需要为布尔值");
        if (
          Object.hasOwn(input, "reviewed") &&
          typeof input.reviewed !== "boolean"
        )
          throw new HttpError(400, "图片复习状态需要为布尔值");
        // Unlock separately before changing annotations, including from stale pages.
        if (
          image.locked &&
          (Object.hasOwn(input, "labels") || Object.hasOwn(input, "code"))
        )
          throw new HttpError(409, "图片已锁定，请先解锁图片再修改标签或代码");
        const updated = {
          ...image,
          folderId,
          locked: input.locked ?? image.locked,
          reviewed: input.reviewed ?? image.reviewed,
          name: Object.hasOwn(input, "name")
            ? validateName(input.name)
            : image.name,
          labels: Object.hasOwn(input, "labels")
            ? validateLabels(input.labels)
            : image.labels,
          code: Object.hasOwn(input, "code")
            ? validateCode(input.code)
            : image.code,
          revision: image.revision + 1,
          updatedAt: new Date().toISOString(),
        };
        const next = await commit(old, {
          images: old.images.map((item) => (item.id === id ? updated : item)),
          folders:
            folderId !== image.folderId
              ? touchFolders(old.folders, [image.folderId, folderId])
              : old.folders,
          activeFolderId:
            old.activeImageId === id ? folderId : old.activeFolderId,
        });
        return { image: imageSummary(updated), gallery: gallerySummary(next) };
      });
    },
    remove(id, input) {
      return exclusive(async () => {
        const old = await metadata(),
          image = find(old, id);
        checkRevision(image, input);
        const images = old.images.filter((item) => item.id !== id);
        const next = await commit(old, {
          images,
          folders: touchFolders(old.folders, [image.folderId]),
          activeImageId:
            old.activeImageId === id
              ? images.find((item) => item.folderId === old.activeFolderId)
                  ?.id || null
              : old.activeImageId,
        });
        await cleanSvg([image], images);
        return { gallery: gallerySummary(next) };
      });
    },
  };
}
