import { useCallback, useRef, useState } from "react";
import { ParticipantTile } from "../components/ParticipantTile";
import { VideoFrameOverlay } from "../components/VideoFrameOverlay";
import type { VideoBox } from "../lib/boxes";
import { useLiveKitRoom } from "../hooks/useLiveKitRoom";
import { CHARACTER_EVENT, CHARACTER_TOPIC, HOST_IDENTITY } from "../lib/config";
import type { CharacterClaimMessage } from "../types";
import { useBroadcastNotice } from "../hooks/useBroadcastNotice";
import "../App.css";

interface Claim {
  identity: string;
  name: string;
}

export default function Guest() {
  const [claim, setClaim] = useState<Claim | null>(null);
  const claimRef = useRef<Claim | null>(null);

  const {
    status,
    connected,
    tiles,
    micEnabled,
    myIdentity,
    toggleMic,
    connect,
    sendData,
  } = useLiveKitRoom({
    autoConnect: true,
    displayName: `guest-${Math.random().toString(36).slice(2, 6)}`,
    onDataReceived: (payload) => {
      const m = payload as CharacterClaimMessage | null;
      if (!m || typeof m !== "object" || typeof m.type !== "string") return;
      if (!Object.values(CHARACTER_EVENT).includes(m.type as never)) return;

      switch (m.type) {
        case CHARACTER_EVENT.CLAIMED:
        case CHARACTER_EVENT.STATE: {
          const next = m.type === CHARACTER_EVENT.STATE ? m.claim : m;
          if (
            next &&
            typeof next === "object" &&
            "identity" in next &&
            typeof next.identity === "string"
          ) {
            claimRef.current = { identity: next.identity, name: next.name };
            setClaim({ identity: next.identity, name: next.name });
          } else {
            claimRef.current = null;
            setClaim(null);
          }
          break;
        }
        case CHARACTER_EVENT.RELEASE: {
          claimRef.current = null;
          setClaim(null);
          break;
        }
        default:
          break;
      }
    },
  });

  const isMine =
    claim !== null && myIdentity !== null && claim.identity === myIdentity;
  const taken = claim !== null;

  const claimCharacter = useCallback(async () => {
    // Publish the mic BEFORE claiming: arbitration answers in milliseconds and
    // the character page swaps to the claimant's track as soon as it appears,
    // while the mic-permission prompt can stall publication for seconds — or
    // deny it outright. Claiming first yielded "live as guest" with no audio.
    if (!micEnabled) {
      try {
        await toggleMic();
      } catch (e) {
        console.error("Microphone unavailable — character not claimed", e);
        return;
      }
    }
    await sendData(
      { type: CHARACTER_EVENT.CLAIM, name: "guest" },
      { topic: CHARACTER_TOPIC },
    );
  }, [sendData, micEnabled, toggleMic]);

  const releaseCharacter = useCallback(async () => {
    await sendData(
      { type: CHARACTER_EVENT.RELEASE, identity: myIdentity },
      { topic: CHARACTER_TOPIC },
    );
    claimRef.current = null;
    setClaim(null);
    if (micEnabled) await toggleMic();
  }, [sendData, myIdentity, micEnabled, toggleMic]);

  const isErrored = status.startsWith("error:");
  const hasHost = tiles.has(HOST_IDENTITY);
  const countdown = useBroadcastNotice();
  const countdownText = countdown.upcoming
    ? `133 Best Party Moments is not broadcasting. The next show will be in ` +
      `${countdown.days} days ${countdown.hours} hours ${countdown.minutes} minutes ${countdown.seconds} seconds`
    : `133 Best Party Moments is not broadcasting. The last show was ` +
      `${countdown.days} days ${countdown.hours} hours ${countdown.minutes} minutes ${countdown.seconds} seconds ago`;

  const handleBoxActivate = useCallback(
    (box: VideoBox) => {
      if (box.id !== "character") return;
      // Not connected: sendData would silently no-op and toggleMic would
      // still fire a permission prompt. Taken by someone else: the arbiter
      // would reject, so don't even ask for the mic.
      if (!connected || taken) return;
      void claimCharacter();
    },
    [connected, taken, claimCharacter],
  );

  // Everything below is referenced only by JSX commented out while reviewing
  // the look; it returns with the screen-to-button mapping.
  void connect;
  void isErrored;

  /*
  const honk = () => {
    sendData({ type: HORN_EVENT_TYPE }, { topic: HORN_TOPIC });
  };
*/

  return (
    <div className={hasHost ? "page stage" : "page"}>
      <main>
        {/* Hidden while reviewing the look; connection status comes back with
            the screen-to-button mapping.
        <div className="status">
          {status}
          {isErrored && (
            <button type="button" onClick={connect} style={{ marginLeft: 8 }}>
              retry
            </button>
          )}
        </div>
        */}
        <div className={hasHost ? "grid stage" : "grid"}>
          {Array.from(tiles.values()).map((tile) =>
            tile.identity === HOST_IDENTITY ? (
              <ParticipantTile key={tile.identity} {...tile} host>
                {(videoEl) => (
                  <VideoFrameOverlay
                    videoEl={videoEl}
                    onBoxActivate={handleBoxActivate}
                  />
                )}
              </ParticipantTile>
            ) : (
              <ParticipantTile key={tile.identity} {...tile} />
            ),
          )}
        </div>
        {!hasHost && (
          <div id="broadcast-notice">{countdownText}</div>
        )}
        <div className="status" style={{ marginTop: 8 }}>
          {taken
            ? isMine
              ? "🎤 you are the character — talk!"
              : `character claimed by ${claim.name}`
            : "character is free"}
        </div>
        {isMine && (
          <button
            type="button"
            className="danger disconnect-character"
            disabled={!connected}
            onClick={() => void releaseCharacter()}
          >
            disconnect from character
          </button>
        )}
        {/*
              <button
          type="button"
          className="primary horn-button"
          disabled={!connected}
          onClick={honk}
        >
          🎉 honk the horn
        </button>
          */}

        {/* Character claim: hidden while reviewing the look. Clicking the
            host's frame region will trigger this instead.
        <div className="status" style={{ marginTop: 8 }}>
          {taken
            ? isMine
              ? "🎤 you are the character — talk!"
              : `character claimed by ${claim.name}`
            : "character is free"}
        </div>
        <button
          type="button"
          className="primary"
          disabled={!connected || (taken && !isMine)}
          onClick={isMine ? releaseCharacter : claimCharacter}
        >
          {isMine ? "release character" : "be the character"}
        </button>
        */}
      </main>
    </div>
  );
}
