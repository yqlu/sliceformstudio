/**
 * Shows one design of the gallery in front of the others. The address says which one, as in gallery.html#medallion, so people
 * can pass it on, and Back closes it. The designs are in a row that scrolls, so fingers and touchpads need no script.
 */

const dialog = only('#viewer', HTMLDialogElement);
const now = only('#viewer-now', HTMLElement);
const row = only('#viewer-row', HTMLElement);
const back = only('#viewer-back', HTMLButtonElement);
const on = only('#viewer-on', HTMLButtonElement);
/** The designs in the list, and their places in the row. */
const cards = [...document.querySelectorAll<HTMLElement>('[data-card]')];
const places = [...row.children].filter((place) => place instanceof HTMLElement);

/** In the history, for a design that was opened from the list. */
const FROM_LIST = 'from the list';

/** The number of the design that is shown, or was the last one. */
let shown = 0;
/** Of the row. px */
let width = 0;

function only<T extends Element>(selector: string, type: new () => T): T {
  const found = document.querySelector(selector);
  if (!(found instanceof type)) throw new Error(`There is no ${selector}`);
  return found;
}

const inAddress = (): number => cards.findIndex(({ id }) => location.hash === `#${id}`);

/** Shows what the address says. */
function follow(): void {
  const next = inAddress();
  if (next < 0) {
    dialog.close();
    return;
  }
  fillIn(next);
  if (!dialog.open) {
    const { style, clientWidth } = document.documentElement;
    style.setProperty('--scroll-bar', `${innerWidth - clientWidth}px`);
    dialog.showModal();
  }
  bringIntoView();
}

/** Everything but the row. */
function fillIn(next: number): void {
  shown = next;
  const title = places[next]?.querySelector('h2');
  const description = places[next]?.querySelector('[data-description]');
  dialog.setAttribute('aria-labelledby', title?.id ?? '');
  now.textContent = `${title?.textContent}, ${description?.textContent}`;
  // A button that is really disabled would lose the keyboard.
  for (const [button, isAtEnd] of [
    [back, next === 0],
    [on, next === cards.length - 1],
  ] as const) {
    button.toggleAttribute('data-disabled', isAtEnd);
    button.ariaDisabled = String(isAtEnd);
  }
  for (const [i, place] of places.entries()) {
    place.inert = i !== next;
    // The ones next to it are there when someone goes on.
    if (Math.abs(i - next) <= 1) load(place, cards[i]);
  }
}

function load(place: HTMLElement, card: HTMLElement | undefined): void {
  for (const picture of place.querySelectorAll('img')) {
    // Of each drawing, there is another one for the other mode, which isn't shown.
    if (getComputedStyle(picture).display !== 'none') picture.loading = 'eager';
  }
  // Until the large photo is there, the one from the list takes its place, which is the middle of it.
  const small = card?.querySelector('img')?.currentSrc;
  const photo = place.querySelector<HTMLElement>('[data-photo]');
  if (small && photo) photo.style.backgroundImage = `url("${small}")`;
}

function bringIntoView(): void {
  width = row.clientWidth;
  row.scrollTo({ left: places[shown]?.offsetLeft ?? 0, behavior: 'instant' });
}

/** Another design in the same step of the history, so that Back still closes it. */
function change(next: number): void {
  const card = cards[next];
  if (!card) return;
  fillIn(next);
  history.replaceState(history.state, '', `#${card.id}`);
}

function go(step: -1 | 1): void {
  change(shown + step);
  bringIntoView();
}

for (const { id, firstElementChild } of cards) {
  firstElementChild?.addEventListener('click', (event) => {
    // Those with other keys open a new tab or save the picture.
    if (!(event instanceof MouseEvent) || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    // Closing brings the last design into view, and the browser would go back to the first.
    history.scrollRestoration = 'manual';
    history.pushState(FROM_LIST, '', `#${id}`);
    follow();
  });
}
// But it may keep the place for when someone leaves the page and comes back.
addEventListener('pagehide', () => {
  history.scrollRestoration = 'auto';
});
addEventListener('popstate', follow);
follow();

dialog.addEventListener('close', () => {
  if (inAddress() >= 0) {
    if (history.state === FROM_LIST) history.back();
    else history.replaceState(null, '', location.pathname + location.search);
  }
  cards[shown]?.querySelector('a')?.focus();
});

back.addEventListener('click', () => go(-1));
on.addEventListener('click', () => go(1));
only('#viewer-close', HTMLButtonElement).addEventListener('click', () => dialog.close());
const isBeside = ({ target }: Event) => target instanceof Element && !target.closest('[data-sheet], button');
/** Someone who selects a name can let go beside the design. */
let isPressedBeside = false;
dialog.addEventListener('pointerdown', (event) => {
  isPressedBeside = isBeside(event);
});
dialog.addEventListener('click', (event) => {
  if (isPressedBeside && isBeside(event)) dialog.close();
});
// Not on the dialog, because nothing in it has the keyboard after a click on a picture.
addEventListener('keydown', (event) => {
  if (!dialog.open || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  go(event.key === 'ArrowLeft' ? -1 : 1);
});

row.addEventListener('scroll', () => {
  // When the window gets another width, the row moves too, but nobody goes on.
  if (!dialog.open || row.clientWidth !== width) return;
  const next = Math.round(row.scrollLeft / width);
  if (next !== shown) change(next);
});
new ResizeObserver(() => {
  if (dialog.open && row.clientWidth !== width) bringIntoView();
}).observe(row);
