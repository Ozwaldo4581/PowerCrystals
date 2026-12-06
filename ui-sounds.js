// Interface sound cues, applied by delegation so no view needs to know about audio.
// Presentation only: listeners are passive observers and never stop or delay events.
//
// Per-element override: data-sfx="click|confirm|cancel|card|none" (none = silent).
// Dialog opt-out: data-sfx="none" on a <dialog>, or one of QUIET_DIALOGS below.

const CONTROL = 'button, a[href], summary, select, input:not([type="hidden"]), [role="button"], [role="tab"], [role="option"], [data-card-id], .hand-card';
const CARD = '.hand-card, [data-card-id], .card-face';
// Gameplay presentation modals already have their own pacing; no open/close chime.
const QUIET_DIALOGS = 'dialog.dice-roll, dialog.summon-dialog, dialog[data-sfx="none"]';
const CANCEL_IDS = /(^|-)(cancel|close|back)(-|$)|concede-cancel|match-menu-close|participant-close|audio-close/;
const CONFIRM_IDS = /confirm|save|(^|-)play-btn$|result-restart|reward-continue|(^|-)select-deck/;
const CANCEL_TEXT = /^(cancel|close|back|return to title|pass( spells)?|done)\b/i;
const CONFIRM_TEXT = /^(confirm|save( deck)?|summon|invade|buy|sell|pay toll|play match|rematch|continue|select|end turn|roll|cast)\b/i;

const isDisabled = el => el.disabled === true || el.getAttribute('aria-disabled') === 'true' || Boolean(el.closest('fieldset[disabled]'));

/** Classify one activated control into a cue ID (or null for silence). */
export function classifyControl(el) {
  const override = el.closest('[data-sfx]')?.dataset.sfx;
  if (override === 'none') return null;
  if (override) return { click: 'ui_click', confirm: 'ui_confirm', cancel: 'ui_cancel', card: 'ui_card_select', invalid: 'ui_invalid' }[override] ?? 'ui_click';
  if (el.getAttribute('aria-disabled') === 'true') return 'ui_invalid';
  if (el.matches('input[type="range"]')) return null; // sliders are adjusted, not clicked
  if (el.matches(CARD) || el.closest('.hand-card')) return 'ui_card_select';
  const id = el.id || '';
  const text = (el.textContent || el.value || '').trim();
  const label = el.getAttribute('aria-label') || '';
  if (el.closest('form[method="dialog"]') && !CONFIRM_TEXT.test(text)) return 'ui_cancel';
  if (CANCEL_IDS.test(id) || CANCEL_TEXT.test(text) || /^close/i.test(label)) return 'ui_cancel';
  if (CONFIRM_IDS.test(id) || CONFIRM_TEXT.test(text)) return 'ui_confirm';
  return 'ui_click';
}

export function installUiSounds(audio, root = document) {
  let hovered = null;
  let pending = null; // activation cue waiting one tick so a modal cue can replace it
  const play = id => { if (id) audio.playSfx(id); };

  // Hover: mouse/pen only (never synthesized for touch); once per newly entered control.
  root.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return;
    const el = event.target.closest?.(CONTROL);
    if (!el || el === hovered) return;
    hovered = el;
    if (!isDisabled(el) && el.closest('[data-sfx="none"]') === null) play('ui_hover');
  }, { passive: true });
  root.addEventListener('pointerout', event => {
    if (hovered && !hovered.contains(event.relatedTarget)) hovered = null;
  }, { passive: true });

  // Activation: `click` covers mouse, touch and keyboard (Enter/Space) alike.
  root.addEventListener('click', event => {
    const el = event.target.closest?.(CONTROL);
    // Labels aren't controls: a label click is re-dispatched to its input and counted once there.
    if (!el || isDisabled(el) && el.getAttribute('aria-disabled') !== 'true') return;
    const cue = classifyControl(el);
    if (!cue) return;
    const activation = { cue };
    pending = activation;
    setTimeout(() => {
      if (pending !== activation) return;
      pending = null;
      play(activation.cue);
    }, 0);
  }, { passive: true });

  // Modals: one open/close cue, replacing an ordinary click that caused it.
  const watch = dialog => !dialog.matches(QUIET_DIALOGS);
  const observer = new MutationObserver(records => {
    for (const r of records) {
      const dialog = r.target;
      if (!(dialog instanceof HTMLDialogElement) || !watch(dialog)) continue;
      const opened = dialog.open;
      if (opened === (r.oldValue !== null)) continue; // no real change
      const cue = opened ? 'ui_modal_open' : 'ui_modal_close';
      if (pending) {
        // Confirm/cancel/invalid/card cues carry more meaning than a generic modal tone.
        if (pending.cue === 'ui_click') pending.cue = cue;
        continue;
      }
      play(cue);
    }
  });
  observer.observe(root.documentElement ?? root, { subtree: true, attributes: true, attributeFilter: ['open'], attributeOldValue: true });

  return {
    /** For code-driven outcomes (e.g. a rejected action) that no click expresses. */
    invalid: () => { pending = null; play('ui_invalid'); }, // replaces the click that was rejected
    confirm: () => play('ui_confirm'),
    disconnect: () => observer.disconnect(),
  };
}
