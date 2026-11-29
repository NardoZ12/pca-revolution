import { useEffect, useRef } from 'react';
import type { Track } from 'livekit-client';

export function LiveKitVideo({ track, className, muted = false, playing = true, onPlaybackError }: {
  track: Track;
  className: string;
  muted?: boolean;
  playing?: boolean;
  onPlaybackError?: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    track.attach(element);
    return () => { track.detach(element); };
  }, [track]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let active = true;
    if (playing) {
      element.play().catch(error => {
        if (!active) return;
        console.warn('No se pudo reproducir el video del aula:', error);
        onPlaybackError?.();
      });
    } else {
      element.pause();
    }
    return () => { active = false; };
  }, [track, playing, onPlaybackError]);

  return <video ref={ref} autoPlay playsInline muted={muted} className={className} />;
}
