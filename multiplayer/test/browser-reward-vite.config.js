import { fileURLToPath } from 'node:url';
import config from '../../vite.config.js';

const session = fileURLToPath(new URL('../../session.js', import.meta.url));
const endTurn = '    end() {';

// Install the position fixture only in the reward suite's isolated build.
export default {
  ...config,
  plugins: [{
    name: 'reward-browser-position',
    transform(source, path) {
      if (path !== session) return;
      if (!source.includes(endTurn)) throw new Error('The reward position fixture could not find End Turn.');
      return source.replace(endTurn, `${endTurn}\n      globalThis.powerCrystalsRewardFixture?.(state);`);
    },
  }],
};
