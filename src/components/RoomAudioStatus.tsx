import { useEffect, useState } from 'react';
import { Room, RoomEvent } from 'livekit-client';

export function RoomAudioStatus({ room }: { room: Room }) {
  const [blocked, setBlocked] = useState(!room.canPlaybackAudio);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const update = () => setBlocked(!room.canPlaybackAudio);
    room.on(RoomEvent.AudioPlaybackStatusChanged, update);
    update();
    return () => { room.off(RoomEvent.AudioPlaybackStatusChanged, update); };
  }, [room]);

  if (!blocked) return null;
  return (
    <div role="alert" className="mt-3 text-xs text-amber-300">
      <button
        type="button"
        className="font-bold underline"
        onClick={() => {
          room.startAudio().then(() => setError(null)).catch(error => {
            console.warn('No se pudo habilitar el audio del aula:', error);
            setError('No se pudo activar el audio. Comprueba los permisos del navegador.');
          });
        }}
      >
        Activar audio de la clase
      </button>
      {error && <p>{error}</p>}
    </div>
  );
}
