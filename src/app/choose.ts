export interface Choice {
  value: string;
  label: string;
  note?: string;
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

export function search(choices: readonly Choice[], query: string): Choice[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [...choices];
  const names = (c: Choice) => [c.label, c.note ?? ''].map(plain);
  const starts = (c: Choice) => names(c).some((n) => n.startsWith(words[0] ?? ''));
  return choices
    .filter((c) =>
      words.every((w) => [...names(c), c.value.toLowerCase()].some((n) => n.includes(w))),
    )
    .sort((a, b) => Number(starts(b)) - Number(starts(a)));
}

export interface Tab {
  id: string;
  title: string;
  choices: readonly Choice[];
  current: string;
}

export function choose(
  dialog: HTMLDialogElement,
  title: string,
  tabs: readonly Tab[],
): Promise<{ id: string; value: string } | undefined> {
  const input = dialog.querySelector('input') as HTMLInputElement;
  const bar = dialog.querySelector('[role="tablist"]') as HTMLElement;
  const list = dialog.querySelector('ul') as HTMLElement;
  const empty = dialog.querySelector('p') as HTMLElement;
  let tab = tabs[0] as Tab;
  let shown: Choice[] = [];
  let active = 0;
  let result: { id: string; value: string } | undefined;

  const mark = () => {
    [...list.children].forEach((li, i) => li.classList.toggle('active', i === active));
    const el = list.children[active];
    if (el) {
      input.setAttribute('aria-activedescendant', el.id);
      el.scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  };
  const render = () => {
    shown = search(tab.choices, input.value);
    const at = shown.findIndex((c) => c.value === tab.current);
    active = input.value ? 0 : Math.max(0, at);
    list.replaceChildren(
      ...shown.map((c, i) => {
        const li = document.createElement('li');
        li.id = `choose-${i}`;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', String(c.value === tab.current));
        li.dataset['option'] = c.value;
        const name = document.createElement('span');
        name.textContent = c.label;
        li.append(name);
        if (c.note) {
          const note = document.createElement('small');
          note.textContent = c.note;
          li.append(note);
        }
        return li;
      }),
    );
    empty.hidden = shown.length > 0;
    mark();
  };
  const open = (id: string) => {
    tab = tabs.find((x) => x.id === id) ?? tab;
    for (const b of bar.children)
      b.setAttribute('aria-selected', String((b as HTMLElement).dataset['tab'] === tab.id));
    list.setAttribute('aria-label', tab.title);
    input.setAttribute('aria-label', tab.title);
    input.value = '';
    render();
    input.focus();
  };

  bar.replaceChildren(
    ...tabs
      .filter((x) => x.choices.length > 1)
      .map((x) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.dataset['tab'] = x.id;
        const name = document.createElement('small');
        name.textContent = x.title;
        const value = document.createElement('span');
        value.textContent = x.choices.find((c) => c.value === x.current)?.label ?? x.current;
        b.append(name, value);
        return b;
      }),
  );

  return new Promise((resolve) => {
    const pick = (value: string | undefined) => {
      if (value === undefined) return;
      result = { id: tab.id, value };
      dialog.close();
    };
    input.oninput = render;
    input.onkeydown = (e) => {
      if (e.isComposing) return;
      const last = shown.length - 1;
      if (e.key === 'ArrowDown') active = active >= last ? 0 : active + 1;
      else if (e.key === 'ArrowUp') active = active <= 0 ? last : active - 1;
      else if (e.key === 'Enter') pick(shown[active]?.value);
      else return;
      e.preventDefault();
      mark();
    };
    bar.onclick = (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]')?.dataset['tab'];
      if (id) open(id);
    };
    list.onclick = (e) =>
      pick((e.target as HTMLElement).closest<HTMLElement>('[data-option]')?.dataset['option']);
    dialog.onclick = (e) => {
      if (e.target === dialog) dialog.close();
    };
    dialog.onclose = () => resolve(result);
    dialog.setAttribute('aria-label', title);
    dialog.showModal();
    open(tab.id);
  });
}
