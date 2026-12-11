import { parseMapScale } from "./mapSize";
// Every balance number in one place, so tactics can be tuned without touching logic.
// Server rendering may expose a localStorage global that throws on access.
function readStored(key: string): string | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

export const CONFIG = {
  tokens: { unitsPerArmy: 15, troopsPerDivision: 250, maxPerArmy: 15, battleRadius: 5, captureLimit: 8,
    casualtyRate: 0.002, holdDefense: 1.6, marchCells: 2, garrisonMax: 8, pathBudget: 600, assaultBudget: 100,
    supplyEvery: 10, readinessLoss: 0.015, readinessRecovery: 0.035, retreatReadiness: 0.35,
    returnReadiness: 0.55, entrenchPerTick: 0.02, entrenchDefense: 1.5, resupplyPerTick: 20,
    armorAttack: 1.3, armorDefense: 0.8, unsuppliedAttrition: 0.0003,
    minPerFront: 12, splitMin: 40, mergeRadius: 3, mergeAfter: 150,
    aiThinkTicks: 10, aiThinkJitter: 15, aiMistake: 0.1, aiMainShare: 0.6, aiSplitChance: 0.15,
    pathRough: 2, pathCrowd: 1.5, pathJitter: 1.2, goalJitter: 1,
    pathEvery: 24, goalEvery: 12, goalSamples: 64, garrisonEvery: 8,
    // Forward bases and reinforcement convoys
    baseSpacing: 14, basesPerShare: 50, // ~10 bases per 20% of the map; a new base per 2% taken
    convoyEvery: 2, convoySize: 250, convoyCells: 4, convoysPerArmy: 6, convoyReadiness: 0.5,
    interdictLoss: 0.25, divisionMin: 200, fieldRecovery: 0.02, pathsPerTick: 40,
    // Permanent bases: income, funding range, surge after a base falls
    baseIncome: 50, baseIncomeEvery: 10, baseRange: 40, baseLostSurgeTicks: 150, surgeBases: 2,
    // Temporary fleets: a division blocked by water sails across at half its marching speed
    ferrySlow: 2, ferryStuckTicks: 4,
    // Route planning over water: extra cost to board boats, and to land anywhere but own or allied coast
    // (troops only land on a hostile or empty shore when no friendly landing comes close)
    boardCost: 3, hostileLanding: 12,
    // Peacetime border guards (a view of the reserve, never extra troops)
    guardsPerBorder: 3, guardEvery: 40, guardShare: 0.3,
    // Capital defense group and sweeps of bypassed enemy patches
    capitalShare: 0.1, capitalMin: 1, capitalMax: 3, capitalRing: 3, capitalAlert: 12,
    sweepEvery: 10, sweepMaxShare: 0.33 },
  ticksPerSec: 10,
  flowSampleRate: 0.5,
  flowMaxSamplesPerBorderCell: 4, // keeps huge maps smooth: samples per step never exceed 4x the border length
  flowNeutralChance: 0.2,
  flowEnemyChance: 2, // faster fronts
  flowSizeInfluence: 0.35, // how much bigger countries win the ratio (0 = even)
  flowDensityMin: 0.7,
  flowDensityMax: 1.4,
  flowCounterBonus: 1.8, // retaking freshly lost cells is easier: back-and-forth fronts
  flowCounterWindow: 4000, // flips before a lost cell counts as settled
  flowNeutralCost: 0.3,
  flowEnemyDensityCost: 0.5,
  flowRiverPenalty: 0.5,
  flowStepsPerSecond: 60,
  maxFlipsPerFrame: 6000,
  flowPaces: { Calm: 0.5, Steady: 1.0, Brisk: 2.0, Frantic: 4.0 },
  flowBaseChance: 0.45, // slower, more cinematic fronts

  // --- Mountains, forts, towns, puppets ---
  mountainDefBonus: 1.75, // defender multiplier on high mountain cells
  mountainFlowPenalty: 0.35, // Flow attack chance into mountains
  fortDefBonus: 2, // defender multiplier on fortified cells
  fortCost: 10, // troops per fortify order
  fortMaxCells: Infinity, // no per-order cap; troops are the only limit
  townCost: 30, // troops to found a town
  townMinDistance: 35, // cells from the nearest own city
  aiStructureMax: 10, // computer countries: max silos, SAM sites and founded cities each
  townMaxPerEmpire: Infinity, // unlimited cities; troops and free room are the only limits
  townMinCells: 1500, // AI only founds towns once this large
  townDefenseMult: 1.6,
  puppetShade: 0.76, // puppet colour = overlord colour darkened by this factor
  puppetTribute: 0.25, // share of a puppet's recruitment paid to its overlord
  aiPuppetChance: 0.5, // AI victors puppet instead of fighting on

  // --- Missiles: launched from the capital, fly (over land or water), leave a crater ---
  // Strikes inflict local casualties and damage cities (siege), forts, silos and SAM sites.
  // siloFireEvery 140 = one shot per silo every 14s; craters fade out over craterTicks (20s).
  missiles: { cost: 1, cooldownTicks: 0, siloCost: 20, siloMax: Infinity, siloFireEvery: 140, cellsPerTick: 5, craterRadius: 3, craterTicks: 200,
    flashTicks: 100, blastRadius: 6, cityDamage: 2000,
    // Nuclear warhead: 3,000,000 troops, a 10x blast, and a conventional-radius unclaimed core.
    nukeCost: 3000, nukeBlastMultiplier: 10, nukeCraterRadius: 15, nukeCraterTicks: 300, nukeFlashTicks: 250,
    // Missiles alone can only push a city siege to this share of surrender; ground troops must finish it.
    siegeCapShare: 0.7,
    // Enemy front cells in the blast that touch the attacker's land are seized (non-city), at most this many.
    frontlineFlips: 8,
    // Air defense, two tiers: the radar tracks missiles inside samWarnRange, interceptors launch inside samRange.
    // Hit chance falls from samInterceptNear (point blank) to samInterceptFar (edge of samRange).
    // Each site holds samMagazine ready interceptors (samShotGap ticks apart), then reloads for samCooldownTicks,
    // so a salvo bigger than the magazine saturates it.
    samCost: 40, samMax: Infinity, samWarnRange: 36, samRange: 26, samInterceptNear: 0.8, samInterceptFar: 0.5,
    samMagazine: 2, samShotGap: 2, samCooldownTicks: 40, interceptorCellsPerTick: 10, interceptTicks: 30,
    salvoSize: 4, salvoSpread: 3,
    // War exhaustion from bombardment (0..100 per country): points per city hit / fort / launch site, slow decay per tick,
    // and the readiness a strike knocks off defending divisions in the blast (morale only, never troops).
    exhaustion: { perCity: 12, perFort: 0.5, perSite: 10, perStrike: 3, decayPerTick: 0.03, max: 100, readinessHit: 0.15 },
    // AI use: troops kept back, per-think build/strike chances, a per-country gap between strikes,
    // and how long an ally's strike plan stays joinable.
    // Where strikes land across the enemy country: capital share, infrastructure share (cities, towns, SAMs, silos),
    // the rest deep interior land at least `interiorDepth` cells from the attacker's border.
    targeting: { capital: 0.4, infrastructure: 0.35, interiorDepth: 4, interiorSamples: 300, interiorRadius: 30 },
    ai: { reserveTroops: 3000, reserveShare: 0.4, siloChance: 0.08, samChance: 0.15, strikeChance: 0.15, strikeGapTicks: 150, planTicks: 40, maxPerStrike: 3,
      // Peacetime arms buildup: slower, only from a bigger surplus, and a smaller silo stockpile.
      peaceBuildMult: 0.35, peaceReserveShare: 0.5, peaceSiloMax: 2 } },

  // --- AI war strategy ---
  alliances: {
    seekChance: 0.01, // per AI think: chance to look for a new ally
    maxAllies: 3, // alliances a country keeps at most
    joinShare: 0.3, // share of reserve an AI ally sends when answering a call to arms
    threatRatio: 1.5, // a neighbor this much stronger than both drives them together
    proposalTicks: 250, // an AI treaty offer to the player expires after this many ticks
    proposalCooldown: 900, // after a decline, an AI waits this long before proposing again
    maxOffers: 2, // at most this many AI offers wait for the player at once
  },
  aiStrategy: {
    maxWars: 2, // never more than this many simultaneous wars
    baseNeed: 1.3, // strength ratio needed to declare war (lowered by aggression)
    aggressionNeed: 0.7,
    secondFrontNeed: 1.2, // extra ratio needed while already at war
    committedLimit: 0.6, // no second front while current enemies hold this share of our strength
    declareMult: 2, // AI-vs-AI rivalry: multiplies the per-think chance to weigh a war
    opportunityChance: 0.2, // per think: chance to look for a weakened neighbor to pounce on
    opportunityScore: 0.6, // how distracted/weak a neighbor must be to tempt an opportunist
    maxAttackers: 2, // a country already fighting this many enemies is left alone (no dogpiles)
    warGapTicks: 60, // at most one new AI war per this many ticks, so they never all attack at once
    deterSilo: 0.15, // each enemy silo makes it count this much stronger in war decisions
    deterSam: 0.08, // ...and each enemy SAM site
    ownSiloEdge: 0.05, // our own silos offset deterrence a little
    overstretched: 1.2, // combined enemies this many times stronger: sue for peace on one front
    peaceMinTicks: 600, // an AI war lasts at least this long before it seeks a separate peace
    exhaustedAt: 40, // bombardment exhaustion at which an AI sues for peace...
    exhaustedPeaceTicks: 300, // ...once the war has lasted this long (30s)
    exhaustedPeaceChance: 0.25, // per think, while exhausted
    truceTicks: 900, // after a negotiated AI peace, neither side re-declares for this long (90s)
    targetPlayer: true, // the AI may declare war on the player like on any rival
    playerGraceTicks: 600, // ...but not during the first minute of play
    pressChance: 0.5, // per think while at war: chance to (re)launch an offensive against a bordering enemy
    pressShare: 0.35, // share of reserve sent by a press/counter-attack
    pressRefill: 0.25, // an existing offensive weaker than this share of reserve gets reinforced
    playerFocus: 0.5, // bias toward pressing the player when fighting several enemies
    napRatio: 2, // peaceful neighbors within this strength ratio may sign a non-aggression pact
    wearinessCut: 0.75, // full exhaustion cuts the war-weariness grace period by this share
  },


  // --- Fronts and wave advance (spec 1) ---
  slowSpeed: 0.45, // fraction of front width captured per tick between 1:1 and 2:1
  breakthroughSpeed: 4, // spearhead speed multiplier above 2:1
  pulseTicks: 30, // how long a breakthrough front pulses (3s)

  // --- Strength, attrition, terrain (spec 2) ---
  reserveShare: 0.2, // defender troops held back, sent to the most threatened front
  advanceTroopLead: 1000, // an army this many troops ahead never stalls
  stallRatio: 0.85, // under this ratio a front stalls
  breakthroughRatio: 2, // at or above this ratio a front breaks through
  attritionPerTick: 0.0008, // fraction of offensive troops lost per stalled tick
  neutralDef: 1, // defender strength of unowned land
  riverDefBonus: 2, // defender strength multiplier on fords and river banks
  retreatRatio: 0.5, // AI abandons a front below this ratio
  aiRetreatTicks: 80, // ...after holding it this long
  biggerArmyWinChance: 0.95, // chance the bigger army wins each assault roll
  landSizeBonus: 0.2, // max win-chance shift from country size difference
  warShare: 0.3, // share of a war front's border taken per tick (open land uses 35%)
  warBreakShare: 0.55, // ...during a breakthrough pulse
  warCostMult: 1.25, // extra troop cost of taking defended enemy land

  // --- Culture rebellions: restless minorities revolt and break away ---
  cultureUnrestPerTick: 0.08, // unrest gained per sweep visit by a minority cell
  cultureRivalMult: 2.5, // extra unrest when a culture is held by a rival ruler
  cultureRevoltAt: 100, // unrest that makes a cell rebel-ready
  cultureRevoltEvery: 25, // ticks between revolt checks
  cultureRevoltMinCells: 8, // smallest connected region that can break away

  cityGarrison: 12000, // fixed city garrison: never grows, never shrinks
  citySurrenderLoss: 2500, // garrison losses that trigger a surrender roll
  citySurrenderChance: 0.4, // chance a city surrenders at each 5k lost
  citySiegeLossRate: 0.15, // share of attacking strength inflicted on the garrison per tick
  collapseLandShare: 1, // no automatic collapse: countries fight to the last cell
  collapseMinShare: 0.02, // ...if they ever held at least this share of the map
  collapseMinCells: 150,
  collapseQuietTicks: 50, // ...and nobody has taken any of their land for this long
  flowSurgeMin: 0.35, // Flow momentum swings: fronts are sometimes fast, sometimes slow
  flowSurgeMax: 2,
  flowSurgeStep: 0.12,

  // --- Land bridges ---
  mapScale: parseMapScale(readStored("landgrab.mapScale"), readStored("landgrab.mapDetail")), // map size: 1x-20x the standard base cell area; see mapSize.ts
  bridgeMaxGap: 500, // widest water a bridge may cross (cells)
  bridgeMaxKm: 600, // nearby coastal/island crossings, never transoceanic spans
  bridgeWidth: 2,
  beachheadSize: 5, // Dot-boat arrivals only; division ferries capture one cell.
  extraBridges: 0, // shortest non-tree crossings added on top of the minimum spanning tree
  bridgesPerPair: 3,
  bridgesPerLandmass: 6,
  bridgeCaptureBonus: 2.0,
  bridgeDecaySeconds: 5,

  capitalDefenseMult: 2.5, // fortified urban defense
  capitalStartRadius: 4,
  capitalGarrison: 20, // minimum local city defense, independent of field-army size
  capitalSiegeTicks: 8, // sustained successful attacks before a city can fall
  capitalRecruitmentMult: 0.45, // recruitment while the original capital is occupied
  capitalExpansionMult: 0.55, // advance speed while the capital is occupied
  capitalReliefEvery: 15, // ticks between reserve deployments to relieve/retake a city
  importantCityStrength: 0.5, // secondary cities receive half of each capital effect

  // --- Crossing oceans (spec 6) ---
  shipTicksPerCell: 2, // overland columns move one cell every N ticks
  shipSpeedSea: 3.25, // ocean cells per simulation tick, fractional progress retained
  maxEventCards: 6, // queued pop-up cards kept at once (older ones drop; the ticker keeps every message)
  columnSpeedNeutral: 0.75, // overland columns move at this speed inside countries without transit access
  aiOverseasClaimed: 0.85, // AI ships overseas once this share of its home landmass is claimed
  aiInvadeShare: 0.35, // troops an AI commits to an overseas attack

  // --- War weariness: countries tire of long wars and make peace ---
  godWarMinTicks: 600, // god-forced wars last at least 1 minute
  warWearinessTicks: 1800, // grace period before a war can end in peace (3 min)
  dormantWarTicks: 300, // AI-only wars with no border, army, fleet or combat end in white peace (~10 months)
  aiWarChance: 0.05, // per AI think (~1/s): chance a peaceful country starts a war
  peaceChancePerTick: 0.006, // per-tick chance an AI withdraws from a long war

  // --- Offensives ---
  focusRadius: 9, // half-width of a narrow spearhead front (cells)
  maxReserve: 0.4, // player reserve slider cap
  minOffensiveTroops: 1,

  // --- Strategic goods and the dollar market (all combat modes) ---
  goods: {
    basePrice: { arms: 4, fuel: 3, steel: 5 },
    startPerCell: { arms: 0.15, fuel: 0.12, steel: 0.2 },
    armsShortage: 0.5, fuelShortage: 0.5,
    fortSteel: 10, fortDollars: 20,
    citySteel: 50, cityDollars: 100,
    siloSteel: 30, siloDollars: 80,
    samSteel: 25, samDollars: 60,
  },

  // --- Dollar treasury (Flow combat also allocates dollars directly to fronts) ---
  treasury: {
    landIncome: 0.02, cityIncome: 20, portIncome: 0.02, // per second
    cityBonusPer: 0.06, cityBonusMaxCities: 20,
    capBase: 300, capPerCell: 3, capPerCity: 500,
    startBase: 100, startPerCell: 0.5,
    fatigueRise: 1, fatigueFall: 2, fatigueZeroSeconds: 480, // war drag reaches 0 after 8 min
    aiBaseShare: 0.2, aiAggressionShare: 0.5, aiTopUpSeconds: 5,
    defenseShare: 0.3, defenseRefillBelow: 0.1, allyShare: 0.1,
    fundFactorMin: 0.4, fundFactorMax: 2, momentum: 1.5,
    neutralCost: 0.8, flipBaseCost: 2, flipDefenseCost: 0.5, flipCostCap: 20, defenseDrain: 0.6,
    cityBlock: 5, cityFlipMult: 0.33, cityLoot: 0.05, capitalLoot: 0.15,
    solvencyBase: 50, solvencyPerCell: 0.2,
    crumbleDefense: 0.3, crumbleShare: 0.005, capitulateSolvency: 0.25, capitulateSeconds: 30,
    aiMinWarTreasury: 150, peaceSolvency: 1.5,
    allocPresets: [10, 25, 50, 100],
  },
};
