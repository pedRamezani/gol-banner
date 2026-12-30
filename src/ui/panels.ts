const GAP = 6;
const PHONE = matchMedia('(max-width: 40rem)');
/** Time to move the pointer from an info button onto its text. */
const LEAVE_MS = 150;

/**
 * Put an open panel next to the button it belongs to: below it if it fits, else beside it, else
 * above. Where that would cover the banner, which stays at the top of the window, it sits at the
 * bottom instead.
 */
export function placePanel(panel: HTMLElement, button: HTMLElement): void {
  if (!panel.matches(':popover-open')) return;
  // On a phone, panels are sheets at the bottom of the window. Only the info texts stay put.
  if (PHONE.matches && !panel.classList.contains('bubble')) {
    panel.style.inset = '';
    return;
  }
  const anchor = button.getBoundingClientRect();
  const { offsetWidth, offsetHeight } = panel;
  const { clientWidth, clientHeight } = document.documentElement;
  const below = anchor.bottom + GAP;
  const beside = anchor.left - offsetWidth - GAP;
  let top = below;
  // Flush with one side of the button, whichever keeps it in the window.
  let left = anchor.left;
  if (left + offsetWidth > clientWidth - GAP) left = anchor.right - offsetWidth;
  if (below + offsetHeight > clientHeight) {
    if (beside >= GAP) {
      left = beside;
      top = clientHeight - offsetHeight - GAP;
    } else {
      top = anchor.top - offsetHeight - GAP;
    }
  }
  const stage = document.getElementById('stage');
  const banner = stage?.getBoundingClientRect();
  // The buttons above and on the banner have no other place for their panels.
  if (banner && !stage?.contains(button) && anchor.top > banner.top && top < banner.bottom) {
    top = clientHeight - offsetHeight - GAP;
  }
  panel.style.insetBlockStart = `${String(Math.max(GAP, top))}px`;
  panel.style.insetInlineStart = `${String(Math.max(GAP, left))}px`;
}

/** Keep a panel next to its button for as long as it is open. */
export function followButton(panel: HTMLElement, button: () => HTMLElement): void {
  const place = (): void => {
    placePanel(panel, button());
  };
  panel.addEventListener('toggle', place);
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place);
}

/** Wire the panels and the info texts that are written in the page. */
export function setUpPanels(): void {
  for (const panel of document.querySelectorAll<HTMLElement>('.pop')) {
    const buttons = Array.from(
      document.querySelectorAll<HTMLElement>(`[popovertarget="${panel.id}"]`),
    );
    const [first] = buttons;
    if (!first) continue;
    // Several buttons may open one panel. It stays with the one that did.
    let current = first;
    for (const button of buttons) {
      button.addEventListener('click', () => {
        current = button;
      });
    }
    followButton(panel, () => current);
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-info]')) {
    const text = document.getElementById(button.dataset.info ?? '');
    if (text) setUpInfo(button, text);
  }
}

/** A small text that shows on hover, and on a click or tap until the next one. */
function setUpInfo(button: HTMLButtonElement, text: HTMLElement): void {
  let pinned = false;
  let timer = 0;
  const show = (): void => {
    clearTimeout(timer);
    text.togglePopover(true);
    button.ariaExpanded = 'true';
  };
  const hide = (): void => {
    clearTimeout(timer);
    pinned = false;
    text.togglePopover(false);
    button.ariaExpanded = 'false';
  };
  button.ariaExpanded = 'false';
  button.setAttribute('aria-describedby', text.id);
  button.addEventListener('click', () => {
    if (pinned) {
      hide();
      return;
    }
    show();
    pinned = true;
  });
  button.addEventListener('blur', hide);
  for (const element of [button, text]) {
    element.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') show();
    });
    element.addEventListener('pointerleave', (event) => {
      if (event.pointerType !== 'mouse' || pinned) return;
      clearTimeout(timer);
      timer = window.setTimeout(hide, LEAVE_MS);
    });
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && text.matches(':popover-open')) {
      hide();
      // Only the text closes, not the panel it is in.
      event.preventDefault();
    }
  });
  // Not every browser gives a button the focus when it is pressed, so `blur` may never come.
  document.addEventListener('pointerdown', (event) => {
    const { target } = event;
    if (target instanceof Node && !button.contains(target) && !text.contains(target)) hide();
  });
  followButton(text, () => button);
}
