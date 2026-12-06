export const matchViewActor = state => state?.localParticipant ?? 'player';

export function matchViewInputBlocked(state) {
  return state?.pvpInputBlocked === true || state?.pvpConnected === false;
}

export function sameOnlineDecision(previous, next) {
  return Boolean(previous?.localParticipant && previous.localParticipant === next?.localParticipant && previous.matchId === next.matchId &&
    previous.pvpRevision === next.pvpRevision && previous.pvpDecisionId === next.pvpDecisionId);
}

export function createMatchConnectionNotice(container, { reconnect, concede = false } = {}) {
  const notice = document.createElement('p');
  notice.hidden = true;
  notice.setAttribute('role', 'status');
  notice.textContent = 'Waiting for both players to reconnect.';
  container.append(notice);
  const reconnectButton = document.createElement('button');
  reconnectButton.type = 'button';
  reconnectButton.className = 'deck-control';
  reconnectButton.textContent = 'Reconnect';
  reconnectButton.hidden = true;
  reconnectButton.onclick = reconnect;
  const concedeButton = document.createElement('button');
  concedeButton.type = 'button';
  concedeButton.className = 'deck-control';
  concedeButton.textContent = 'Concede Match';
  concedeButton.dataset.concede = '';
  concedeButton.hidden = true;
  container.append(reconnectButton);
  if (concede) container.append(concedeButton);
  return (state, pendingDecision = true) => {
    notice.hidden = state?.pvpConnected !== false;
    reconnectButton.hidden = !reconnect || !state?.pvpCanReconnect;
    concedeButton.hidden = !pendingDecision || !state?.localParticipant || state.pvpCanReconnect;
  };
}
