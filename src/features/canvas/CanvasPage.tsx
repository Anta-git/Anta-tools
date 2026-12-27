import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import HowItWorks from '../../components/HowItWorks';
import { usePageTitle } from '../../components/usePageTitle';
import { localBackend, serverBackend } from './backend';
import Board from './Board';
import Chat from './Chat';
import { CanvasClient } from './client';
import { thumbnail } from './painter';
import SavesDialog from './SavesDialog';
import { readSave, writeSave, type Save } from './saves';

function newCanvasName(): string {
  const letters = 'abcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => letters[byte % 32]).join('');
}

/** Remembered so that you keep your name. Private windows may refuse, and get a new one. */
function browserId(): string {
  const fresh = crypto.randomUUID();
  try {
    const saved = localStorage.getItem('canvas-browser');
    if (saved) return saved;
    localStorage.setItem('canvas-browser', fresh);
  } catch {
    // Storage is turned off.
  }
  return fresh;
}

/** Without a name in the address, make a new canvas. Whoever has its link can join. */
export default function CanvasPage() {
  const { name } = useParams();
  return name ? <SharedCanvas key={name} name={name} /> : <NewCanvas />;
}

function NewCanvas() {
  const [name] = useState(newCanvasName);
  return <Navigate to={`/canvas/${name}`} replace />;
}

function SharedCanvas({ name }: { name: string }) {
  usePageTitle('Canvas');
  const client = useMemo(
    () => new CanvasClient(serverBackend(name), { client: crypto.randomUUID(), browser: browserId() }, localBackend()),
    [name],
  );
  useSyncExternalStore(client.subscribe, () => client.version);
  const [copied, setCopied] = useState(false);

  const [justSaved, setJustSaved] = useState(false);
  const [showingSaves, setShowingSaves] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let gone = false;
    // Without anywhere to save, there's nothing to load either.
    void readSave(name).catch(() => undefined).then((save) => { if (!gone) client.start(save); });
    return () => {
      gone = true;
      client.stop();
    };
  }, [client, name]);

  useEffect(() => {
    const active = () => { client.active(); };
    const events = ['pointermove', 'pointerdown', 'keydown'] as const;
    for (const event of events) window.addEventListener(event, active);
    return () => { for (const event of events) window.removeEventListener(event, active); };
  }, [client]);

  useWarningBeforeLeaving(client);

  const save = async () => {
    try {
      const copy = await client.copy();
      await writeSave({ ...copy, name, savedAt: Date.now(), thumbnail: await thumbnail(copy, 640, 400) });
      client.saved();
      setJustSaved(true);
      setTimeout(() => { setJustSaved(false); }, 2000);
    } catch {
      client.showNotice('That didn’t save. Your browser may be out of space, or blocking it.');
    }
  };

  const openSave = (chosen: Save) => {
    if (chosen.name === name) {
      client.bring(chosen);
      setShowingSaves(false);
    } else if (canLeave(client)) {
      void navigate(`/canvas/${chosen.name}`);
    }
  };

  const copyLink = () => {
    navigator.clipboard.writeText(window.location.href).then(
      () => { setCopied(true); },
      () => { client.showNotice('Your browser blocked copying. The link is in the address bar.'); },
    );
  };

  return (
    <div className="mx-auto flex max-w-[100rem] flex-col px-5 sm:px-8">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pb-4">
        <h1 className="text-2xl">Canvas</h1>
        <p role="status" className="text-muted">{statusOf(client)}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:ml-auto">
          <Link to="/canvas" className="link">New canvas</Link>
          <button type="button" className="button" onClick={() => { setShowingSaves(true); }}>My saves</button>
          <button type="button" className="button" onClick={() => { void save(); }}>
            {justSaved ? 'Saved it' : 'Save'}
          </button>
          <button type="button" onClick={copyLink} disabled={client.usingFallback} className="button button-primary">
            {copied ? 'Link copied' : 'Copy link to share'}
          </button>
        </div>
      </div>
      <div className="flex flex-col gap-4 lg:h-[calc(100dvh-10rem)] lg:min-h-120 lg:flex-row">
        <div className="flex h-[85dvh] min-h-120 min-w-0 flex-1 lg:h-auto lg:min-h-0"><Board client={client} /></div>
        <Chat client={client} />
      </div>
      <p className="mt-4 text-sm text-muted">
        Anyone with the link can draw here. It’s gone once everyone leaves, unless you save it. Saves are kept in
        this browser only.
      </p>
      <HowItWorks>
        <p>
          Each canvas is a Cloudflare Durable Object, a small server that only exists once, and every browser on the
          canvas has a WebSocket open to it. It puts edits in the order they arrive and sends them to everyone, so all
          the copies end up the same. If two people move the same picture, the later move wins.
        </p>
        <p>
          Your own edits don’t wait for that. The page draws them straight away on top of the last version the server
          confirmed. They’re numbered, so after a lost connection the page can send them again and the server skips any
          it already has.
        </p>
        <p>
          The server keeps the canvas in memory and never writes it to a database. If it restarts while people are
          drawing, their browsers still have full copies and hand them back when they reconnect. Saves go into
          IndexedDB, which is storage inside your own browser.
        </p>
      </HowItWorks>
      {showingSaves && <SavesDialog current={name} onOpen={openSave} onClose={() => { setShowingSaves(false); }} />}
    </div>
  );
}

/** While someone else is here the canvas carries on without you. */
const wouldLose = (client: CanvasClient) =>
  client.unsaved && client.items.size > 0 && (client.people.length < 2 || client.status !== 'online');

const canLeave = (client: CanvasClient) =>
  !wouldLose(client) || window.confirm('You haven’t saved this canvas, and nobody else is on it. Leave anyway?');

function useWarningBeforeLeaving(client: CanvasClient) {
  useEffect(() => {
    const closing = (event: BeforeUnloadEvent) => { if (wouldLose(client)) event.preventDefault(); };
    // Links inside the site don't unload the page.
    const clicking = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      const elsewhere = !link || link.target === '_blank' || link.origin !== window.location.origin
        || event.ctrlKey || event.metaKey || event.shiftKey;
      if (elsewhere || link.hash || canLeave(client)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('beforeunload', closing);
    window.addEventListener('click', clicking, true);
    return () => {
      window.removeEventListener('beforeunload', closing);
      window.removeEventListener('click', clicking, true);
    };
  }, [client]);
}

function statusOf(client: CanvasClient): string {
  if (client.notice) return client.notice;
  if (client.usingFallback) return 'The server isn’t answering, so this canvas only exists in this tab.';
  if (client.status === 'online') return '';
  if (client.status === 'resting') return 'Paused while you were away. Move the mouse to carry on.';
  if (!client.you) return 'Connecting…';
  return client.unsent > 0
    ? 'Connection lost. What you’ve done will be sent when it’s back.'
    : 'Connection lost. Trying again…';
}
