import { useCallback, useState } from "react";
import { ParticipantTile } from "../components/ParticipantTile";
import { useLiveKitRoom } from "../hooks/useLiveKitRoom";
import { CHARACTER_EVENT, CHARACTER_TOPIC, HOST_IDENTITY } from "../lib/config";
import type { CharacterClaimMessage } from "../types";
import "../App.css";

export default function Host() {
  // Track the character claim so the host can release it remotely. Identity
  // only: the claimant's mic is their business, not the host's.
  const [claim, setClaim] = useState<{ identity: string; name: string } | null>(
    null,
  );

  const {
    status,
    connected,
    connecting,
    micEnabled,
    camEnabled,
    tiles,
    connect,
    disconnect,
    toggleMic,
    toggleCam,
    flipCamera,
    sendData,
  } = useLiveKitRoom({
    identity: HOST_IDENTITY,
    displayName: "Host",
    autoEnableCamera: true,
    autoEnableMicrophone: true,
    onDataReceived: (payload) => {
      const m = payload as CharacterClaimMessage | null;
      if (!m || typeof m !== "object" || typeof m.type !== "string") return;
      switch (m.type) {
        case CHARACTER_EVENT.CLAIMED: {
          setClaim({ identity: m.identity, name: m.name });
          break;
        }
        case CHARACTER_EVENT.STATE: {
          setClaim(m.claim);
          break;
        }
        case CHARACTER_EVENT.RELEASE: {
          setClaim(null);
          break;
        }
        default:
          break;
      }
    },
  });

  const disconnectCharacter = useCallback(async () => {
    if (!claim) return;
    // Sends the claimant's identity so the arbiter's releaseClaim guard
    // matches; the arbiter answers with STATE(free) which clears everyone.
    await sendData(
      { type: CHARACTER_EVENT.RELEASE, identity: claim.identity },
      { topic: CHARACTER_TOPIC },
    );
    setClaim(null);
  }, [claim, sendData]);

  return (
    <div className="page">
      <header>
        <div className="brand">
          <span className={`dot${connected ? " live" : ""}`} /> 133bpm — host
        </div>
        {!connected && (
          <button
            type="button"
            className="primary"
            disabled={connecting}
            onClick={connect}
          >
            {connecting ? "going live..." : "go live"}
          </button>
        )}
      </header>

      <main>
        <div className="status">{status}</div>
        {claim && (
          <button
            type="button"
            className="danger disconnect-character"
            disabled={!connected}
            onClick={() => void disconnectCharacter()}
          >
            disconnect {claim.name} from character
          </button>
        )}
        <div className="grid">
          {Array.from(tiles.values()).map((tile) => (
            <ParticipantTile key={tile.identity} {...tile} />
          ))}
        </div>
      </main>

      {connected && (
        <footer>
          <button type="button" onClick={toggleMic}>
            {micEnabled ? "mute mic" : "unmute mic"}
          </button>
          <button type="button" onClick={toggleCam}>
            {camEnabled ? "stop camera" : "start camera"}
          </button>
          <button type="button" onClick={flipCamera}>
            flip camera
          </button>
          <button type="button" className="danger" onClick={disconnect}>
            end broadcast
          </button>
        </footer>
      )}
    </div>
  );
}
