// Clickable regions of the host's video frame, as fractions of the *picture*,
// not the window or even the <video> element: x1/y1 is the top-left corner,
// x2/y2 the bottom-right. The overlay resolves them against the actual rendered
// picture, so letterboxing from object-fit: contain is already accounted for —
// 0.5/0.5 is always the centre of what the camera sees.

export interface VideoBox {
  id: string;
  label: string;
  /** left edge, 0 = left of frame, 1 = right of frame */
  x1: number;
  /** top edge, 0 = top of frame, 1 = bottom of frame */
  y1: number;
  x2: number;
  y2: number;
}

export const VIDEO_BOXES: VideoBox[] = [
  {
    id: 'character',
    label: 'character',
    // The screen visible in the host's frame:
    // top-left ~60% across and 60% down, bottom-right ~90% across and 80% down.
    x1: 0.5,
    y1: 0.6,
    x2: 0.85,
    y2: 0.98,
  },
];
