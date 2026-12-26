import { useId, useState } from 'react';
import type { Place } from '../../../shared/weather';
import { searchPlaces } from './api';
import { useAsync } from './useAsync';

const describePlace = ({ region, country }: Place) => [region, country].filter(Boolean).join(', ');

export default function PlaceSearch({ onSelect }: { onSelect: (place: Place) => void }) {
  const id = useId();
  const [text, setText] = useState('');
  const query = text.trim();
  const { result } = useAsync(query.length >= 2 ? query : null, searchPlaces, 250);

  return (
    <div className="relative w-full sm:w-80">
      <label htmlFor={id} className="mb-1 block font-semibold">Find a place</label>
      <input
        id={id}
        type="search"
        autoComplete="off"
        maxLength={80}
        placeholder="City or postal code"
        value={text}
        onChange={(e) => { setText(e.target.value); }}
        onKeyDown={(e) => { if (e.key === 'Escape') setText(''); }}
        className="field w-full placeholder:text-muted"
      />
      {query.length >= 2 && (
        <div className="panel absolute z-10 mt-1 w-full overflow-hidden shadow-lg">
          {result.status === 'done' && result.value.data.length > 0 ? (
            <ul>
              {result.value.data.map((place) => (
                <li key={`${place.latitude.toString()},${place.longitude.toString()}`}>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left hover:bg-ground focus-visible:bg-ground"
                    onClick={() => {
                      setText('');
                      onSelect(place);
                    }}
                  >
                    {place.name} <span className="text-muted">{describePlace(place)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="px-3 py-2 text-muted">
              {result.status === 'loading' && 'Searching…'}
              {result.status === 'done' && `Nothing found for “${query}”`}
              {result.status === 'failed' && 'Search is unavailable right now'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
