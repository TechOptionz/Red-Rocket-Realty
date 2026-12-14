"use client";
import { useEffect, useId, useRef, useState } from "react";

export type PickedAddress = { address: string; suburb: string; state: string; postcode: string };
type Suggestion = { id: string; main: string; secondary: string };

const newSession = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

/**
 * A street address box that suggests Australian addresses as you type (via /api/address). Choosing one fills the street
 * here and hands the suburb, state and postcode to `onPick`. If the lookup is not set up or fails, it is a plain text box.
 */
export default function AddressField({ label, value, onChange, onPick, placeholder, className }: {
  label: string; value: string; onChange: (v: string) => void; onPick: (a: PickedAddress) => void; placeholder?: string; className?: string;
}) {
  const id = useId();
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [off, setOff] = useState(false);
  const session = useRef(newSession());
  const typed = useRef(false);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (off || !typed.current) return;
    const q = value.trim();
    if (q.length < 3) { setItems([]); setOpen(false); return; }
    const t = setTimeout(async () => {
      abort.current?.abort();
      const ac = (abort.current = new AbortController());
      try {
        const res = await fetch(`/api/address?q=${encodeURIComponent(q)}&session=${session.current}`, { signal: ac.signal });
        const data = await res.json();
        if (data.off) { setOff(true); return; }
        const list: Suggestion[] = data.ok ? data.suggestions : [];
        setItems(list); setActive(-1); setOpen(list.length > 0);
      } catch { /* aborted or offline: keep typing as normal */ }
    }, 220);
    return () => clearTimeout(t);
  }, [value, off]);

  const pick = async (s: Suggestion) => {
    typed.current = false;
    setOpen(false); setItems([]);
    onChange(s.main);
    try {
      const res = await fetch(`/api/address?id=${encodeURIComponent(s.id)}&session=${session.current}`);
      const data = await res.json();
      if (data.ok) onPick({ address: data.address || s.main, suburb: data.suburb || "", state: data.state || "", postcode: data.postcode || "" });
    } catch { /* the street text is already in; the visitor can pick the suburb themselves */ }
    session.current = newSession();
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || !items.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % items.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? items.length - 1 : a - 1)); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(items[active]); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
  };

  const listId = id + "-list";
  return (
    <div className="field field--sm addr">
      <label htmlFor={id}>{label}</label>
      <div className="addr__box">
        <input
          id={id} value={value} placeholder={placeholder} className={className}
          autoComplete={off ? "street-address" : "off"}
          role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={listId}
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(e) => { typed.current = true; onChange(e.target.value); }}
          onKeyDown={onKey}
          onFocus={() => items.length && setOpen(true)}
          onBlur={() => setOpen(false)}
        />
        {open && (
          <ul id={listId} role="listbox" className="addr__list">
            {items.map((s, i) => (
              <li key={s.id} id={`${listId}-${i}`} role="option" aria-selected={i === active} className="addr__opt"
                onMouseDown={(e) => { e.preventDefault(); pick(s); }} onMouseEnter={() => setActive(i)}>
                <b>{s.main}</b>{s.secondary && <small>{s.secondary}</small>}
              </li>
            ))}
            <li aria-hidden="true" className="addr__by">Google Maps</li>
          </ul>
        )}
      </div>
    </div>
  );
}
