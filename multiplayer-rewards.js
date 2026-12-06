import { calculateMatchReward, isMatchReward, MATCH_REWARD_RULES_VERSION } from './match-rewards.js';
import { PROFILE_BINDING_PATTERN, ROOM_CODE_PATTERN } from './multiplayer/protocol.js';

const ACK_RETRY_MS = 4_000;
const participantFor = seat => seat === 2 ? 'rival' : 'player';
const scopeKey = ({ roomCode, seat }) => `${roomCode}:${seat}`;
const unavailable = message => ({ status: 'unavailable', message });

function validEntitlement(reward, seat) {
  return isMatchReward(reward) && reward.seat === seat && reward.participantId === participantFor(seat) &&
    typeof reward.receiptId === 'string' && reward.receiptId.length > 0 && reward.receiptId.length <= 256 &&
    typeof reward.profileBinding === 'string' && PROFILE_BINDING_PATTERN.test(reward.profileBinding) &&
    typeof reward.acknowledged === 'boolean';
}

/** Deliver authenticated seat receipts independently of result dialogs and gameplay. */
export function createMultiplayerRewards({ storageKey, getProfile, claimMatchReward, onRewardCredited, onChange, acknowledge }) {
  const bindingPrefix = `${storageKey}:reward-binding:`;
  const pendingPrefix = `${storageKey}:reward-pending:`;
  const bindings = new Map();
  const records = new Map();
  const finished = new Set();
  let activeScope;
  let ackTimer;

  const bindingKey = (scope, id) => `${bindingPrefix}${scopeKey(scope)}:${id}`;
  const pendingKey = ({ scope, reward }) => `${pendingPrefix}${scopeKey(scope)}:${reward.receiptId}`;

  function bind(scope, profileId) {
    const id = crypto.randomUUID();
    const key = bindingKey(scope, id);
    try { globalThis.localStorage.setItem(key, profileId); }
    catch { return null; }
    bindings.set(key, profileId);
    return id;
  }

  function profileFor(scope, id) {
    const key = bindingKey(scope, id);
    try { return globalThis.localStorage.getItem(key) ?? bindings.get(key); }
    catch { return bindings.get(key); }
  }

  function remove(key) {
    try { globalThis.localStorage.removeItem(key); }
    catch { /* An existing staged receipt remains safe to replay. */ }
  }

  function keysWithPrefix(prefix) {
    try {
      const storage = globalThis.localStorage;
      return Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(key => key?.startsWith(prefix));
    } catch { return []; }
  }

  function releaseBindings(scope) {
    const prefix = `${bindingPrefix}${scopeKey(scope)}:`;
    for (const key of keysWithPrefix(prefix)) remove(key);
    for (const key of bindings.keys()) if (key.startsWith(prefix)) bindings.delete(key);
  }

  function finish(scope) {
    const id = scopeKey(scope);
    if ([...records.values()].some(record => record.scopeKey === id && ['saving', 'failed'].includes(record.status))) {
      finished.add(id);
      return;
    }
    finished.delete(id);
    releaseBindings(scope);
    for (const [key, record] of records) if (record.scopeKey === id) records.delete(key);
  }

  function stage(record) {
    try {
      const { scope, reward } = record;
      globalThis.localStorage.setItem(pendingKey(record), JSON.stringify({ scope, reward }));
    } catch { /* The Worker still retains the authenticated entitlement for redelivery. */ }
  }

  function acknowledgeSaved() {
    clearTimeout(ackTimer);
    if (!activeScope) return;
    const now = Date.now();
    let next = Infinity;
    for (const record of records.values()) {
      if (!record.serverDelivered || record.scopeKey !== activeScope || record.serverAcknowledged ||
          !['credited', 'already-credited'].includes(record.status)) continue;
      if (record.ackAfter <= now) {
        if (!acknowledge(record.reward.receiptId)) continue;
        record.ackAfter = now + ACK_RETRY_MS;
      }
      next = Math.min(next, record.ackAfter);
    }
    if (next < Infinity) ackTimer = setTimeout(acknowledgeSaved, Math.max(0, next - Date.now()));
  }

  async function save(record) {
    if (record.status === 'saving') return;
    record.status = 'saving';
    let credited = false;
    try {
      const { profile, persisted } = await getProfile();
      if (!persisted) throw new Error('Saved profile storage is unavailable.');
      if (profile?.profileId !== record.profileId) {
        record.status = 'unavailable';
        record.message = 'The profile that started this match has been replaced.';
      } else {
        const { status, receipt } = await claimMatchReward(record.profileId, record.reward);
        if (status === 'already-credited' && receipt?.participantId !== record.reward.participantId) {
          record.status = 'unavailable';
          record.message = 'This profile already received rewards from this match for another seat.';
        } else if (status === 'credited' || status === 'already-credited') {
          record.status = status;
          record.receipt = receipt;
          credited = status === 'credited';
          remove(pendingKey(record));
        } else if (status === 'profile-changed') {
          record.status = 'unavailable';
          record.message = 'The profile that started this match has been replaced.';
        } else {
          record.status = 'unavailable';
          record.message = 'The reward receipt could not be verified.';
        }
      }
      if (record.status === 'unavailable') remove(pendingKey(record));
    } catch {
      record.status = 'failed';
      record.message = 'The profile transaction did not complete.';
    }
    if (finished.has(record.scopeKey)) finish(record.scope);
    onChange();
    acknowledgeSaved();
    if (credited) onRewardCredited?.();
  }

  function add(scope, reward, serverDelivered) {
    const key = pendingKey({ scope, reward });
    let record = records.get(key);
    if (record) {
      record.serverDelivered ||= serverDelivered;
      if (serverDelivered) record.serverAcknowledged ||= reward.acknowledged;
      return;
    }
    const profileId = profileFor(scope, reward.profileBinding);
    const { roomCode, seat } = scope;
    record = { scope: { roomCode, seat }, scopeKey: scopeKey(scope), reward, profileId, serverDelivered,
      serverAcknowledged: reward.acknowledged, ackAfter: 0 };
    records.set(key, record);
    if (profileId) {
      stage(record);
      void save(record);
    } else {
      Object.assign(record, unavailable('The profile binding for this seat is unavailable on this browser.'));
    }
  }

  function restore() {
    for (const key of keysWithPrefix(pendingPrefix)) {
      try {
        const { scope, reward } = JSON.parse(globalThis.localStorage.getItem(key));
        if (scope && ROOM_CODE_PATTERN.test(scope.roomCode) && [1, 2].includes(scope.seat) && validEntitlement(reward, scope.seat) &&
            key === pendingKey({ scope, reward })) add(scope, reward, false);
      } catch { /* A malformed staged receipt grants nothing. */ }
    }
  }

  function receive(scope, room, first) {
    activeScope = scopeKey(scope);
    if (first) {
      for (const record of records.values()) {
        if (record.scopeKey !== activeScope) continue;
        record.ackAfter = 0;
        if (record.status === 'credited') record.status = 'already-credited';
      }
    }
    const result = room.match?.state.matchResult;
    const delivered = new Set();
    for (const reward of room.rewardEntitlements) {
      if (!validEntitlement(reward, scope.seat)) continue;
      if (reward.matchId === result?.matchId) {
        const expected = calculateMatchReward(result, participantFor(scope.seat), MATCH_REWARD_RULES_VERSION);
        if (!expected?.eligible || Object.keys(expected).some(key => reward[key] !== expected[key])) continue;
      }
      add(scope, reward, true);
      delivered.add(reward.receiptId);
    }
    for (const [key, record] of records) {
      if (record.scopeKey !== activeScope || record.reward.matchId === room.match?.state.matchId || delivered.has(record.reward.receiptId)) continue;
      record.serverAcknowledged = true;
      if (['credited', 'already-credited'].includes(record.status)) records.delete(key);
    }
    acknowledgeSaved();
  }

  function acknowledgeReceipt(receiptId) {
    for (const record of records.values()) {
      if (record.scopeKey === activeScope && record.reward.receiptId === receiptId) record.serverAcknowledged = true;
    }
    acknowledgeSaved();
  }

  function retry(matchId) {
    const failed = [...records.values()].filter(record => record.status === 'failed' && (!matchId || record.reward.matchId === matchId));
    for (const record of failed) void save(record);
    if (failed.length) onChange();
  }

  function issue() {
    const entries = [...records.values()];
    return entries.find(record => record.status === 'failed') ?? entries.find(record => record.status === 'saving') ??
      entries.find(record => record.scopeKey === activeScope && record.status === 'unavailable' && !record.serverAcknowledged);
  }

  return {
    bind, restore, receive, retry, acknowledgeReceipt, finish,
    detach() { activeScope = undefined; clearTimeout(ackTimer); },
    forget(scope) {
      const id = scopeKey(scope);
      for (const [key, record] of records) {
        if (record.scopeKey !== id) continue;
        remove(key);
        records.delete(key);
      }
      releaseBindings(scope);
      finished.delete(id);
    },
    getMatchReward(scope, matchId) {
      const record = scope && [...records.values()].find(item => item.scopeKey === scopeKey(scope) && item.reward.matchId === matchId);
      if (!record) return { status: 'practice' };
      const { status, receipt, message } = record;
      return { status, receipt, message };
    },
    get issue() {
      const record = issue();
      return record && { status: record.status, message: record.message, matchId: record.reward.matchId };
    },
  };
}
