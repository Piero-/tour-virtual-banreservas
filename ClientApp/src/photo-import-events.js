import { isSupportedPhoto, supportedPhotoMime } from "./mobile-photo.js";

export function bindPhotoImportEvents(target, { enabled, importFiles }) {
  const images = transfer => {
    const items = [...(transfer?.items ?? [])].filter(item => item.kind === "file")
      .map(item => item.getAsFile()).filter(isSupportedPhoto);
    return items.length ? items : [...(transfer?.files ?? [])].filter(isSupportedPhoto);
  };
  const receive = event => {
    if (!enabled()) return;
    const files = images(event.type === "paste" ? event.clipboardData : event.dataTransfer);
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    importFiles(files);
  };
  const dragOver = event => {
    if (!enabled()) return;
    if ([...(event.dataTransfer?.items ?? [])].some(item => item.kind === "file" && (supportedPhotoMime(item.type) || isSupportedPhoto(item.getAsFile?.()))) ||
      [...(event.dataTransfer?.files ?? [])].some(isSupportedPhoto)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  };
  const options = { capture: true };
  target.addEventListener("paste", receive, options);
  target.addEventListener("drop", receive, options);
  target.addEventListener("dragover", dragOver, options);
  return () => {
    target.removeEventListener("paste", receive, options);
    target.removeEventListener("drop", receive, options);
    target.removeEventListener("dragover", dragOver, options);
  };
}
