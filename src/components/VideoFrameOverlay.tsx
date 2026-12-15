import { useEffect, useState } from "react";
import { VIDEO_BOXES, type VideoBox } from "../lib/boxes";

// Renders clickable regions on top of the host's video. Boxes are defined as
// fractions of the camera picture (see lib/boxes.ts); this component maps them
// to screen pixels, compensating for object-fit letterboxing so a click lands
// on the same part of the *picture* whatever shape the window is.
//
// The parent passes the tile's video element; its intrinsic videoWidth/Height
// is the ground truth for where the picture actually is.

interface Props {
  videoEl: HTMLVideoElement | null;
  onBoxActivate?: (box: VideoBox) => void;
}

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

// The rendered picture inside a video element letterboxed by object-fit.
function pictureRect(el: HTMLVideoElement): Rect {
  const box = el.getBoundingClientRect();
  const vw = el.videoWidth;
  const vh = el.videoHeight;
  if (!vw || !vh || !box.width || !box.height) {
    return {
      left: box.left,
      top: box.top,
      width: box.width,
      height: box.height,
    };
  }
  const scale = Math.min(box.width / vw, box.height / vh);
  const width = vw * scale;
  const height = vh * scale;
  return {
    left: box.left + (box.width - width) / 2,
    top: box.top + (box.height - height) / 2,
    width,
    height,
  };
}

export function VideoFrameOverlay({ videoEl, onBoxActivate }: Props) {
  const [rect, setRect] = useState<Rect | null>(null);

  useEffect(() => {
    if (!videoEl) return;

    const update = () => setRect(pictureRect(videoEl));
    update();

    // Element box changes (window resize, layout) and intrinsic size changes
    // (new stream resolution, track swap) both move the picture.
    const observer = new ResizeObserver(update);
    observer.observe(videoEl);
    videoEl.addEventListener("resize", update);
    videoEl.addEventListener("loadedmetadata", update);
    return () => {
      observer.disconnect();
      videoEl.removeEventListener("resize", update);
      videoEl.removeEventListener("loadedmetadata", update);
    };
  }, [videoEl]);

  if (!rect || !videoEl) return null;

  return (
    <div
      style={{
        position: "absolute",
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        pointerEvents: "none",
      }}
    >
      {VIDEO_BOXES.map((box) => (
        <button
          key={box.id}
          type="button"
          aria-label={box.label}
          onClick={(event) => {
            onBoxActivate?.(box);
            event.preventDefault();
          }}
          style={{
            position: "absolute",
            left: `${box.x1 * 100}%`,
            top: `${box.y1 * 100}%`,
            width: `${(box.x2 - box.x1) * 100}%`,
            height: `${(box.y2 - box.y1) * 100}%`,
            pointerEvents: "auto",
            background: "transparent",
            border: "1px dashed rgba(94, 234, 212, 0.6)", // switch to none when lined up
            cursor: "pointer",
          }}
        />
      ))}
    </div>
  );
}
