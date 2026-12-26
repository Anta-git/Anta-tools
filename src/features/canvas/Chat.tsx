import { useEffect, useRef, useState } from 'react';
import { colourFor } from '../../../shared/canvas/names';
import { LIMITS } from '../../../shared/canvas/protocol';
import type { CanvasClient } from './client';

function Name({ name }: { name: string }) {
  return (
    <span className="font-semibold">
      <span className="mr-1.5 inline-block size-2.5 rounded-full" style={{ background: colourFor(name) }} />
      {name}
    </span>
  );
}

export default function Chat({ client }: { client: CanvasClient }) {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const { chat, people, you } = client;
  const newest = chat.at(-1);
  const newestKey = `${chat.length.toString()} ${newest?.text ?? ''}`;

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [newestKey]);

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    client.say(text);
    setDraft('');
  };

  return (
    <aside aria-label="Chat" className="panel flex h-80 min-h-0 flex-col lg:h-auto lg:w-72">
      <ul aria-label="People here" className="max-h-32 shrink-0 space-y-0.5 overflow-y-auto border-b border-line px-4 py-3 text-sm">
        {people.map(({ number, name }) => (
          <li key={number}>
            <Name name={name} />{number === you?.number && <span className="text-muted"> (you)</span>}
          </li>
        ))}
      </ul>
      <div ref={listRef} role="log" aria-label="Messages" tabIndex={0} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-3 text-[15px] leading-snug">
        {chat.map(({ name, text, sentAt, waiting }, i) => (
          <p key={`${sentAt.toString()} ${i.toString()}`} className={`break-words ${waiting ? 'opacity-50' : ''}`}>
            <span className="text-sm"><Name name={name} /></span><br />{text}
          </p>
        ))}
      </div>
      <form
        className="flex gap-2 border-t border-line p-3"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <input
          className="field min-w-0 flex-1"
          aria-label="Message"
          placeholder="Say something"
          autoComplete="off"
          maxLength={LIMITS.chatLength}
          value={draft}
          onChange={(event) => { setDraft(event.target.value); }}
        />
        <button type="submit" className="button">Send</button>
      </form>
    </aside>
  );
}
