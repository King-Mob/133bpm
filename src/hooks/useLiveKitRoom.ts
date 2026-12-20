import { useCallback, useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import type { RemoteParticipant, RemoteTrack, TrackPublication } from 'livekit-client';
import { LK_URL, ROOM_NAME, randomIdentity } from '../lib/config';
import type { TileState } from '../types';

type FacingMode = 'user' | 'environment';

export interface UseLiveKitRoomOptions {
    /** Fixed participant identity (e.g. a stable "host" id). Random if omitted. */
    identity?: string;
    /** Sent to the token endpoint as ?name=, shown to other participants. */
    displayName?: string;
    /** Connect as soon as the hook mounts, instead of waiting for a manual connect() call. */
    autoConnect?: boolean;
    /** Enable camera the moment the room connects. */
    autoEnableCamera?: boolean;
    /** Enable microphone the moment the room connects. */
    autoEnableMicrophone?: boolean;
    /** Called whenever a JSON data-track message is received from any participant. */
    onDataReceived?: (payload: unknown, participant?: RemoteParticipant) => void;
}

export function useLiveKitRoom(options: UseLiveKitRoomOptions = {}) {
    const {
        identity: fixedIdentity,
        displayName,
        autoConnect,
        autoEnableCamera,
        autoEnableMicrophone,
        onDataReceived,
    } = options;

    const [status, setStatus] = useState('not connected.');
    const [connected, setConnected] = useState(false);
    const [connecting, setConnecting] = useState(false);
    const [micEnabled, setMicEnabled] = useState(false);
    const [camEnabled, setCamEnabled] = useState(false);
    const [tiles, setTiles] = useState<Map<string, TileState>>(new Map());
    // Identities of everyone currently in the room (local + remote), tracked
    // separately from tiles: silent viewers publish nothing, so they never get
    // a tile, but pages like the character arbiter still need to see them.
    const [participantIds, setParticipantIds] = useState<Set<string>>(new Set());

    const roomRef = useRef<Room | null>(null);
    const localIdentityRef = useRef<string | null>(null);
    const [myIdentity, setMyIdentity] = useState<string | null>(null);
    const facingModeRef = useRef<FacingMode>('user');
    const autoConnectedRef = useRef(false);
    // Autoplay policy: remote audio elements attached before the user's first
    // gesture stay paused. Clicking anywhere (the character box is a natural
    // first click) unblocks them, so track attach order no longer decides
    // who hears the stream.
    const audioUnlockedRef = useRef(false);
    const unlockAudio = useCallback(() => {
        if (audioUnlockedRef.current) return;
        audioUnlockedRef.current = true;
        document
            .querySelectorAll<HTMLAudioElement>('audio[autoplay]')
            .forEach((el) => void el.play().catch(() => {}));
    }, []);
    useEffect(() => {
        document.addEventListener('pointerdown', unlockAudio, { capture: true });
        return () => {
            document.removeEventListener('pointerdown', unlockAudio, { capture: true });
        };
    }, [unlockAudio]);

    const upsertTile = useCallback((identity: string, updater: (tile: TileState) => TileState) => {
        setTiles((prev) => {
            const next = new Map(prev);
            const existing =
                next.get(identity) ??
                ({
                    identity,
                    label: identity,
                    isLocal: identity === localIdentityRef.current,
                    speaking: false,
                } satisfies TileState);
            next.set(identity, updater(existing));
            return next;
        });
    }, []);

    const connect = useCallback(async () => {
        if (roomRef.current) return; // already connecting/connected — avoid duplicate rooms
        setConnecting(true);
        let room: Room | null = null;
        try {
            const identity = fixedIdentity ?? randomIdentity();
            localIdentityRef.current = identity;
            setMyIdentity(identity);

            const params = new URLSearchParams({ room: ROOM_NAME, identity });
            if (displayName) params.set('name', displayName);

            const tokenRes = await fetch(`/api/token?${params.toString()}`);
            if (!tokenRes.ok) {
                const err = await tokenRes.json().catch(() => ({}));
                throw new Error(err.error ?? 'failed to get token');
            }
            const { token } = await tokenRes.json();
            room = new Room({ adaptiveStream: true, dynacast: true });
            roomRef.current = room;

            room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub, participant: RemoteParticipant) => {
                upsertTile(participant.identity, (tile) => ({
                    ...tile,
                    label: participant.name || participant.identity,
                    ...(track.kind === Track.Kind.Video ? { videoTrack: track } : { audioTrack: track }),
                }));
            });

            room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack, _pub, participant: RemoteParticipant) => {
                upsertTile(participant.identity, (tile) => ({
                    ...tile,
                    ...(track.kind === Track.Kind.Video ? { videoTrack: undefined } : { audioTrack: undefined }),
                }));
            });

            room.on(RoomEvent.ParticipantConnected, (participant: RemoteParticipant) => {
                setParticipantIds((prev) => new Set(prev).add(participant.identity));
            });

            room.on(RoomEvent.ParticipantDisconnected, (participant: RemoteParticipant) => {
                setParticipantIds((prev) => {
                    const next = new Set(prev);
                    next.delete(participant.identity);
                    return next;
                });
                setTiles((prev) => {
                    const next = new Map(prev);
                    next.delete(participant.identity);
                    return next;
                });
            });

            room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
                const speakingIds = new Set(speakers.map((p) => p.identity));
                setTiles((prev) => {
                    const next = new Map(prev);
                    next.forEach((tile, id) => next.set(id, { ...tile, speaking: speakingIds.has(id) }));
                    return next;
                });
            });

            room.on(RoomEvent.LocalTrackPublished, (pub: TrackPublication) => {
                const track = pub.track;
                if (!track) return;
                upsertTile(identity, (tile) => ({
                    ...tile,
                    ...(track.kind === Track.Kind.Video ? { videoTrack: track } : { audioTrack: track }),
                }));
            });

            room.on(RoomEvent.LocalTrackUnpublished, (pub: TrackPublication) => {
                upsertTile(identity, (tile) => ({
                    ...tile,
                    ...(pub.kind === Track.Kind.Video ? { videoTrack: undefined } : { audioTrack: undefined }),
                }));
            });

            room.on(RoomEvent.DataReceived, (payload: Uint8Array, participant?: RemoteParticipant) => {
                if (!onDataReceived) return;
                try {
                    const text = new TextDecoder().decode(payload);
                    onDataReceived(JSON.parse(text), participant);
                } catch {
                    // ignore malformed / non-JSON data packets
                }
            });
            room.on(RoomEvent.Disconnected, () => {
                // Only tear down state if THIS room is still the active one. Under
                // StrictMode the first mount's room can disconnect after the second
                // mount already connected; nulling the shared ref then would orphan
                // the live room and silently kill every sendData call.
                if (roomRef.current !== room) return;
                setStatus('disconnected.');
                setConnected(false);
                setMicEnabled(false);
                setCamEnabled(false);
                setTiles(new Map());
                setParticipantIds(new Set());
                roomRef.current = null;
            });

            setStatus('connecting to room...');
            await room.connect(LK_URL, token);

            setStatus(`connected in "${ROOM_NAME}"`);
            setConnected(true);

            // seed the local tile only if we know media is about to publish — otherwise
            // leave it absent until (if ever) the participant turns something on, so
            // silent viewers don't get an empty "you" tile cluttering the grid.
            if (autoEnableCamera || autoEnableMicrophone) {
                upsertTile(identity, (tile) => ({ ...tile, label: displayName ?? 'you', isLocal: true }));
            }

            if (autoEnableCamera) {
                await room.localParticipant.setCameraEnabled(true, { facingMode: facingModeRef.current });
                setCamEnabled(true);
            }
            if (autoEnableMicrophone) {
                await room.localParticipant.setMicrophoneEnabled(true);
                setMicEnabled(true);
            }

            // pick up anyone already in the room (with or without published tracks)
            const ids = new Set<string>([identity]);
            room.remoteParticipants.forEach((participant) => {
                ids.add(participant.identity);
                participant.trackPublications.forEach((pub) => {
                    const track = pub.track;
                    if (!track) return;
                    upsertTile(participant.identity, (tile) => ({
                        ...tile,
                        label: participant.name || participant.identity,
                        ...(track.kind === Track.Kind.Video ? { videoTrack: track } : { audioTrack: track }),
                    }));
                });
            });
            setParticipantIds(ids);
        } catch (err) {
            setStatus(`error: ${(err as Error).message}`);
            // Only clear the ref if it still points at OUR room — a later mount may
            // have already connected successfully (StrictMode double-mount races).
            if (roomRef.current === room) {
                roomRef.current = null;
            }
        } finally {
            setConnecting(false);
        }
    }, [fixedIdentity, displayName, autoEnableCamera, autoEnableMicrophone, onDataReceived, upsertTile]);

    const toggleMic = useCallback(async () => {
        const room = roomRef.current;
        if (!room) return;
        const enabled = room.localParticipant.isMicrophoneEnabled;
        await room.localParticipant.setMicrophoneEnabled(!enabled);
        setMicEnabled(!enabled);
    }, []);

    const toggleCam = useCallback(async () => {
        const room = roomRef.current;
        if (!room) return;
        const enabled = room.localParticipant.isCameraEnabled;
        await room.localParticipant.setCameraEnabled(!enabled, { facingMode: facingModeRef.current });
        setCamEnabled(!enabled);
    }, []);

    const flipCamera = useCallback(async () => {
        facingModeRef.current = facingModeRef.current === 'user' ? 'environment' : 'user';
        const room = roomRef.current;
        if (room?.localParticipant.isCameraEnabled) {
            await room.localParticipant.setCameraEnabled(true, { facingMode: facingModeRef.current });
        }
    }, []);

    const disconnect = useCallback(async () => {
        await roomRef.current?.disconnect();
    }, []);

    const sendData = useCallback(async (
        data: unknown,
        options?: { topic?: string; destinationIdentities?: string[] },
    ) => {
        const room = roomRef.current;
        if (!room) return;
        const bytes = new TextEncoder().encode(JSON.stringify(data));
        await room.localParticipant.publishData(bytes, {
            reliable: true,
            topic: options?.topic,
            destinationIdentities: options?.destinationIdentities,
        });
    }, []);

    // auto-connect once per mounted instance; the cleanup resets the ref so
    // React StrictMode's dev-only double-invoke connects on the second mount.
    useEffect(() => {
        if (!autoConnect) return;
        if (autoConnectedRef.current) return;
        autoConnectedRef.current = true;
        connect();
        // connect() is stable-ish via useCallback; we only want this to fire on mount
        // eslint-disable-next-line react-hooks/exhaustive-deps
        return () => {
            autoConnectedRef.current = false;
        };
    }, [autoConnect]);

    // always let go of the camera/mic + socket if the component unmounts
    useEffect(() => {
        return () => {
            roomRef.current?.disconnect();
        };
    }, []);

    return {
        status,
        connected,
        connecting,
        micEnabled,
        camEnabled,
        tiles,
        participantIds,
        myIdentity,
        connect,
        disconnect,
        sendData,
        toggleMic,
        toggleCam,
        flipCamera,
    };
}