import { THEMES } from '../config/themes.js';

const champagne={...THEMES.pinkGold,palette:[
  [2.6,2.1,1.3],[2.5,1.9,1.4],[3.3,3.05,2.7],[1.8,1.3,.8],[3.7,3.05,1.9],
]};
export const TONE_CONFIG={
  pink:{theme:THEMES.pinkGold,gain:[1,1,1]},
  ice:{theme:THEMES.auroraIce,gain:[.79,1.025,1.17]},
  champagne:{theme:champagne,gain:[1.12,1.035,.83]},
  violet:{theme:THEMES.violetNebula,gain:[1.045,.83,1.17]},
};
