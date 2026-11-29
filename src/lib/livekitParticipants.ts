import { Room, RoomEvent, Track } from 'livekit-client';

export interface ClassroomParticipant {
  identity: string;
  name: string;
  camera?: Track;
  screen?: Track;
}

export function watchClassroomParticipants(
  room: Room,
  onChange: (participants: ClassroomParticipant[]) => void,
): () => void {
  const audioElements = new Map<Track, HTMLMediaElement>();
  let active = true;

  const refresh = () => {
    if (!active) return;
    const audioTracks = new Set<Track>();
    const participants = Array.from(room.remoteParticipants.values(), participant => {
      for (const publication of participant.audioTrackPublications.values()) {
        if (publication.track) audioTracks.add(publication.track);
      }
      const camera = participant.getTrackPublication(Track.Source.Camera);
      const screen = participant.getTrackPublication(Track.Source.ScreenShare);
      return {
        identity: participant.identity,
        name: participant.name || 'Participante',
        camera: camera && !camera.isMuted ? camera.track : undefined,
        screen: screen && !screen.isMuted ? screen.track : undefined,
      };
    });

    for (const [track, element] of audioElements) {
      if (!audioTracks.has(track)) {
        track.detach(element);
        element.remove();
        audioElements.delete(track);
      }
    }
    for (const track of audioTracks) {
      if (!audioElements.has(track)) {
        const element = track.attach();
        document.body.appendChild(element);
        audioElements.set(track, element);
      }
    }
    onChange(participants);
  };

  const events = [
    RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected,
    RoomEvent.TrackSubscribed,
    RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.Reconnected,
  ] as const;
  const afterUnsubscribe = () => queueMicrotask(refresh);
  for (const event of events) room.on(event, refresh);
  room.on(RoomEvent.TrackUnsubscribed, afterUnsubscribe);
  refresh();

  return () => {
    active = false;
    for (const event of events) room.off(event, refresh);
    room.off(RoomEvent.TrackUnsubscribed, afterUnsubscribe);
    for (const [track, element] of audioElements) {
      track.detach(element);
      element.remove();
    }
    audioElements.clear();
  };
}
