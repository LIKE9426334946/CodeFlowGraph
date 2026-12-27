import { useCallback, useEffect, useState } from "react";
import type { Folder, Gallery, ImageSummary } from "../types";

const byName = new Intl.Collator("zh-CN", {
  numeric: true,
  sensitivity: "base",
});
type Entry = Group | ImageSummary;

function compareEntries(a: Entry, b: Entry) {
  const left = "folder" in a ? a.folder.name : a.name;
  const right = "folder" in b ? b.folder.name : b.name;
  const numbered = /^\d/.test(left);
  if (numbered !== /^\d/.test(right)) return numbered ? -1 : 1;
  return byName.compare(left, right);
}

export type Group = {
  folder: Folder;
  trail: string[];
  path: string;
  entries: Entry[];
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
      entries: [],
      trail: [],
      path: "",
      descendants: 0,
      images: [],
      reviewed: 0,
      total: 0,
    });
  const roots: Group[] = [];
  for (const group of groups.values()) {
    const { parentId } = group.folder;
    const parent = parentId && groups.get(parentId);
    if (parent) parent.entries.push(group);
    else roots.push(group);
  }
  for (const image of gallery.images)
    groups.get(image.folderId)?.entries.push(image);

  // Derive folder paths and previous/next from the same order as the sidebar.
  const ordered: Group[] = [];
  function visit(group: Group, parent?: Group) {
    const { folder, entries } = group;
    ordered.push(group);
    group.trail = [...(parent?.trail ?? []), folder.id];
    group.path = parent ? parent.path + " / " + folder.name : folder.name;
    for (const entry of entries.sort(compareEntries)) {
      if ("folder" in entry) {
        visit(entry, group);
        group.descendants += 1 + entry.descendants;
        group.total += entry.total;
        group.reviewed += entry.reviewed;
      } else {
        group.images.push(entry);
        group.total++;
        if (entry.reviewed) group.reviewed++;
      }
    }
  }
  for (const root of roots.sort(compareEntries)) visit(root);
  return ordered;
}

// A folder match includes its subtree. A matching image keeps only the
// matching rows and their ancestors, never unrelated sibling branches.
export function filterGroups(groups: Group[], filter: string) {
  const visible = new Map<string, Entry[]>();
  const matches = (s: string) => s.toLocaleLowerCase().includes(filter);
  for (const { folder, entries } of groups) {
    if (
      !filter ||
      (folder.parentId && visible.has(folder.parentId)) ||
      matches(folder.name)
    ) {
      visible.set(folder.id, entries);
    }
  }
  if (filter) {
    // Work back up the tree, keeping matches in their original positions.
    for (let i = groups.length - 1; i >= 0; i--) {
      const { folder, entries } = groups[i];
      if (visible.has(folder.id)) continue;
      const items = entries.filter((entry) =>
        "folder" in entry ? visible.has(entry.folder.id) : matches(entry.name),
      );
      if (items.length) visible.set(folder.id, items);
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
