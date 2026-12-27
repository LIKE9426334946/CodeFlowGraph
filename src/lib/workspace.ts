import { useCallback, useEffect, useState } from "react";
import type { Folder, Gallery, ImageSummary } from "../types";

const byName = new Intl.Collator("zh-CN", {
  numeric: true,
  sensitivity: "base",
});
export type Group = {
  folder: Folder;
  images: ImageSummary[];
  reviewed: number;
};

export function groupImages(gallery: Gallery | null): Group[] {
  if (!gallery) return [];
  const groups = new Map<string, Group>();
  for (const folder of gallery.folders)
    groups.set(folder.id, { folder, images: [], reviewed: 0 });
  for (const image of gallery.images) {
    const group = groups.get(image.folderId);
    if (!group) continue;
    group.images.push(image);
    if (image.reviewed) group.reviewed++;
  }
  for (const { images } of groups.values())
    images.sort((a, b) => byName.compare(a.name, b.name));
  return [...groups.values()];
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
