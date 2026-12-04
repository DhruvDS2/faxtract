import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { StatusDot } from "@/components/StatusPill";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { useFaxUpload } from "./UploadButton";

const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
const carriesFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files");
/** While dragging, the browser exposes item types but not names; an empty type may still be a PDF. */
const maybePdf = (dt: DataTransfer) => {
  const files = Array.from(dt.items).filter((i) => i.kind === "file");
  return files.length === 0 || files.some((i) => i.type === "application/pdf" || i.type === "");
};

type Drag = "pdf" | "other" | null;

/**
 * Drop a fax PDF anywhere on the queue page to upload it. Same upload as the button,
 * then the new referral opens so the fields fill in on screen. Listens on the window
 * (a drop that misses the table must not make the browser open the PDF in place).
 */
export function FaxDropZone() {
  const { send, pending, file } = useFaxUpload();
  const [drag, setDrag] = useState<Drag>(null);
  const depth = useRef(0);
  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(() => {
    const enter = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      depth.current += 1;
      setDrag(maybePdf(e.dataTransfer!) ? "pdf" : "other");
    };
    const over = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = "copy";
    };
    const leave = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setDrag(null);
    };
    const drop = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setDrag(null);
      const files = Array.from(e.dataTransfer!.files);
      const pdf = files.find(isPdf);
      if (pdf) sendRef.current(pdf, "referral");
      else if (files.length) toast.error("Only PDF faxes can be uploaded", { description: `${files[0].name} isn't a PDF.` });
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, []);

  const show = drag !== null || pending;
  const title = pending ? `Uploading ${file?.name ?? "the fax"}…` : drag === "other" ? "Only PDF faxes can be uploaded" : "Drop the fax to upload it";
  const hint = pending
    ? "The referral opens next."
    : drag === "other"
      ? "Drop a .pdf file."
      : "PDF only. The pipeline starts reading it as soon as it lands.";

  return createPortal(
    <div
      data-testid="fax-drop-zone"
      data-state={pending ? "uploading" : (drag ?? "idle")}
      aria-hidden={!show}
      className={cn(
        "pointer-events-none fixed inset-0 z-40 flex bg-scrim p-6 opacity-0 transition-opacity duration-fast ease-exit",
        show && "opacity-100 ease-enter",
      )}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border-strong bg-raised shadow-float">
        <p className="inline-flex items-center gap-3 text-display text-fg" role="status">
          {pending && <StatusDot tone="idle" running className="size-2" />}
          {show ? title : ""}
        </p>
        <p className="text-body text-fg-muted">{show ? hint : ""}</p>
      </div>
    </div>,
    document.body,
  );
}
