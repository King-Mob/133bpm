import { useEffect, useRef } from 'react';
import type { TileState } from '../types';

export function ParticipantTile({
  label,
  isLocal,
  speaking,
  videoTrack,
  audioTrack,
  host = false,
  children,
}: TileState & {
  host?: boolean;
  children?: React.ReactNode | ((videoEl: HTMLVideoElement | null) => React.ReactNode);
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !videoTrack) return;
    videoTrack.attach(el);
    return () => {
      videoTrack.detach(el);
    };
  }, [videoTrack]);

  useEffect(() => {
    // local mic audio is never played back to yourself
    if (isLocal) return;
    const el = audioRef.current;
    if (!el || !audioTrack) return;
    audioTrack.attach(el);
    // Autoplay policy may hold this element paused (attached before the user's
    // first gesture). useLiveKitRoom retries every audio element on the first
    // pointerdown; this play() covers tracks attached after that.
    void el.play().catch(() => {});
    return () => {
      audioTrack.detach(el);
    };
  }, [audioTrack, isLocal]);

  const classes = ['tile', host && 'host', isLocal && 'mirrored', speaking && 'speaking']
    .filter(Boolean)
    .join(' ');

  const overlay =
    typeof children === 'function' ? children(videoRef.current) : children;

  return (
    <div className={classes}>
      {!videoTrack && <div className="placeholder">{label.slice(0, 2).toUpperCase()}</div>}
      <video ref={videoRef} autoPlay playsInline muted={isLocal} />
      {!isLocal && <audio ref={audioRef} autoPlay />}
      {overlay}
      {!host && (
        <div className="label">
          <span className="name">{label}</span>
        </div>
      )}
    </div>
  );
}
