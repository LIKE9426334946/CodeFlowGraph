import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Folder,
  FolderOpen,
  FolderPlus,
  FileImage,
  Lock,
  Search,
  X,
  LocateFixed,
  Plus,
} from "lucide-react";
import type { ImageSummary } from "../types";
import {
  filterGroups,
  readPreference,
  writePreference,
  type Group,
  type WorkspaceLayout,
} from "../lib/workspace";
import { PaneDivider } from "./PaneDivider";
import {
  MoreButton,
  RowMenu,
  LibraryDialog,
  type LibraryActions,
  type Edit,
  type Menu,
} from "./LibraryActions";

type Props = {
  groups: Group[];
  folderId: string | null;
  current?: ImageSummary;
  onOpen: (id: string) => Promise<void>;
  actions?: LibraryActions;
  layout: WorkspaceLayout;
};

function toggle(ids: Set<string>, id: string) {
  const next = new Set(ids);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function ImageLibrary({
  groups,
  folderId,
  current,
  onOpen,
  actions,
  layout,
}: Props) {
  const { compact, sidebarOpen, nav, closeDrawer } = layout;
  const key = actions ? "admin.tree" : "display.tree";
  const list = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const dismiss = useCallback(() => setMenu(null), []);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [query, setQuery] = useState("");
  const filter = query.trim().toLocaleLowerCase();
  const [foldedMatches, setFoldedMatches] = useState(new Set<string>());
  const trail = groups.find((g) => g.folder.id === folderId)?.trail ?? [];
  const [changedFolder] = useState(() => {
    const saved = readPreference(key + ".active");
    return saved !== folderId && (saved !== null || trail.length > 1);
  });
  const [expanded, setExpanded] = useState(() => {
    const saved = readPreference(key);
    const valid = new Set(groups.map((g) => g.folder.id));
    if (
      Array.isArray(saved) &&
      (saved.length === 0 || saved.some((id) => valid.has(id)))
    )
      return new Set<string>([
        ...saved.filter((id) => valid.has(id)),
        ...(changedFolder ? trail : []),
      ]);
    return new Set(trail);
  });
  const [initialTop] = useState(() => readPreference(key + ".scroll"));
  const scrollTop = useRef(typeof initialTop === "number" ? initialTop : 0);
  const selection = current?.id ?? folderId;
  const previous = useRef({ selection, folderId });
  const lastFilter = useRef("");
  const selectedInSearch = useRef(false);
  const wasOpen = useRef(false);
  const reveal = useRef(initialTop === null || changedFolder);
  const visible = useMemo(() => filterGroups(groups, filter), [groups, filter]);

  function expandPath() {
    setExpanded((prev) => new Set([...prev, ...trail]));
  }
  function search(value: string) {
    if (!value.trim() && selectedInSearch.current) {
      selectedInSearch.current = false;
      reveal.current = true;
    }
    setQuery(value);
    setFoldedMatches(new Set());
  }
  function expandAll(open: boolean) {
    const ids = new Set(visible.keys());
    if (filter) setFoldedMatches(open ? new Set() : ids);
    else setExpanded(open ? ids : new Set());
  }
  function locate() {
    search("");
    expandPath();
    reveal.current = true;
  }
  useLayoutEffect(() => {
    writePreference(key, [...expanded]);
  }, [key, expanded]);
  useLayoutEffect(() => {
    writePreference(key + ".active", folderId);
  }, [key, folderId]);
  // The list never remounts on image changes. Only scroll when the new
  // selection is offscreen (e.g. next/previous, upload, or move).
  useLayoutEffect(() => {
    if (
      previous.current.selection !== selection ||
      previous.current.folderId !== folderId
    ) {
      previous.current = { selection, folderId };
      reveal.current = true;
      if (folderId) {
        if (filter) {
          selectedInSearch.current = true;
          const items = visible.get(folderId);
          if (
            !items ||
            (current && !items.some((i) => i.id === current.id)) ||
            trail.some((id) => foldedMatches.has(id))
          ) {
            locate();
            return;
          }
        }
        if (trail.some((id) => !expanded.has(id))) {
          expandPath();
          return;
        }
      }
    }
    const el = list.current;
    const opened = !wasOpen.current && sidebarOpen;
    wasOpen.current = sidebarOpen;
    if (!el || !sidebarOpen) return;
    if (opened && compact) closeButton.current?.focus({ preventScroll: true });
    if (filter !== lastFilter.current || opened) {
      el.scrollTop = filter ? 0 : scrollTop.current;
      lastFilter.current = filter;
    }
    if (reveal.current) {
      reveal.current = false;
      const row = el.querySelector<HTMLElement>(
        current ? ".image-item.selected" : ".folder-item.selected",
      );
      row?.scrollIntoView({ block: "nearest" });
    }
  });
  useLayoutEffect(() => {
    if (!sidebarOpen) dismiss();
  }, [sidebarOpen, dismiss]);

  function renderGroup(group: Group): ReactNode {
    const { folder, total, reviewed } = group;
    const items = visible.get(folder.id);
    if (!items) return null;
    const open = filter
      ? !foldedMatches.has(folder.id)
      : expanded.has(folder.id);
    const active = folder.id === folderId;
    const menuOpen = menu?.group.folder.id === folder.id && !menu.image;
    return (
      <div className="folder-group" key={folder.id}>
        <div className={`tree-row folder-row ${active ? "active" : ""}`}>
          <button
            className={`folder-item ${active ? "selected" : ""}`}
            aria-label={`打开目录：${folder.name}`}
            aria-expanded={open}
            aria-describedby={"progress-" + folder.id}
            title={group.path}
            onClick={() =>
              filter
                ? setFoldedMatches(toggle(foldedMatches, folder.id))
                : setExpanded(toggle(expanded, folder.id))
            }
          >
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            {open ? <FolderOpen size={16} /> : <Folder size={16} />}
            <span>{folder.name}</span>
            <small
              id={"progress-" + folder.id}
              title={`已复习 ${reviewed} 张，共 ${total} 张${group.children.length ? "（含子目录）" : ""}`}
            >
              {reviewed} / {total}
            </small>
          </button>
          {actions && (
            <MoreButton group={group} showMenu={setMenu} open={menuOpen} />
          )}
        </div>
        {open && (
          <div className="folder-content">
            {folder.description && (
              <p className="folder-description" title={folder.description}>
                {folder.description}
              </p>
            )}
            {group.children.map(renderGroup)}
            <ImageRows
              group={group}
              items={items}
              currentId={active ? current?.id : undefined}
              menuId={menu?.group === group ? menu.image?.id : undefined}
              onMenu={actions ? setMenu : undefined}
              onOpen={onOpen}
            />
            {!group.children.length &&
              !total &&
              (actions ? (
                <button
                  className="empty-upload"
                  onClick={() => actions.chooseFile(folder.id)}
                >
                  <Plus size={15} />
                  添加 SVG
                </button>
              ) : (
                <p className="library-empty">此目录暂无图片</p>
              ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      {compact && sidebarOpen && (
        <div className="drawer-scrim" onClick={closeDrawer} />
      )}
      <aside
        className="viewer-tools"
        id="viewer-sidebar"
        aria-label="图片目录"
        hidden={!sidebarOpen}
        style={{ width: compact ? undefined : nav.width }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            if (query) search("");
            else if (compact) closeDrawer();
          }
        }}
      >
        <div className="brand">
          <img alt="" src="/favicon.svg" width="24" height="24" />
          <strong>CodeFlowGraph</strong>
          {actions && (
            <button
              className="icon-button"
              aria-label="新增目录"
              title="新增目录"
              onClick={() => setEdit({ kind: "folder" })}
            >
              <FolderPlus size={18} />
            </button>
          )}
          {compact && (
            <button
              ref={closeButton}
              className="icon-button"
              aria-label="隐藏侧边栏"
              onClick={closeDrawer}
            >
              <X size={19} />
            </button>
          )}
        </div>
        <div className="library-search">
          <Search size={16} />
          <input
            aria-label="搜索目录或图片"
            placeholder="搜索目录或图片"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query && (
            <button
              className="icon-button"
              aria-label="清空搜索"
              onClick={() => search("")}
            >
              <X size={15} />
            </button>
          )}
        </div>
        <div className="library-heading">
          <strong>{filter ? "搜索结果" : "目录"}</strong>
          <span>{visible.size}</span>
          <div>
            <button
              className="icon-button"
              disabled={!folderId}
              aria-label="定位当前图片"
              title="定位当前图片"
              onClick={locate}
            >
              <LocateFixed size={16} />
            </button>
            <button
              className="icon-button"
              aria-label="全部展开"
              title="全部展开"
              onClick={() => expandAll(true)}
            >
              <ChevronsUpDown size={16} />
            </button>
            <button
              className="icon-button"
              aria-label="全部折叠"
              title="全部折叠"
              onClick={() => expandAll(false)}
            >
              <ChevronsDownUp size={16} />
            </button>
          </div>
        </div>
        <nav
          className="folder-list"
          aria-label="目录列表"
          ref={list}
          onScroll={(e) => {
            dismiss();
            if (!filter && sidebarOpen) {
              scrollTop.current = e.currentTarget.scrollTop;
              writePreference(key + ".scroll", scrollTop.current);
            }
          }}
        >
          {groups.filter((g) => g.trail.length === 1).map(renderGroup)}
          {!visible.size && (
            <p className="library-empty">
              {filter
                ? "没有匹配的目录或图片"
                : actions
                  ? "点击上方按钮新增目录"
                  : "暂无目录"}
            </p>
          )}
        </nav>
        {!compact && <PaneDivider label="调整目录宽度" pane={nav} />}
        {actions && menu && (
          <RowMenu
            actions={actions}
            menu={menu}
            close={dismiss}
            allowMove={groups.length > 1}
            edit={setEdit}
          />
        )}
      </aside>
      {actions && edit && (
        <LibraryDialog
          actions={actions}
          edit={edit}
          groups={groups}
          close={() => setEdit(null)}
        />
      )}
    </>
  );
}

// Resizing either pane should not rebuild every image button in a long list.
const ImageRows = memo(function ImageRows({
  group,
  items,
  currentId,
  menuId,
  onMenu,
  onOpen,
}: {
  group: Group;
  items: ImageSummary[];
  currentId?: string;
  menuId?: string;
  onMenu?: (menu: Menu | null) => void;
  onOpen: Props["onOpen"];
}) {
  return items.map((image) => {
    const selected = image.id === currentId;
    return (
      <div
        key={image.id}
        className={`tree-row image-row ${selected ? "active" : ""} ${image.reviewed ? "done" : ""}`}
      >
        <button
          className={`image-item ${selected ? "selected" : ""} ${image.reviewed ? "reviewed" : ""}`}
          aria-label={`打开图片：${image.name}`}
          aria-pressed={selected}
          title={`${image.name} · ${image.labelCount} 个标签${image.locked ? " · 已锁定" : ""}${image.reviewed ? " · 已复习" : ""}`}
          onClick={() => void onOpen(image.id).catch(() => {})}
        >
          {onMenu && image.locked ? (
            <Lock size={14} aria-label="图片已锁定" />
          ) : (
            <FileImage size={15} />
          )}
          <span>{image.name}</span>
          {image.reviewed && (
            <Check size={15} className="reviewed-mark" aria-label="已复习" />
          )}
        </button>
        {onMenu && (
          <MoreButton
            group={group}
            image={image}
            showMenu={onMenu}
            open={menuId === image.id}
          />
        )}
      </div>
    );
  });
});
