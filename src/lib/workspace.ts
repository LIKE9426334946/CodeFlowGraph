import { useCallback, useEffect, useState } from "react";
import type { Folder, Gallery, ImageSummary } from "../types";

const byName = new Intl.Collator("zh-CN", {
  numeric: true,
  sensitivity: "base",
});
export type Group = {
  folder: Folder;
  trail: string[];
  path: string;
  children: Group[];
  descendants: number;
  images: ImageSummary[];
  total: number;
  reviewed: number;
};

export function groupImages(gallery: Gallery | null): Group[] {
  if (!gallery) return [];
  const groups = new Map<string, Group>();
  for (const folder of gallery.folders)
    groups.set(folder.id, {
      folder,
      children: [],
      trail: [],
      path: "",
      descendants: 0,
      images: [],
      reviewed: 0,
      total: 0,
    });
  for (const image of gallery.images) {
    const group = groups.get(image.folderId);
    if (!group) continue;
    group.images.push(image);
    if (image.reviewed) group.reviewed++;
  }
  const roots: Group[] = [];
  for (const group of groups.values()) {
    const { parentId } = group.folder;
    const parent = parentId && groups.get(parentId);
    if (parent) parent.children.push(group);
    else roots.push(group);
  }
  // Keep direct images separate for previous/next. Counts cover the branch.
  const ordered: Group[] = [];
  function visit(group: Group, parent?: Group) {
    const { folder, images } = group;
    ordered.push(group);
    group.trail = [...(parent?.trail ?? []), folder.id];
    group.path = parent ? parent.path + " / " + folder.name : folder.name;
    images.sort((a, b) => byName.compare(a.name, b.name));
    group.total = images.length;
    for (const child of group.children) {
      visit(child, group);
      group.descendants += 1 + child.descendants;
      group.total += child.total;
      group.reviewed += child.reviewed;
    }
  }
  for (const root of roots) visit(root);
  return ordered;
}

// A folder match includes its subtree. A matching image keeps only the
// matching rows and their ancestors, never unrelated sibling branches.
export function filterGroups(groups: Group[], filter: string) {
  const visible = new Map<string, ImageSummary[]>();
  const matched = new Set<string>();
  const matches = (s: string) => s.toLocaleLowerCase().includes(filter);
  for (const { folder, images } of groups) {
    if (
      !filter ||
      (folder.parentId && matched.has(folder.parentId)) ||
      matches(folder.name)
    ) {
      matched.add(folder.id);
      visible.set(folder.id, images);
    } else {
      const items = images.filter((image) => matches(image.name));
      if (items.length) visible.set(folder.id, items);
    }
  }
  if (filter) {
    for (let i = groups.length - 1; i >= 0; i--) {
      const { id, parentId } = groups[i].folder;
      if (visible.has(id) && parentId && !visible.has(parentId))
        visible.set(parentId, []);
    }
  }
  return visible;
}

// Layout preferences are optional. Private browsing and restricted WebViews
// can deny access to localStorage even when the site works normally.
const prefix = "codeflowgraph.ui.";
export function readPreference(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(prefix + key) ?? "null");
  } catch {
    return null;
  }
}

export function writePreference(key: string, value: unknown) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value));
  } catch {
    /* Keep using in-memory state. */
  }
}

export function useFlag(key: string) {
  const [value, set] = useState(() => readPreference(key) === true);
  return [
    value,
    (next: boolean) => {
      set(next);
      writePreference(key, next);
    },
  ] as const;
}

export type Pane = {
  width: number;
  min: number;
  max: number;
  resize: (value: number | null) => void;
};

function usePane(
  key: string,
  min: number,
  max: number,
  preferred: number,
): Pane {
  const [size, setSize] = useState(() => {
    const stored = readPreference(key);
    return typeof stored === "number" && Number.isFinite(stored)
      ? stored
      : null;
  });
  const clamp = (v: number) => Math.max(min, Math.min(Math.round(v), max));
  return {
    min,
    max,
    width: clamp(size ?? preferred),
    resize: (v) => {
      const next = v === null ? null : clamp(v);
      if (next === size) return;
      setSize(next);
      writePreference(key, next);
    },
  };
}

export function useWorkspace() {
  const [width, setWidth] = useState(window.innerWidth);
  const [drawer, setDrawer] = useState(false);
  const [hidden, setHidden] = useFlag("hideLibrary");
  const [hideCode, setHideCode] = useFlag("hideCode");
  const compact = width <= 1024;
  const closeDrawer = useCallback(() => setDrawer(false), []);
  useEffect(() => {
    const resize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  useEffect(() => {
    if (!compact) setDrawer(false);
  }, [compact]);
  const nav = usePane(
    "navWidth",
    210,
    Math.max(210, Math.min(480, width - 620)),
    260,
  );
  const remaining = width - (compact || hidden ? 0 : nav.width);
  const code = usePane(
    "codeWidth",
    250,
    Math.max(250, remaining - 340),
    Math.min(520, remaining * 0.37),
  );
  return {
    compact,
    nav,
    code,
    hideCode,
    setHideCode,
    sidebarOpen: compact ? drawer : !hidden,
    toggleSidebar: () => (compact ? setDrawer(!drawer) : setHidden(!hidden)),
    closeDrawer,
  };
}
export type WorkspaceLayout = ReturnType<typeof useWorkspace>;
