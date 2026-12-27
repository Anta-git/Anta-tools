import { useEffect, useRef, useState } from 'react';
import { deleteSave, listSaves, type Save } from './saves';

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

interface Props {
  /** The canvas that's open now. */
  current: string;
  onOpen: (save: Save) => void;
  onClose: () => void;
}

export default function SavesDialog({ current, onOpen, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [saves, setSaves] = useState<Save[] | null>(null);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    dialogRef.current?.showModal();
    listSaves().then(setSaves, () => { setProblem('Your browser won’t let this page save anything.'); });
  }, []);

  const remove = ({ name, savedAt }: Save) => {
    if (!window.confirm(`Delete the canvas you saved on ${date.format(savedAt)}? You can’t get it back.`)) return;
    deleteSave(name).then(
      () => { setSaves((all) => all?.filter((save) => save.name !== name) ?? null); },
      () => { setProblem('That one couldn’t be deleted.'); },
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="saves-title"
      onClose={onClose}
      className="panel m-auto max-h-[80dvh] w-[min(44rem,calc(100vw-2.5rem))] overflow-y-auto p-5 text-ink backdrop:bg-black/40"
    >
      <div className="flex items-center justify-between gap-4 pb-4">
        <h2 id="saves-title" className="text-xl">Saved in this browser</h2>
        <button type="button" className="button" onClick={() => { dialogRef.current?.close(); }}>Close</button>
      </div>
      {problem && <p role="alert">{problem}</p>}
      {saves?.length === 0 && <p className="text-muted">Nothing yet. Press Save while you have a canvas open.</p>}
      <ul className="grid gap-5 sm:grid-cols-2">
        {saves?.map((save) => (
          <li key={save.name}>
            <img src={save.thumbnail} alt="" className="w-full rounded-[4px] border border-line" />
            <p className="py-2 text-sm">{date.format(save.savedAt)}{save.name === current && ' (this canvas)'}</p>
            <div className="flex gap-2">
              <button type="button" className="button" onClick={() => { onOpen(save); }}>
                {save.name === current ? 'Put back what’s missing' : 'Open'}
              </button>
              <button type="button" className="button" onClick={() => { remove(save); }}>Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
