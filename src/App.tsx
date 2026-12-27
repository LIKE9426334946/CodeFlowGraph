import { useCallback, useMemo, useRef, useState } from "react";
import { Check, ExternalLink, LoaderCircle, Settings2 } from "lucide-react";
import { SvgViewer, type SvgViewerHandle } from "./components/SvgViewer";
import { ImageLibrary } from "./components/ImageLibrary";
import { useContent } from "./lib/useContent";
import { groupImages, useWorkspace } from "./lib/workspace";
import { parseSvg } from "./lib/svg";

const admin = /^\/admin\/?$/.test(window.location.pathname);
export default function App() {
  const viewer = useRef<SvgViewerHandle>(null);
  const beforeChange = useCallback(() => viewer.current?.finishEditing(), []);
  const store = useContent(beforeChange);
  const { content, gallery, folderId, flush, status, error, busy } = store;
  const layout = useWorkspace();
  const groups = useMemo(() => groupImages(gallery), [gallery]);
  const group = groups.find((g) => g.folder.id === folderId);
  const images = group?.images ?? [];
  const index = images.findIndex((image) => image.id === content?.id);
  const current = images[index];
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const svgInput = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<string | null>(null);

  const chooseFile = (id: string) => {
    uploadTarget.current = id;
    svgInput.current?.click();
  };
  const uploadSvg = async (file?: File) => {
    const target = uploadTarget.current ?? folderId;
    uploadTarget.current = null;
    if (!file) return;
    setUploading(true);
    try {
      if (!target) throw new Error("请先新增或选择目录，再添加 SVG 图片");
      if (!file.name.toLowerCase().endsWith(".svg") || file.size > 30_000_000)
        throw new Error("请选择不超过 30 MB 的 SVG 文件");
      const text = await file.text();
      parseSvg(text);
      await store.add({ name: file.name, content: text }, target);
      layout.closeDrawer();
      setMessage("");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setUploading(false);
    }
  };
  const { open: openImage } = store;
  const { closeDrawer } = layout;
  const open = useCallback(
    async (id: string) => {
      if (content?.id !== id) await openImage(id);
      closeDrawer();
    },
    [content?.id, openImage, closeDrawer],
  );
  const working = busy || uploading;
  const actions = (
    <>
      <span
        className={`save-state ${status === "error" ? "failed" : ""}`}
        role="status"
      >
        {working || status === "pending" || status === "saving" ? (
          <LoaderCircle size={14} className="spin" />
        ) : status === "saved" ? (
          <Check size={14} />
        ) : null}
        {working
          ? "正在处理…"
          : status === "saved"
            ? "已保存"
            : status === "error"
              ? "保存失败"
              : "正在保存…"}
      </span>
      {admin ? (
        <a
          className="icon-button"
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="打开显示页"
          title="打开显示页"
        >
          <ExternalLink size={18} />
        </a>
      ) : (
        <a
          className="icon-button"
          href="/admin"
          aria-label="管理图片"
          title="管理图片"
        >
          <Settings2 size={18} />
        </a>
      )}
    </>
  );
  return (
    <div className={`app ${admin ? "admin" : "display"}`} aria-busy={working}>
      {(error || message) && (
        <div className="error-banner" role="alert">
          <span>{message || error}</span>
          {message ? (
            <button onClick={() => setMessage("")}>关闭</button>
          ) : status === "error" ? (
            <button onClick={() => void flush().catch(() => {})}>
              重试保存
            </button>
          ) : (
            <button onClick={() => window.location.reload()}>重新加载</button>
          )}
        </div>
      )}
      {!gallery ? (
        <div className="loading">
          {error ? "暂时无法加载图片" : "正在加载…"}
        </div>
      ) : (
        <div className="workspace" inert={working}>
          <ImageLibrary
            groups={groups}
            folderId={folderId}
            current={current}
            layout={layout}
            onOpen={open}
            actions={admin ? { ...store, chooseFile } : undefined}
          />
          <SvgViewer
            key={content?.id || "empty"}
            ref={viewer}
            svg={content?.svg || null}
            folderName={group?.path}
            hasSubfolders={!!group?.children.length}
            name={content?.name}
            labels={content?.labels || []}
            code={content?.code || ""}
            onCodeChange={store.updateCode}
            imageLocked={content?.locked || false}
            reviewed={content?.reviewed || false}
            onReviewChange={(reviewed) =>
              store.patchImage(current, { reviewed })
            }
            onImageLockChange={(locked) =>
              store.patchImage(current, { locked })
            }
            onLabelsChange={(labels) => {
              if (admin && !content?.locked) store.update(labels);
            }}
            onEditingChange={store.setEditing}
            actions={actions}
            admin={admin}
            layout={layout}
            previous={images[index - 1]?.id}
            next={images[index + 1]?.id}
            onOpen={open}
            onUpload={() => folderId && chooseFile(folderId)}
          />
        </div>
      )}
      {admin && (
        <input
          hidden
          ref={svgInput}
          type="file"
          accept=".svg,image/svg+xml"
          onChange={(e) => {
            void uploadSvg(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      )}
    </div>
  );
}
