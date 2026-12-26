import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { LAYERS, type Ink } from '../../../shared/overdub/sheet';
import { MAX_BPM, MIN_BPM } from '../../../shared/overdub/timing';
import { usePageTitle } from '../../components/usePageTitle';
import { sourceUrl } from '../../site';
import { RoomClient } from './client';
import { connectToServer, createLocalRoom, withDelay } from './connection';
import { INKS, playerColour } from './draw';
import { Player } from './player';
import SheetCanvas from './SheetCanvas';

const inks: { name: Ink; label: string }[] = [
  { name: 'bass', label: 'Bass' },
  { name: 'keys', label: 'Keys' },
  { name: 'pad', label: 'Pad' },
];

function newRoomName(): string {
  const letters = 'abcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (byte) => letters[byte % 32]).join('');
}

/** Re-render when the client changes. The canvas reads the client itself, every frame. */
const useClient = (client: RoomClient) => useSyncExternalStore(client.subscribe, () => client.version);

export default function OverdubPage() {
  const { room } = useParams();
  const [fresh] = useState(newRoomName);
  if (!room) return <Navigate to={`/overdub/${fresh}`} replace />;
  return <OverdubRoom key={room} room={room} />;
}

function OverdubRoom({ room }: { room: string }) {
  usePageTitle('Overdub');
  const local = useMemo(() => createLocalRoom(), []);
  const { client, player } = useMemo(() => {
    const client = new RoomClient(connectToServer(room), local);
    return { client, player: new Player(client) };
  }, [room, local]);
  useClient(client);

  const [ink, setInk] = useState<Ink>('keys');
  const [playing, setPlaying] = useState(false);
  const [draftBpm, setDraftBpm] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [showSecond, setShowSecond] = useState(false);

  useEffect(() => {
    client.start();
    return () => {
      client.stop();
      player.close();
    };
  }, [client, player]);

  const togglePlay = () => {
    if (playing) player.pause();
    else player.play();
    setPlaying(!playing);
  };

  const copyLink = () => {
    navigator.clipboard.writeText(window.location.href).then(
      () => { setCopied(true); },
      () => { window.prompt('Copy this link', window.location.href); },
    );
  };

  const bpm = draftBpm ?? client.timing?.bpm ?? MIN_BPM;
  const sendTempo = () => {
    if (draftBpm !== null) client.setTempo(draftBpm);
    setDraftBpm(null);
  };
  const inkIndex = LAYERS.indexOf(ink);

  return (
    <div className="mx-auto max-w-6xl px-5 pt-6 sm:px-8 sm:pt-8">
      <h1 className="text-4xl sm:text-5xl">Overdub</h1>
      <p className="mt-2 text-balance text-lg text-muted">
        A loop you draw. Send someone the link and you’re both drawing on the same one.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <button type="button" onClick={togglePlay} className="button button-primary min-w-24">
          {playing ? 'Stop' : 'Play'}
        </button>
        <div role="group" aria-label="Ink" className="flex gap-2">
          {inks.map(({ name, label }) => (
            <button
              key={name}
              type="button"
              aria-pressed={ink === name}
              onClick={() => { setInk(name); }}
              className="button flex items-center gap-2"
            >
              <span className="size-3.5 rounded-full" style={{ background: INKS[name] }} />
              {label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 tabular-nums">
          <span className="w-18">{bpm} bpm</span>
          <input
            type="range"
            aria-label="Tempo"
            min={MIN_BPM}
            max={MAX_BPM}
            value={bpm}
            onChange={(event) => { setDraftBpm(Number(event.target.value)); }}
            onPointerUp={sendTempo}
            onKeyUp={sendTempo}
            onBlur={sendTempo}
          />
        </label>
        <button type="button" onClick={() => { client.undo(); }} className="button">Undo</button>
        <button type="button" onClick={copyLink} disabled={client.usingFallback} className="button sm:ml-auto">
          {copied ? 'Link copied' : 'Copy link'}
        </button>
      </div>

      <div className="mt-4 h-[min(62vh,34rem)] min-h-96">
        <SheetCanvas
          client={client}
          ink={inkIndex}
          playing={playing}
          label="Your sheet"
          onNote={(position) => { player.preview(position); }}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 text-muted">
        <p>Drag across the sheet to draw. Start on a note to rub it out. Drums are along the bottom.</p>
        <Who client={client} />
      </div>
      {client.usingFallback && (
        <p role="status" className="mt-2">
          The server isn’t answering, so this room only exists in this tab.
        </p>
      )}

      <section aria-labelledby="second" className="mt-14 border-t border-line pt-8">
        <h2 id="second" className="text-2xl">Nobody around to play with?</h2>
        <p className="mt-2 max-w-[62ch] text-muted">
          Open a second player and be both people. You can draw on either sheet, slow the second one’s
          connection down, or unplug it, keep drawing, and see what happens when it comes back.
        </p>
        {showSecond
          ? <SecondPlayer room={room} local={local} useLocal={client.usingFallback} ink={inkIndex} playing={playing} />
          : (
            <button type="button" onClick={() => { setShowSecond(true); }} className="button mt-5">
              Open a second player
            </button>
          )}
      </section>

      <p className="mt-14 border-t border-line pt-8 text-muted">
        <a href={sourceUrl('src/features/overdub')} className="link">Source and notes</a>
      </p>
    </div>
  );
}

function Who({ client }: { client: RoomClient }) {
  if (client.status !== 'online') return <p role="status">Connecting…</p>;
  return (
    <ul aria-label="Players here" className="flex flex-wrap gap-x-4">
      {client.players.map((player) => (
        <li key={player} className="flex items-center gap-2">
          <span className="size-3 border-[3px]" style={{ borderColor: playerColour(player) }} />
          {player === client.player ? 'You' : `Player ${player.toString()}`}
        </li>
      ))}
    </ul>
  );
}

interface SecondPlayerProps {
  room: string;
  local: ReturnType<typeof createLocalRoom>;
  useLocal: boolean;
  ink: number;
  playing: boolean;
}

function SecondPlayer({ room, local, useLocal, ink, playing }: SecondPlayerProps) {
  const [delay, setDelay] = useState(0);
  const [plugged, setPlugged] = useState(true);
  const { client, setLag } = useMemo(() => {
    const { connect, setDelay: setLag } = withDelay(useLocal ? local : connectToServer(room));
    return { client: new RoomClient(connect), setLag };
  }, [room, local, useLocal]);
  useClient(client);

  useEffect(() => {
    if (!plugged) return;
    client.start();
    return () => { client.stop(); };
  }, [client, plugged]);

  const waiting = client.pendingCells;

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <button type="button" className="button" onClick={() => { setPlugged(!plugged); }}>
          {plugged ? 'Unplug' : 'Plug back in'}
        </button>
        <label className="flex items-center gap-2 tabular-nums">
          Extra delay
          <input
            type="range"
            min={0}
            max={1500}
            step={50}
            value={delay}
            onChange={(event) => {
              const value = Number(event.target.value);
              setLag(value);
              setDelay(value);
            }}
          />
          <span className="w-20">{delay} ms</span>
        </label>
        <p role="status" className="text-muted">
          {plugged ? '' : 'Unplugged. '}
          {waiting > 0
            ? `${waiting.toString()} ${waiting === 1 ? 'cell' : 'cells'} waiting to be confirmed`
            : plugged && client.status === 'online' ? 'Nothing waiting to be confirmed' : ''}
        </p>
      </div>
      <div className={`mt-4 h-80 max-w-3xl ${plugged ? '' : 'opacity-60'}`}>
        <SheetCanvas client={client} ink={ink} playing={playing} label="The second player’s sheet" />
      </div>
    </div>
  );
}
