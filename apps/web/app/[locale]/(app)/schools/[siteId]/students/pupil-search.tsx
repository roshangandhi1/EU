"use client";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";

export interface SearchPupil {
  id: string;
  name: string;
  number: string;
  cls: string;
  perm: string;
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/**
 * The pupil search box: suggests matching pupils in a drop-down as you type (name and student
 * number, class, permanent number, as set on Admin > Settings). Enter without choosing filters the
 * list below as before; choosing a suggestion opens the pupil's profile.
 */
export function PupilSearch({ pupils, fields, base, q, placeholder, none }: {
  pupils: SearchPupil[]; fields: { name: boolean; class: boolean; perm: boolean }; base: string; q: string; placeholder: string; none: string;
}) {
  const router = useRouter();
  const [text, setText] = useState(q);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const hits = useMemo(() => {
    const n = plain(text);
    if (n.length < 1) return [];
    const words = n.split(/\s+/);
    return pupils
      .filter((p) => {
        const hay = [fields.name ? `${p.name} ${p.number}` : "", fields.class ? p.cls : "", fields.perm ? p.perm : ""].map(plain).join(" | ");
        return words.every((w) => hay.includes(w));
      })
      .slice(0, 8);
  }, [text, pupils, fields]);
  const go = (p: SearchPupil) => router.push(`${base}/${p.id}`);
  return (
    <div className="pupil-search" ref={box} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <label className="search">
        <Icon name="search" size={18} />
        <input
          className="ctl" name="q" value={text} placeholder={placeholder} aria-label={placeholder} type="search" autoComplete="off"
          role="combobox" aria-expanded={open && text.length > 0} aria-controls="pupil-suggest" aria-autocomplete="list"
          onChange={(e) => { setText(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!open || hits.length === 0) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === "Enter" && active >= 0 && hits[active]) { e.preventDefault(); go(hits[active]!); }
            else if (e.key === "Escape") setOpen(false);
          }}
        />
      </label>
      {open && text.trim().length > 0 && (
        <ul className="suggest" id="pupil-suggest" role="listbox">
          {hits.length === 0 ? <li className="suggest-none">{none}</li> : hits.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === active}>
              <button type="button" className={i === active ? "on" : undefined} onMouseEnter={() => setActive(i)} onClick={() => go(p)}>
                <strong>{p.name}</strong>
                <span className="muted small">{[p.cls, p.number, p.perm ? `N° perm. ${p.perm}` : ""].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
