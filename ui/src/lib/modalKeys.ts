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
