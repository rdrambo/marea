// Tunable world parameters (SPEC.md section 3 "P.*"). Rules live in sim.js; only numbers here.
// Frozen (not tuned): W, H, years, budgetMs, snapEvery, startPop - run settings and yardsticks.
export const WORLD_PARAMS = {
  W: 60, H: 40, years: 5000, budgetMs: 20000, snapEvery: 100, startPop: 30,

  // map
  sea: 0.474, forestMoist: 0.55, hillElev: 0.7, mountElev: 0.846, rivers: 7, ore: 0.188,

  // wildlife
  wildK: 41.8, wildR: 0.104, wildDiff: 0.0484, predEat: 0.0161, extinctFloor: 0.0297,

  // people
  cellK: 150, techFood: [0, 0.242, 0.775, 1.07, 1.35], huntRate: 0.0126, meatK: 2.04, herdK: 0.378,
  growth: 0.02, famineKill: 0.3, famineStress: 0.592, stressDecay: 0.818,
  crowd: 28.7, migrateStress: 0.6, migrateShare: 0.35, migrateCool: 4,
  splitCells: 37, splitP: 0.00322, drift: 0.28,
  tradeOpen: 0.581, tradeK: 61.1, tradePull: 0.00211, tradeLossStress: 0.269,
  warBase: 0.0248, warKill: 0.136, warStress: 0.0789, absorbPop: 111, techPow: [0, 0.84, 1.26, 1.85, 2.52],
  allyDist: 0.296, allyBreak: 0.8,
  plagueBase: 0.00152, plagueKill: 0.498, plagueStress: 0.353,
  instPop: [3990, 7920, 15900, 32000], instP: 0.005, instDecay: 0.0063, instRecover: 0.0237,
  resBase: 1.25, resTech: 0.15, minPop: 9.65,
  droughtP: 0.0111, droughtLen: 10, droughtSev: 0.446,
  domFert: 0.833, techP: 0.00875, townPop: 962,

  // cultural memory (phase 4): starting values, untuned
  digP: 0.002, mythDrift: 0.3, mythSpread: 0.01, mythWar: 0.3, forageDig: 0.5,
};
