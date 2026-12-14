type Rect = { left: number; top: number; width: number; height: number };

/** Maps a guide to the original video pixels, undoing centered object-fit: cover. */
export function cameraCrop(sourceWidth: number, sourceHeight: number, video: Rect, guide: Rect) {
  if (sourceWidth <= 0 || sourceHeight <= 0 || video.width <= 0 || video.height <= 0 || guide.width <= 0 || guide.height <= 0) throw new Error("Invalid camera dimensions");
  const scale = Math.max(video.width / sourceWidth, video.height / sourceHeight);
  const offsetX = (sourceWidth * scale - video.width) / 2;
  const offsetY = (sourceHeight * scale - video.height) / 2;
  const x = Math.max(0, (guide.left - video.left + offsetX) / scale);
  const y = Math.max(0, (guide.top - video.top + offsetY) / scale);
  const width = Math.min(sourceWidth - x, guide.width / scale);
  const height = Math.min(sourceHeight - y, guide.height / scale);
  if (width <= 0 || height <= 0) throw new Error("Guide outside camera");
  return { x, y, width, height };
}