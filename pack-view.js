import { cardNode as node, KIND_LABEL } from './card-detail.js';
import { renderCardFace } from './card-face.js';
import { createCardViewer } from './card-viewer.js';
import { createProfileOperationId, getLatestOpening, getUnopenedPacks,
  STANDARD_PACK_COMPOSITION, STANDARD_PACK_PRICE } from './profile-store.js';
import './pack-view.css';

const packSources = { starter: 'Starter pack', purchase: 'Purchase', victory: 'Victory reward', promotion: 'Promotional code' };

function createPackDialog(id, title, content) {
  const dialog = node('dialog', undefined, 'collection-dialog pack-dialog');
  dialog.id = id;
  dialog.setAttribute('aria-labelledby', `${id}-title`);
  dialog.innerHTML = `<header class="deck-header">
    <h2 id="${id}-title">${title}</h2>
    <button class="deck-control" type="button" data-pack-close autofocus>Back to Menu</button>
  </header>
  <div class="pack-resources">
    <span><strong data-crystal-shards>—</strong> Crystal Shards (CR)</span>
    <span><strong data-pack-count>—</strong> unopened packs</span>
  </div>
  ${content}
  <p class="pack-status" role="status" aria-live="polite"></p>`;
  dialog.querySelector('[data-pack-close]').onclick = () => dialog.close();
  document.body.append(dialog);
  return dialog;
}

export function createPackViews(cardsById, { getProfile, purchasePack, openPack, onChange = () => {}, sfx = () => {} }) {
  const store = createPackDialog('pack-store-dialog', 'Pack Store', `
    <section class="pack-product" aria-label="Standard pack">
      <div class="pack-product-art" aria-hidden="true"><span class="pack-emblem"></span></div>
      <div class="pack-product-info">
        <h3>Standard pack</h3>
        <p class="pack-price">${STANDARD_PACK_PRICE} CR</p>
        <ul class="pack-composition" aria-label="Cards per pack">${Object.entries(STANDARD_PACK_COMPOSITION)
          .map(([rarity, number]) => `<li data-rarity="${rarity}">${number} ${rarity}</li>`).join('')}</ul>
        <p class="pack-help">Copies may repeat within a pack.</p>
        <button class="deck-control pack-primary" id="purchase-pack-btn" type="button" disabled>Buy Standard Pack</button>
        <div class="pack-confirm" id="pack-purchase-confirmation" role="group" aria-label="Confirm purchase" hidden>
          <p>Spend ${STANDARD_PACK_PRICE} CR for one unopened standard pack?</p>
          <button class="deck-control" id="cancel-pack-purchase" type="button">Cancel</button>
          <button class="deck-control pack-primary" id="confirm-pack-purchase" type="button">Confirm Purchase</button>
        </div>
        <p class="pack-help" id="pack-funds-note" hidden></p>
      </div>
    </section>
    <footer class="pack-actions"><button class="deck-control" id="store-open-packs-btn" type="button">Open Packs</button></footer>`);
  const packs = createPackDialog('open-packs-dialog', 'Open Packs', `
    <p class="pack-guide" id="pack-guide">Choose a standard pack to open.</p>
    <section class="pack-results" id="pack-results" aria-label="Pack cards" hidden>
      <ol class="pack-card-grid" id="pack-card-grid"></ol>
    </section>
    <footer class="pack-actions">
      <div class="pack-history" hidden>
        <label for="pack-history">Saved openings</label>
        <select id="pack-history"></select>
        <button class="deck-control" id="view-pack-history-btn" type="button" aria-label="View selected saved opening">View</button>
      </div>
      <button class="deck-control" id="pack-results-btn" type="button" hidden>View Last Opening</button>
      <button class="deck-control" id="reveal-all-btn" type="button" hidden>Reveal All</button>
      <label class="pack-choice" hidden>Unopened pack <select id="unopened-pack"></select></label>
      <button class="deck-control pack-primary" id="open-pack-btn" type="button" disabled>Open Standard Pack</button>
    </footer>`);
  const viewer = createCardViewer(cardsById, { openModal: dialog => dialog.showModal(), closeModal: dialog => dialog.close() });
  const buy = store.querySelector('#purchase-pack-btn');
  const confirmation = store.querySelector('#pack-purchase-confirmation');
  const cancelBuy = store.querySelector('#cancel-pack-purchase');
  const confirmBuy = store.querySelector('#confirm-pack-purchase');
  const fundsNote = store.querySelector('#pack-funds-note');
  const storeStatus = store.querySelector('.pack-status');
  const packsStatus = packs.querySelector('.pack-status');
  const guide = packs.querySelector('#pack-guide');
  const results = packs.querySelector('#pack-results');
  const grid = packs.querySelector('#pack-card-grid');
  const open = packs.querySelector('#open-pack-btn');
  const packChoice = packs.querySelector('.pack-choice');
  const packSelect = packs.querySelector('#unopened-pack');
  const revealAll = packs.querySelector('#reveal-all-btn');
  const history = packs.querySelector('#pack-results-btn');
  const historyControls = packs.querySelector('.pack-history');
  const historySelect = packs.querySelector('#pack-history');
  let profile = null;
  let profileId = null;
  let intent = null;
  let pending = false;
  let readNumber = 0;
  let packsViewNumber = 0;
  let opening = null;
  let revealed = new Set();
  let playRevealSound = false;

  function renderHistory() {
    const opened = profile?.packs.filter(pack => pack.opening) ?? [];
    historyControls.hidden = opened.length < 2;
    if (historyControls.hidden) {
      historySelect.replaceChildren();
      return;
    }
    const selected = historySelect.value;
    opened.sort((a, b) => a.opening.openedRevision - b.opening.openedRevision);
    historySelect.replaceChildren(...opened.map((pack, i) =>
      new Option(`Pack ${i + 1} · ${packSources[pack.source]}`, pack.id)).reverse());
    if (opened.some(pack => pack.id === selected)) historySelect.value = selected;
  }

  function renderPackChoices() {
    const selected = packSelect.value;
    const options = (profile?.packs ?? []).flatMap((pack, index) => pack.opening === null
      ? [new Option(`Pack ${index + 1} · ${packSources[pack.source]}`, pack.id)] : []);
    packSelect.replaceChildren(...options);
    if (options.some(option => option.value === selected)) packSelect.value = selected;
  }

  function renderResources() {
    const count = profile ? getUnopenedPacks(profile).length : null;
    for (const dialog of [store, packs]) {
      dialog.querySelector('[data-crystal-shards]').textContent = profile?.crystalShards ?? '—';
      dialog.querySelector('[data-pack-count]').textContent = count ?? '—';
    }
    const shortfall = profile ? Math.max(0, STANDARD_PACK_PRICE - profile.crystalShards) : 0;
    confirmation.hidden = !intent;
    buy.disabled = pending || !profile || shortfall > 0 || Boolean(intent);
    fundsNote.hidden = shortfall === 0;
    fundsNote.textContent = shortfall ? `You need ${shortfall} more CR to buy a pack.` : '';
    const complete = opening && revealed.size === opening.cards.length;
    const latest = profile && getLatestOpening(profile);
    history.hidden = !latest || latest.packId === opening?.packId;
    revealAll.hidden = !opening || complete;
    open.hidden = Boolean(opening && !complete);
    open.disabled = pending || !count;
    packChoice.hidden = open.hidden || !count;
    packSelect.disabled = pending;
    open.textContent = opening ? 'Open Another Pack' : 'Open Standard Pack';
    if (opening) {
      guide.textContent = complete
        ? `${opening.cards.length} cards collected · ${opening.cards.filter(card => card.isNew).length} new`
        : `${revealed.size} of ${opening.cards.length} revealed. Choose a card or Reveal All.`;
    } else {
      guide.textContent = count === 0 ? 'You have no unopened packs.' : 'Choose a standard pack to open.';
    }
  }

  function renderedCopy(card, index) {
    return { cardId: card.cardId, instanceId: `${opening.packId}-${index}` };
  }

  function revealCard(index, animate) {
    const record = opening.cards[index];
    const item = grid.children[index];
    item.dataset.rarity = record.rarity;
    const card = cardsById[record.cardId];
    const acquisition = record.isNew ? 'New card' : 'Duplicate';
    let face;
    if (card) {
      face = renderCardFace(node('button', undefined, 'pack-card-face'), card);
      face.type = 'button';
      face.dataset.cardId = card.id;
      face.setAttribute('aria-haspopup', 'dialog');
      face.setAttribute('aria-label', `Inspect ${card.name}, ${KIND_LABEL[card.kind]}, ${record.rarity}, ${acquisition}`);
      face.onclick = () => viewer.open({ title: 'Pack Cards', scope: 'your revealed cards',
        hand: opening.cards.map(renderedCopy).filter((copy, i) => revealed.has(i) && cardsById[copy.cardId]) },
      renderedCopy(record, index).instanceId);
    } else {
      face = node('p', record.cardId, 'pack-card-missing');
    }
    if (animate) face.classList.add('pack-card-flip');
    const badges = node('div', undefined, 'pack-card-badges');
    const newBadge = node('span', acquisition, 'pack-acquisition');
    newBadge.dataset.newCard = String(record.isNew);
    badges.append(node('span', record.rarity, 'pack-rarity'), newBadge);
    item.replaceChildren(face, badges);
    return card ? face : null;
  }

  function soundReveal() {
    if (!playRevealSound) return;
    playRevealSound = false;
    sfx('reward_reveal');
  }

  function showOpening(record, fullyRevealed) {
    viewer.reset();
    opening = record;
    revealed = new Set();
    playRevealSound = Boolean(record && !fullyRevealed);
    results.hidden = !opening;
    packs.toggleAttribute('data-has-opening', Boolean(opening));
    grid.replaceChildren(...(record?.cards ?? []).map((_, index) => {
      const item = node('li', undefined, 'pack-card-slot');
      const back = node('button', undefined, 'pack-card-back');
      back.type = 'button';
      back.setAttribute('aria-label', `Reveal card ${index + 1}`);
      back.style.setProperty('--pack-card-delay', `${index * 22}ms`);
      const emblem = node('span', undefined, 'pack-emblem');
      emblem.setAttribute('aria-hidden', 'true');
      back.append(emblem, node('span', 'Reveal card'));
      back.onclick = () => {
        if (!packs.open || opening !== record || revealed.has(index)) return;
        revealed.add(index);
        soundReveal();
        const face = revealCard(index, true);
        renderResources();
        face?.focus({ preventScroll: true });
      };
      item.append(back);
      return item;
    }));
    if (fullyRevealed) {
      record.cards.forEach((_, index) => {
        revealed.add(index);
        revealCard(index, false);
      });
    }
    results.scrollTop = 0;
    renderResources();
  }

  function applyProfile(next) {
    if (profile && profile.profileId === next.profileId && profile.revision > next.revision) return;
    profile = next;
    if (profileId !== next.profileId) {
      profileId = next.profileId;
      intent = null;
      showOpening(null, false);
    }
    renderHistory();
    renderPackChoices();
    renderResources();
  }

  async function refresh() {
    if (!store.open && !packs.open) return;
    const request = ++readNumber;
    try {
      const next = await getProfile();
      if (request === readNumber) applyProfile(next);
    } catch (error) {
      if (request !== readNumber) return;
      profile = null;
      renderHistory();
      renderPackChoices();
      renderResources();
      const status = store.open ? storeStatus : packsStatus;
      status.textContent = `The pack inventory could not be loaded. ${error.message}`;
    }
  }

  async function show(dialog, status) {
    if (dialog.open) return;
    close();
    status.textContent = '';
    if (dialog === packs) packsViewNumber++;
    dialog.showModal();
    await refresh();
  }

  function close() {
    readNumber++;
    profile = null;
    profileId = null;
    intent = null;
    if (store.open) store.close();
    if (packs.open) packs.close();
    renderHistory();
    renderPackChoices();
    showOpening(null, false);
  }

  buy.onclick = () => {
    if (!store.open || buy.disabled) return;
    intent = { profile, requestId: createProfileOperationId() };
    storeStatus.textContent = '';
    renderResources();
    cancelBuy.focus();
  };
  cancelBuy.onclick = () => {
    intent = null;
    renderResources();
    buy.focus();
  };
  store.addEventListener('close', () => {
    if (store.open) return;
    intent = null;
    renderResources();
  });
  packs.addEventListener('close', () => {
    if (!packs.open) showOpening(null, false);
  });
  confirmBuy.onclick = async () => {
    if (!store.open || !intent || pending) return;
    const { profile: expected, requestId } = intent;
    intent = null;
    pending = true;
    storeStatus.textContent = 'Saving purchase…';
    renderResources();
    let receipt;
    try {
      receipt = await purchasePack(expected, requestId);
    } catch (error) {
      storeStatus.textContent = `The pack could not be purchased. ${error.message}`;
    } finally {
      await refresh();
      pending = false;
      renderResources();
      if (store.open && document.activeElement === document.body) store.querySelector('#store-open-packs-btn').focus();
    }
    if (!receipt) return;
    if (profileId === expected.profileId) storeStatus.textContent = `Standard pack purchased for ${STANDARD_PACK_PRICE} CR.`;
    onChange();
  };

  open.onclick = async () => {
    if (!packs.open || open.disabled || open.hidden) return;
    const expected = profile;
    const packId = packSelect.value;
    const shownIn = packsViewNumber;
    pending = true;
    packsStatus.textContent = 'Saving pack opening…';
    renderResources();
    let receipt;
    try {
      receipt = await openPack(expected, packId);
    } catch (error) {
      packsStatus.textContent = `The pack could not be opened. ${error.message}`;
    } finally {
      await refresh();
      pending = false;
      renderResources();
    }
    if (!receipt) return;
    if (packs.open && shownIn === packsViewNumber && profile?.profileId === receipt.profile.profileId) {
      showOpening(receipt.opening, receipt.already);
      packsStatus.textContent = 'Pack saved. All nine cards are in your collection.';
      if (!receipt.already) {
        sfx('reward_open');
        grid.querySelector('.pack-card-back')?.focus();
      }
    }
    onChange();
  };

  revealAll.onclick = () => {
    if (!opening || revealAll.hidden) return;
    soundReveal();
    opening.cards.forEach((_, index) => {
      if (revealed.has(index)) return;
      revealed.add(index);
      revealCard(index, false);
    });
    renderResources();
    packsStatus.textContent = `All ${opening.cards.length} cards revealed.`;
    (open.disabled ? grid.querySelector('.pack-card-face') : open)?.focus();
  };
  function showSavedOpening(record) {
    if (!record) return;
    showOpening(record, true);
    packsStatus.textContent = 'Showing your saved pack results.';
    grid.querySelector('.pack-card-face')?.focus();
  }

  history.onclick = () => showSavedOpening(profile && getLatestOpening(profile));
  packs.querySelector('#view-pack-history-btn').onclick = () =>
    showSavedOpening(profile?.packs.find(pack => pack.id === historySelect.value)?.opening);

  const openPacks = ({ fromResults = false } = {}) => {
    packs.querySelector('[data-pack-close]').textContent = fromResults ? 'Back to Results' : 'Back to Menu';
    return show(packs, packsStatus);
  };
  store.querySelector('#store-open-packs-btn').onclick = () => openPacks();

  return { openStore: () => show(store, storeStatus), openPacks, refresh, close };
}
