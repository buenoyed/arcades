"use client";

import { useEffect, useState } from "react";

export type DocGroup = { title: string; items: ReadonlyArray<readonly [id: string, label: string]> };

export function DocsNav({ groups }: { groups: ReadonlyArray<DocGroup> }) {
  const ids = groups.flatMap((group) => group.items.map(([id]) => id));
  const [active, setActive] = useState(ids[0]);

  useEffect(() => {
    const update = () => {
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom) return setActive(ids[ids.length - 1]);
      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= 140) current = id;
      }
      setActive(current);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <nav className="docnav" aria-label="Docs">
      {groups.map((group) => (
        <div className="docnav__group" key={group.title}>
          <h4>{group.title}</h4>
          {group.items.map(([id, label]) => (
            <a key={id} href={`#${id}`} aria-current={active === id ? "true" : undefined} onClick={() => setActive(id)}>
              {label}
            </a>
          ))}
        </div>
      ))}
    </nav>
  );
}
