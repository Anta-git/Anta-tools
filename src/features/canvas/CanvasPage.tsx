import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { usePageTitle } from '../../components/usePageTitle';
import { sourceUrl } from '../../site';
import { localBackend, serverBackend } from './backend';
import Board from './Board';
import Chat from './Chat';
import { CanvasClient } from './client';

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

  useEffect(() => {
    client.start();
    return () => { client.stop(); };
  }, [client]);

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
        <div className="flex items-center gap-4 sm:ml-auto">
          <Link to="/canvas" className="link">New canvas</Link>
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
        Anyone with the link can draw here. It’s deleted after 30 days without a visit.{' '}
        <a href={sourceUrl('src/features/canvas')} className="link">Source</a>
      </p>
    </div>
  );
}

function statusOf(client: CanvasClient): string {
  if (client.notice) return client.notice;
  if (client.usingFallback) return 'The server isn’t answering, so this canvas only exists in this tab.';
  if (client.status === 'online') return '';
  if (!client.you) return 'Connecting…';
  return client.unsent > 0
    ? 'Connection lost. What you’ve done will be sent when it’s back.'
    : 'Connection lost. Trying again…';
}
