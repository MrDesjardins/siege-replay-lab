export interface ModalKeyState {
  targetInsideRoot: boolean;
  targetOnBody: boolean;
  otherModalOpen: boolean;
}

/** A focus trap yields to another modal that is open outside its own root. */
export function ownsModalKey(state: ModalKeyState): boolean {
  if (state.targetInsideRoot || state.targetOnBody) return true;
  return !state.otherModalOpen;
}

export function openModalOutside(root: Element | null, doc: Document = document): boolean {
  return [...doc.querySelectorAll('dialog[open], [aria-modal="true"]')]
    .some((element) => !root?.contains(element));
}

/** Input types that take no typed text; Escape keeps its meaning while one has focus. */
const NOT_TEXT = new Set(['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']);

/** Whether Escape belongs to the control: a field being typed in, or a list being chosen from. */
export function isTextEntry(target: EventTarget | null): boolean {
  const element = target as (Partial<HTMLInputElement> & { isContentEditable?: boolean }) | null;
  if (!element?.tagName) return false;
  if (element.isContentEditable) return true;
  const tag = element.tagName.toUpperCase();
  return tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'INPUT' && !NOT_TEXT.has((element.type ?? 'text').toLowerCase());
}

export function modalKeyOwned(event: KeyboardEvent, root: Element | null, doc: Document = document): boolean {
  const target = event.target;
  const targetInsideRoot = target instanceof Node && Boolean(root?.contains(target));
  const targetOnBody = !(target instanceof Element) || target === doc.body || target === doc.documentElement;
  return ownsModalKey({
    targetInsideRoot,
    targetOnBody,
    otherModalOpen: openModalOutside(root, doc),
  });
}
