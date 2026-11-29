import { strict as assert } from 'node:assert';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { RoomEvent, Track } from 'livekit-client';
import { watchClassroomParticipants } from '../src/lib/livekitParticipants.ts';

test('sincroniza participantes y cámaras existentes, nuevas y desconectadas', async () => {
  const room = new EventEmitter();
  room.remoteParticipants = new Map();
  const camera = { kind: Track.Kind.Video };
  const publication = { track: camera, isMuted: false };
  const student = {
    identity: 'student-one',
    name: 'Estudiante',
    audioTrackPublications: new Map(),
    getTrackPublication: source => source === Track.Source.Camera ? publication : undefined,
  };
  room.remoteParticipants.set(student.identity, student);
  const states = [];
  const stop = watchClassroomParticipants(room, state => states.push(state));
  assert.equal(states.at(-1)[0].camera, camera);

  publication.isMuted = true;
  room.emit(RoomEvent.TrackMuted);
  assert.equal(states.at(-1)[0].camera, undefined);
  publication.isMuted = false;
  room.emit(RoomEvent.TrackUnmuted);
  assert.equal(states.at(-1)[0].camera, camera);

  room.emit(RoomEvent.TrackUnsubscribed);
  publication.track = undefined;
  await Promise.resolve();
  assert.equal(states.at(-1)[0].camera, undefined);
  room.remoteParticipants.delete(student.identity);
  room.emit(RoomEvent.ParticipantDisconnected);
  assert.deepEqual(states.at(-1), []);
  stop();
  const count = states.length;
  room.emit(RoomEvent.ParticipantConnected);
  assert.equal(states.length, count);
});

test('adjunta y libera el audio remoto sin duplicarlo', () => {
  const previousDocument = globalThis.document;
  const appended = [];
  globalThis.document = { body: { appendChild: element => appended.push(element) } };
  try {
    let detached = 0;
    let removed = 0;
    const element = { remove: () => { removed++; } };
    const audio = {
      attach: () => element,
      detach: target => { assert.equal(target, element); detached++; },
    };
    const room = new EventEmitter();
    const participant = {
      identity: 'teacher-one',
      name: 'Docente',
      audioTrackPublications: new Map([['audio', { track: audio }]]),
      getTrackPublication: () => undefined,
    };
    room.remoteParticipants = new Map([[participant.identity, participant]]);
    const stop = watchClassroomParticipants(room, () => {});
    room.emit(RoomEvent.Reconnected);
    assert.equal(appended.length, 1);
    room.remoteParticipants.delete(participant.identity);
    room.emit(RoomEvent.ParticipantDisconnected);
    assert.equal(detached, 1);
    assert.equal(removed, 1);
    stop();
    assert.equal(detached, 1);
  } finally {
    globalThis.document = previousDocument;
  }
});
