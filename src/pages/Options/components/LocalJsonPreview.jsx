import React, { useRef } from 'react';
import { Upload } from 'lucide-react';

export default function LocalJsonPreview({ error, onImportFile }) {
  const input = useRef(null);
  const handleChange = async (event) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) await onImportFile(file);
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label="Choose a local Munchmetrics order export"
        onChange={handleChange}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="inline-flex items-center gap-2 rounded-full bg-cream-200 px-5 py-3 text-sm font-semibold text-espresso-800 transition hover:bg-cream-300"
      >
        <Upload className="h-4 w-4" strokeWidth={2.2} />
        Load local preview data
      </button>
      <p className="text-center text-xs text-espresso-800/55">
        Local development only. Data stays in this browser.
      </p>
      {error && (
        <p role="alert" className="text-center text-sm text-zomato-700">
          {error}
        </p>
      )}
    </div>
  );
}
