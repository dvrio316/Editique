import { useState } from 'react';
import { FONTS, STICKER_GROUPS } from './utils.js';
import { FILTERS } from './filters.js';

const Label = ({ children }) => <div className="font-marker text-sm mb-1 mt-2">{children}</div>;

export function StickersPanel({ onAdd }) {
  const [g, setG] = useState(0);
  return (
    <div>
      <Label>Tap a sticker to add it</Label>
      <div
        role="tablist"
        aria-label="Sticker categories"
        className="flex items-center justify-between gap-1 p-1.5 mb-3 rounded-2xl bg-[#ececec] border-[2.5px] border-[#151515]"
      >
        {STICKER_GROUPS.map((grp, k) => {
          const active = g === k;
          return (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={`Sticker group ${k + 1}`}
              onClick={() => setG(k)}
              className={`flex-1 h-10 rounded-xl grid place-items-center text-xl transition-all cursor-pointer ${
                active
                  ? 'bg-[#ffe066] border-2 border-[#151515] shadow-[2px_2px_0_#151515] scale-105 opacity-100'
                  : 'border-2 border-transparent opacity-70 hover:opacity-100 hover:bg-white/70'
              }`}
            >
              {grp.name}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-5 gap-2">
        {STICKER_GROUPS[g].items.map((s) => (
          <button key={s} className="btn text-3xl" style={{ padding: 0, minHeight: 52 }} onClick={() => onAdd(s)}>
            {s}
          </button>
        ))}
      </div>
      <p className="text-sm mt-2 opacity-70">
        Drag to move. Turn it with the round handle above it, or twist with two fingers. Drag a corner or pinch to resize. ⧉ duplicates, ✕ deletes.
      </p>
    </div>
  );
}

export function FiltersPanel({ doc, commit }) {
  const cur = doc.filter || 'none';
  const thumb = doc.images[0];
  return (
    <div>
      <Label>Filter for your photos</Label>
      <div className="grid grid-cols-3 gap-2">
        {FILTERS.map((f) => (
          <button key={f.id} className={`btn ${cur === f.id ? 'active' : ''}`} style={{ padding: 4, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }} onClick={() => commit((d) => ({ ...d, filter: f.id }))}>
            <span className="block w-full overflow-hidden" style={{ height: 52, borderRadius: 6 }}>
              <img src={thumb} alt="" className="w-full h-full object-cover" style={{ filter: f.css }} />
            </span>
            <span className="text-sm">{f.name}</span>
          </button>
        ))}
      </div>
      <p className="text-sm mt-2 opacity-70">Filters change the photos only. Your doodles, stickers and the frame keep their colors.</p>
    </div>
  );
}

export function TextPanel({ selected, onAdd, onChange }) {
  const t = selected?.type === 'text' ? selected : null;
  return (
    <div>
      <button className="btn" onClick={onAdd}>
        ＋ Add text
      </button>
      {t ? (
        <>
          <Label>Words</Label>
          <textarea
            className="w-full"
            rows={2}
            value={t.text}
            onChange={(e) => onChange({ text: e.target.value }, 'text-' + t.id)}
          />
          <Label>Font</Label>
          <select
            className="w-full"
            value={t.fontFamily}
            style={{ fontFamily: t.fontFamily }}
            onChange={(e) => onChange({ fontFamily: e.target.value })}
          >
            {FONTS.map((f) => (
              <option key={f} value={f} style={{ fontFamily: f }}>
                {f}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2 mt-2">
            <input type="color" value={t.fill} onChange={(e) => onChange({ fill: e.target.value }, 'fill-' + t.id)} />
            <button className={`btn ${t.bold ? 'active' : ''}`} onClick={() => onChange({ bold: !t.bold })}>
              <b>B</b>
            </button>
            <button className={`btn ${t.italic ? 'active' : ''}`} onClick={() => onChange({ italic: !t.italic })}>
              <i>I</i>
            </button>
          </div>
          <Label>Size: {t.fontSize}px</Label>
          <input
            type="range"
            min={12}
            max={120}
            value={t.fontSize}
            className="w-full"
            onChange={(e) => onChange({ fontSize: +e.target.value }, 'fsize-' + t.id)}
          />
        </>
      ) : (
        <p className="text-sm mt-2 opacity-70">Add text, or select a text box on the canvas to edit it.</p>
      )}
    </div>
  );
}

const nameOf = (it, i) =>
  it.type === 'sticker'
    ? `${it.emoji} sticker`
    : it.type === 'text'
    ? `“${(it.text || '').slice(0, 14)}”`
    : it.erase
    ? `🧽 erase #${i + 1}`
    : `✏️ doodle #${i + 1}`;
