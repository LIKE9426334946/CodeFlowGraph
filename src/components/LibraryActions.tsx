import { useLayoutEffect, useRef, useState } from "react";
import {
  FolderInput,
  FolderPlus,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import type { Folder, ImageSummary } from "../types";
import type { Group } from "../lib/workspace";
import type { useContent } from "../lib/useContent";

export type LibraryActions = Pick<
  ReturnType<typeof useContent>,
  "createFolder" | "editFolder" | "deleteFolder" | "patchImage" | "remove"
> & {
  chooseFile: (id: string) => void;
};
export type Edit =
  | { kind: "folder"; folder?: Folder; parentId?: string }
  | { kind: "move" | "rename"; image: ImageSummary };
type Target = { group: Group; image?: ImageSummary };
export type Menu = Target & { anchor: HTMLButtonElement };

export function MoreButton({
  group,
  image,
  showMenu,
  open,
}: Target & {
  showMenu: (menu: Menu | null) => void;
  open: boolean;
}) {
  const label = image
    ? "图片操作：" + image.name
    : "目录操作：" + group.folder.name;
  return (
    <button
      type="button"
      className="more-button icon-button"
      title={label}
      aria-label={label}
      aria-expanded={open}
      onClick={(e) =>
        showMenu(open ? null : { group, image, anchor: e.currentTarget })
      }
    >
      <MoreHorizontal size={17} />
    </button>
  );
}

export function RowMenu({
  menu,
  actions,
  edit,
  close,
  allowMove,
}: {
  menu: Menu;
  actions: LibraryActions;
  edit: (e: Edit) => void;
  close: () => void;
  allowMove: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { anchor, group, image } = menu;
  const { folder, descendants, path, total } = group;
  useLayoutEffect(() => {
    const el = ref.current!;
    const rect = anchor.getBoundingClientRect();
    const height = el.offsetHeight;
    el.style.left =
      Math.max(
        8,
        Math.min(
          window.innerWidth - el.offsetWidth - 8,
          rect.right - el.offsetWidth,
        ),
      ) + "px";
    el.style.top =
      Math.max(
        8,
        rect.bottom + height + 12 <= window.innerHeight
          ? rect.bottom + 4
          : rect.top - height - 4,
      ) + "px";
    el.querySelector("button")?.focus({ preventScroll: true });
    const dismiss = (event: Event) => {
      if (
        !el.contains(event.target as Node) &&
        !anchor.contains(event.target as Node)
      )
        close();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      window.removeEventListener("resize", close);
    };
  }, [anchor, close]);
  return (
    <div
      className="row-menu"
      ref={ref}
      role="group"
      aria-label={image?.name ?? folder.name}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
          anchor.focus({ preventScroll: true });
        }
      }}
      onClick={() => {
        close();
        anchor.focus({ preventScroll: true });
      }}
    >
      {image ? (
        <>
          <button onClick={() => edit({ kind: "rename", image })}>
            <Pencil />
            重命名图片
          </button>
          {allowMove && (
            <button onClick={() => edit({ kind: "move", image })}>
              <FolderInput />
              移动图片
            </button>
          )}
          <button
            onClick={() =>
              void actions
                .patchImage(image, { locked: !image.locked })
                .catch(() => {})
            }
          >
            {image.locked ? <Unlock /> : <Lock />}
            {image.locked ? "解锁图片" : "锁定图片"}
          </button>
          <button
            className="danger"
            onClick={() => {
              if (
                window.confirm(
                  `确定删除「${image.name}」及其全部标签和代码吗？此操作无法撤销。`,
                )
              )
                void actions.remove(image).catch(() => {});
            }}
          >
            <Trash2 />
            删除图片
          </button>
        </>
      ) : (
        <>
          <button onClick={() => actions.chooseFile(folder.id)}>
            <Plus />
            添加 SVG
          </button>
          <button onClick={() => edit({ kind: "folder", parentId: folder.id })}>
            <FolderPlus />
            新增子目录
          </button>
          <button onClick={() => edit({ kind: "folder", folder })}>
            <Pencil />
            编辑目录
          </button>
          <button
            className="danger"
            onClick={() => {
              const message =
                descendants || total
                  ? `确定删除目录「${path}」及其中的 ${descendants ? descendants + " 个子目录、" : ""}${total} 张图片、全部标签和代码吗？此操作无法撤销。`
                  : `确定删除空目录「${path}」吗？`;
              if (window.confirm(message))
                void actions
                  .deleteFolder(folder.id, folder.revision, descendants > 0)
                  .catch(() => {});
            }}
          >
            <Trash2 />
            删除目录
          </button>
        </>
      )}
    </div>
  );
}

export function LibraryDialog({
  edit,
  actions,
  groups,
  close,
}: {
  edit: Edit;
  actions: LibraryActions;
  groups: Group[];
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const folder = edit.kind === "folder" ? edit.folder : undefined;
  const parentId =
    edit.kind === "folder" ? (edit.parentId ?? folder?.parentId) : undefined;
  const parent = parentId && groups.find((g) => g.folder.id === parentId);
  const [name, setName] = useState(
    edit.kind === "folder" ? (folder?.name ?? "") : edit.image.name,
  );
  const [description, setDescription] = useState(folder?.description ?? "");
  const choices =
    edit.kind === "move"
      ? groups.filter((g) => g.folder.id !== edit.image.folderId)
      : [];
  const [destination, setDestination] = useState(choices[0]?.folder.id ?? "");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const title =
    edit.kind === "folder"
      ? folder
        ? "编辑目录"
        : parentId
          ? "新增子目录"
          : "新增目录"
      : edit.kind === "move"
        ? "移动图片"
        : "重命名图片";
  const save = async () => {
    setPending(true);
    try {
      if (edit.kind === "folder") {
        const data = { name: name.trim(), description: description.trim() };
        if (folder) await actions.editFolder(folder.id, folder.revision, data);
        else await actions.createFolder({ ...data, parentId: edit.parentId });
      } else if (edit.kind === "move") {
        await actions.patchImage(edit.image, { folderId: destination });
      } else {
        await actions.patchImage(edit.image, { name: name.trim() });
      }
      close();
    } catch (e) {
      setError((e as Error).message);
      setPending(false);
    }
  };
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector<HTMLElement>("input, select")?.focus();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="library-dialog"
      ref={dialog}
      aria-label={title}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!pending) void save();
        }}
      >
        <div className="editor-heading">
          {title}
          <button
            className="icon-button"
            type="button"
            disabled={pending}
            aria-label="关闭"
            onClick={close}
          >
            <X size={17} />
          </button>
        </div>
        {edit.kind === "move" ? (
          <>
            <strong>{edit.image.name}</strong>
            <label>
              目标目录
              <select
                title={choices.find((g) => g.folder.id === destination)?.path}
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
              >
                {choices.map(({ folder: f, path }) => (
                  <option key={f.id} value={f.id}>
                    {path}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <>
            {parent && (
              <div className="folder-parent">上级目录　{parent.path}</div>
            )}
            <label>
              {edit.kind === "folder" ? "目录名称" : "图片名称"}
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={150}
                required
              />
            </label>
            {edit.kind === "folder" && (
              <label>
                简短说明（选填）
                <textarea
                  rows={3}
                  maxLength={200}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
            )}
          </>
        )}
        {error && (
          <div role="alert" className="danger">
            {error}
          </div>
        )}
        <div className="dialog-actions">
          <button
            type="button"
            className="button"
            disabled={pending}
            onClick={close}
          >
            取消
          </button>
          <button
            type="submit"
            className="button primary"
            disabled={
              pending ||
              (edit.kind === "move"
                ? !choices.some((g) => g.folder.id === destination)
                : !name.trim())
            }
          >
            {edit.kind === "move"
              ? "确认移动"
              : edit.kind === "folder"
                ? "保存目录"
                : "保存名称"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
