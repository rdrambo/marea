// Tunable tank parameters (SPEC.md "P.*"). Rules live in sim.js; only numbers here.
export const TANK_PARAMS = {
  W: 160, H: 80,
  tideMid: 17, tideAmp: 7, tidePeriod: 1280,
  lightDepth: 42,
  algaeGrowth: 0.838, algaeCap: 10, sandAlgae: 0.4,
  planktonGrowth: 0.043, planktonCap: 2,
  currentStrength: 0.196, advectEvery: 4, drift: 0.12,
  corpseFood: 6, fossilBase: 0.03, rockFossil: 0.3, layerTicks: 1000,

  mutSigma: 0.103, weightSigma: 0.409, mutRate: 0.25,
  rMin: 0.35, rMax: 2.2,
  sense: 8, thinkEvery: 2, turnRate: 0.35, wanderRate: 0.0168, agility: 1.2, confusion: 0.405, handleTicks: 40,
  speed: 0.231, armorDrag: 1.2, bilateralSpeed: 0.25, strandCost: 0.4,

  eMax: 100,
  metaBase: 0.03, metaSize: 0.0595, metaArmor: 0.07, metaApp: 0.006, metaBrain: 0.005, metaSeg: 0.004,
  thrustCost: 0.05, anchorDiscount: 0.55,
  biteSize: 0.6, grazeEff: 1,
  attackCost: 0.0821, atkK: 7.41, armorDef: 1.68, kinBonus: 0.653, kinWindow: 20, huntEff: 0.7, bodyFood: 20.2,
  mateMin: 0.45, mateGive: 0.25, mateDist: 0.302,
  budAt: 0.277, budMut: 1.5,
  lifeBase: 846,
  maxPop: 1400,
  hueWeight: 0.3,

  clusterEvery: 250, minSpecies: 8, splitDist: 0.22,
  founders: 220,
  tempTicks: 2000,
  ticks: 40000,
};
