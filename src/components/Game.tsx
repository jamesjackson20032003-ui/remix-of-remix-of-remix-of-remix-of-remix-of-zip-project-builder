import { TimelapseRecorder, replaySnapshot } from "@/game/timelapse";
import { DayClock } from "@/game/dayClock";
import { BIOME_NAMES, formatPopulation, formatTroops } from "@/game/demographics";
import { splitDivision } from "@/game/tokens";
import { setChaosMode } from "@/game/chaos";
import { setUnitDensity, type UnitDensity } from "@/game/unitDensity";
import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ATLANTIC, FREEPLAY_SCENARIOS, SCENARIOS, type Scenario } from "@/game/scenarios";
import { AUTOSAVE_MS, MAX_SAVES, deleteSave, listSaves, newId, type SaveMeta } from "@/game/saveStore";
import { loadGame, saveGame, type ResumedGame } from "@/game/saveGame";
import { SavedGames } from "@/components/SavedGames";
import type { CustomMapData } from "@/game/customMap";
import { DiplomacyModal } from "./DiplomacyModal";
import { MarketModal } from "./MarketModal";
import { PeaceConference } from "./PeaceConference";
import { factionFlag, factionLeaderMap, factionOf, unifiedLabelInput } from "@/game/factions";
import { labelsFromGrid } from "@/game/gridAnalysis";
import { CustomizePanel } from "./CustomizePanel";
import { LeadersPanel } from "./LeadersPanel";
import { StirnerOffer } from "./StirnerOffer";
import { leaderHits } from "@/game/leaderOverlay";
import { leaderLabel, orderLeader } from "@/game/leaders";
import { CountryFlag } from "./CountryFlag";
import { countryFlag } from "@/game/flags";
import { dirtyTiles } from "@/game/topography";
import { GlMap, paletteFor, relationsFor, staticLayer, U_ALLIES, U_ARCHIVAL, U_BLOCS, U_CULTURES, U_DEBUG, U_FLAT, U_NO_BORDERS, U_MERGE, U_NO_RELIEF, U_NO_SHORE, type GlMapStyle } from "@/game/glMap";
import { attachSimWorker } from "@/game/simWorkerClient";
import { attachSoloSimulation, type SoloSimulation } from "@/game/soloWorkerClient";
import { FrameStats, clampView, labelCanvasDpr, maxZoom, rectContains, visibleCells, type CellRect } from "@/game/viewport";
import { FpsMeter } from "./FpsMeter";
import { DisplaySettingsPanel } from "./DisplaySettingsPanel";
import { PERF_PROFILES, loadPerfTier, savePerfTier, simBudgetFor, workBudgetFor, ticksFor, suggestedPerfTier, lowerTier, SlowFrameWatch, type PerfTier } from "@/game/performance";
import { FULL_DISPLAY, loadDisplaySettings, saveDisplaySettings, type DisplaySettings, type MapLayers } from "@/game/displaySettings";
import { switchCountry } from "@/game/switchCountry";
import { EventNotifications } from "./EventNotifications";
import { useEventDismiss } from "./useEventDismiss";
import { showsAsCard, type GameEvent } from "@/game/events";
import { Button } from "@/components/ui/button";
import { TUTORIAL } from "@/game/tutorialScenario";
import { explanationPause, SETTINGS_LESSONS, type Lesson, type TutorialSignals } from "@/game/tutorial";
import { TutorialTracker } from "./TutorialTracker";
import { DevConsole } from "./DevConsole";
import { ToolsPanel } from "./ToolsPanel";
import { readToolsUnlock, validToolsCode, writeToolsUnlock } from "@/game/toolsAccess";
import type { DevEffects } from "@/game/devCommands";
const TimelapseModal = lazy(() => import("./TimelapseModal").then(m => ({ default: m.TimelapseModal })));
const TutorialGuide = lazy(() => import("./TutorialGuide").then((m) => ({ default: m.TutorialGuide })));
const ToolsGuide = lazy(() => import("./ToolsGuide").then((m) => ({ default: m.ToolsGuide })));
const Multiplayer = lazy(() => import("./Multiplayer").then(m => ({ default: m.Multiplayer })));
import { Switch } from "@/components/ui/switch";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { MapSizeControl } from "@/components/MapSizeControl";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import type { OnlineSession } from "@/multiplayer/session";
import { buildForts, foundTown } from "@/game/warfare";
import { AIR, airportsOf, buildAirport, setAirPatrol } from "@/game/air";
import { buildSam, buildSilo, launchBlock, launchMissile, launchNuke, launchVoidNuke, voidBlock, nukeBlock, setAutoMissiles } from "@/game/missiles";
import { Crown, Eye, Flame, Pause, Layers, Menu, Map as MapIcon, Coins, Play, RotateCcw, Sparkles, X, PenTool, BookOpen, GraduationCap, Users, Terminal, Globe2, Save, Dices } from "lucide-react";

// The studio is large (editor, flag creator, symbol library): loaded only when opened.
const WalkWorld = lazy(() => import("./WalkWorld").then((m) => ({ default: m.WalkWorld })));
const GlobeView = lazy(() => import("./GlobeView").then((m) => ({ default: m.GlobeView })));
import type { GlobeApi } from "./GlobeView";
const RandomizerModal = lazy(() => import("./RandomizerModal").then((m) => ({ default: m.RandomizerModal })));
const MapStudio = lazy(() => import("./studio/MapStudio").then((m) => ({ default: m.MapStudio })));
import { CONFIG } from "@/game/config";
import { constructionBlock } from "@/game/goods";
import { flowStep, flowStepsPerSecond, type CombatMode, type FlowPace } from "@/game/flow";
import { attackFund, defenseFund, incomeBreakdown, isCrumbling, solvency, buildBank } from "@/game/treasury";
import { godIncite, godSuppress, godRevolt } from "@/game/cultures";
import { godPaint, godAnnex, godTroops, godCoins, godFortify, godSmite, godPlague, godWorldWar, godWorldPeace } from "@/game/god";
import { LAND, generateTerrain } from "@/game/terrain";
import {
  capOf,
  isAtWar,
  setCombatMode,
  computeLabels,
  createGame,
  currentAlliances,
  currentWars,
  godAlly,
  godBreak,
  godPeace,
  godWar,
  playerExpand,
  playerTap,
  reinforceOffensive,
  setOrder,
  selectOwnFront,
  setReserve,
  tickPhases,
  tick,
  warmSeaRoutes,
  withdrawOffensive,
  TICKS_PER_SEC,
  type GameState,
  spectate,
} from "@/game/state";
import {
  buildBase,
  compose,
  drawLabels,
  drawOverlay,
  frontsAgainst,
  prunePendingOrders,
  PALETTES,
  riverPaint,
  armyLabels,
  type OverlayUI,
  stepLabels,
  type LiveLabel,
  type MapStyle,
  type Theme,
  type View,
} from "@/game/render";

interface Snap {
  phase: GameState["phase"];
  troops: number;
  population: number;
  losses: number;
  civilianLosses: number;
  worldMilitary: number;
  worldCivilian: number;
  biome: string;
  cap: number;
  landPct: number;
  rank: number;
  alive: number;
  top: { id: number; name: string; color: string; pct: number; me: boolean }[];
  status: string;
  flow: boolean;
  coins: number;
  income: number;
  incomeParts: { name: string; value: number }[];
  cityBonus: number;
  drag: number;
  fatigue: number;
  crumbling: boolean;
  wars: { foe: string; attack: number; defense: number; foeAttack: number; foeDefense: number }[];
  goods: { good: "arms" | "fuel" | "steel"; stock: number; price: number }[];
}

/** Per-frame simulation budgets (ms): game-day phases, then the continuous Flow fronts. */
const rgb = (c: [number, number, number]) => `rgb(${c[0]},${c[1]},${c[2]})`;

export function Game() {
  const [fortLvl, setFortLvl] = useState(0);
  const [sTab, setSTab] = useState<"game" | "map" | "military" | "advanced">("map");
  const [sQuery, setSQuery] = useState("");
  useEffect(() => { const t = localStorage.getItem("settingsTab"); if (t === "game" || t === "map" || t === "military" || t === "advanced") setSTab(t); }, []);
  const [multiplayer, setMultiplayer] = useState(false);
  const multiplayerRef = useRef(multiplayer);
  multiplayerRef.current = multiplayer;
  // Online match: the shared world comes from the host and every order goes out as a message.
  const [online, setOnline] = useState<OnlineSession | null>(null);
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const [onlineKey, setOnlineKey] = useState(0);
  /** The local player's country: slot 0 alone, the assigned country online. */
  const ME = online?.me ?? 0;
  const meRef = useRef(ME);
  meRef.current = ME;
  const handleSession = useCallback((session: OnlineSession | null) => {
    setOnline(session);
    if (!session) return;
    if (gameRef.current !== session.world) {
      gameRef.current = session.world;
      setTitleOpen(false); setMenuOpen(false); setMapOpen(false); setDiplomacy(null); setConference(null); setSelected(null); setGod(false); setAiming(false);
      setGlobe(session.world.globeView ? "globe" : null);
      setMsg("Online match — tap a country to talk, trade or attack"); setLoading(null); setOnlineKey((k) => k + 1);
    }
  }, []);
  useEffect(() => { if (new URLSearchParams(window.location.search).has("room")) setMultiplayer(true); }, []);
  const [scenario, setScenario] = useState<Scenario>(ATLANTIC);
  const [studio, setStudio] = useState<{ map?: CustomMapData } | null>(null);
  const [myMaps, setMyMaps] = useState<CustomMapData[]>([]);
  const [mapTab, setMapTab] = useState<"new" | "saved" | "recent">("new");
  const [randomOpen, setRandomOpen] = useState(false);
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  const [saveBusy, setSaveBusy] = useState<string | null>(null);
  const playIdRef = useRef("");
  const resumeRef = useRef<ResumedGame | null>(null);
  const savedMark = useRef("");
  const savingRef = useRef(false);
  const [hudMin, setHudMin] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuTab, setMenuTab] = useState<"game" | "display" | "guide" | "tools">("game");
  const [toolsUnlocked, setToolsUnlocked] = useState(false);
  const [toolsUnlockOpen, setToolsUnlockOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [toolsInitial, setToolsInitial] = useState("/");
  const [toolsCode, setToolsCode] = useState("");
  const [toolsError, setToolsError] = useState("");
  const toolsClicks = useRef({ count: 0, since: 0 });
  useEffect(() => { setToolsUnlocked(readToolsUnlock()); }, []);
  const clickToolsTitle = () => {
    if (toolsUnlocked) return;
    const now = Date.now(), clicks = toolsClicks.current;
    if (now - clicks.since > 5000) { clicks.count = 0; clicks.since = now; }
    clicks.count++;
    if (clicks.count >= 10) { clicks.count = 0; setToolsCode(""); setToolsError(""); setToolsUnlockOpen(true); }
  };
  const unlockTools = () => {
    if (!validToolsCode(toolsCode)) { setToolsError("That Tools code did not match. Try again."); return; }
    writeToolsUnlock(); setToolsUnlocked(true); setToolsUnlockOpen(false); setToolsCode(""); setToolsInitial("/"); setToolsOpen(true); toast("Tools unlocked for this tab");
  };
  const openTools = (initial = "/") => { setMenuOpen(false); setToolsInitial(initial); setToolsOpen(true); };
  const applyDevEffects = (fx: DevEffects) => {
    if (fx.god !== undefined) setGod(fx.god);
    if (fx.speed !== undefined) setSpeed(fx.speed);
    if (fx.chaos !== undefined) setChaos(fx.chaos);
    if (fx.debug !== undefined) setDebug(fx.debug);
    if (fx.fps) setShowFps((v) => !v);
    if (fx.walk) enterWalk.current();
    if (fx.focus !== undefined) focusCountry(fx.focus);
    if (fx.refresh) { bridgeRepaint.current = true; customizationRevision.current++; }
  };
  const [replayOpen, setReplayOpen] = useState(false);
  const recordingRef = useRef<TimelapseRecorder | null>(null);
  const [titleOpen, setTitleOpen] = useState(true);
  const [guideChapter, setGuideChapter] = useState<string | null>(null);
  const [toolsGuideOpen, setToolsGuideOpen] = useState(false);
  const [tutorialVisible, setTutorialVisible] = useState(true);
  const [settingsTutorial, setSettingsTutorial] = useState(false);
  const [trainingTarget, setTrainingTarget] = useState<Lesson["target"]>(undefined);
  const trainingSignals = useRef<TutorialSignals>({ camera: false, court: false, settings: false, paused: false, built: false });
  const initialTrainingView = useRef<View | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  const [customOpen, setCustomOpen] = useState(false);
  const [leadersOpen, setLeadersOpen] = useState(false);
  const [marketOpen, setMarketOpen] = useState(false);
  const [walk, setWalk] = useState<{ x: number; y: number } | null>(null);
  const walkResume = useRef(false);
  const [globe, setGlobe] = useState<"globe" | null>(null);
  // While the globe is up it draws units and names itself and feeds taps to the normal tap handler.
  const globeOn = useRef(false);
  globeOn.current = !!globe;
  const globeApi = useRef<GlobeApi | null>(null);
  const [defeatChoosing, setDefeatChoosing] = useState(false);
  const [defeatCountry, setDefeatCountry] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const pauseState = useRef(paused);
  pauseState.current = paused;
  const trainingPause = useRef<boolean | null>(null);
  const enterWalk = useRef(() => {});
  enterWalk.current = () => { const el = overlayRef.current, v = viewRef.current; if (!el || !gameRef.current || !terrainRef.current) return; const r = el.getBoundingClientRect(); setMenuOpen(false); setToolsOpen(false); walkResume.current = pauseState.current; setPaused(false); setWalk({ x: (r.width / 2 - v.ox) / v.scale, y: (r.height / 2 - v.oy) / v.scale }); };
  const walkingRef = useRef(false); walkingRef.current = !!walk;
  const explainTraining = useCallback((value: boolean) => {
    const next = explanationPause(pauseState.current, trainingPause.current, value);
    trainingPause.current = next.previous;
    // Mirror immediately: cleanup and next lesson entry run before React rerenders.
    pauseState.current = next.paused;
    setPaused(next.paused);
  }, []);
  const targetTraining = useCallback((target: Lesson["target"]) => {
    setTrainingTarget(target);
    if (target === "bottom") setHudMin(false);
  }, []);
  const openTrainingSettings = useCallback(() => { setMenuTab("display"); setMenuOpen(true); }, []);
  const splitUnitRef = useRef<number | null>(null);
  const pendingSplitRef = useRef<number[]>([]);
  const pausedRef = useRef(false);
  useEffect(() => { pausedRef.current = paused || replayOpen || marketOpen || (menuOpen && menuTab !== "tools") || customOpen || !!studio || (multiplayer && !onlineRef.current) || guideChapter !== null || toolsGuideOpen || titleOpen || toolsUnlockOpen; }, [titleOpen, paused, replayOpen, marketOpen, menuOpen, menuTab, customOpen, studio, multiplayer, guideChapter, toolsGuideOpen, toolsUnlockOpen]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target;
      const typing = target instanceof HTMLElement && (target.isContentEditable || !!target.closest("input, textarea, select"));
      if (!walk && toolsUnlocked && !typing && !toolsUnlockOpen && !studio && !replayOpen && guideChapter === null && !toolsGuideOpen && (!multiplayerRef.current || onlineRef.current)) {
        if (e.key === "/" || e.key.toLowerCase() === "t") { e.preventDefault(); openTools(e.key === "/" ? "/" : ""); return; }
      }
      if (e.key === "Escape" && toolsOpen) { e.preventDefault(); setToolsOpen(false); return; }
      if (walk || studio || replayOpen || (multiplayerRef.current && !onlineRef.current) || guideChapter !== null || toolsGuideOpen || typing) return;
      if (e.key === "Escape") { if (leadersOpen) return; if (customOpen) setCustomOpen(false); else { setMenuTab("game"); setMenuOpen((v) => !v); } }
      else if (e.key === "p" || e.key === " ") { e.preventDefault(); setPaused((v) => !v); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [walk, customOpen, studio, leadersOpen, guideChapter, toolsGuideOpen, replayOpen, toolsUnlocked, toolsOpen, toolsUnlockOpen]);
  const [mapOpen, setMapOpen] = useState(false);
  useEffect(() => {
    if (!mapOpen) return;
    let live = true;
    import("@/game/customMapStore").then((m) => m.listMaps()).then((list) => { if (live) setMyMaps(list); }).catch(() => undefined);
    return () => { live = false; };
  }, [mapOpen]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<GameState | null>(null);
  const soloRef = useRef<SoloSimulation | null>(null);
  const viewRef = useRef<View>({ scale: 1, ox: 0, oy: 0 });
  const fitRef = useRef(1);
  const readTrainingGame = useCallback(() => gameRef.current, []);
  const readTrainingSignals = useCallback(() => {
    const initial = initialTrainingView.current;
    const view = viewRef.current;
    if (initial && (Math.abs(view.scale - initial.scale) > 0.01 || Math.abs(view.ox - initial.ox) > 4 || Math.abs(view.oy - initial.oy) > 4)) trainingSignals.current.camera = true;
    return trainingSignals.current;
  }, []);
  const [loading, setLoading] = useState<string | null>("Loading");
  const [snap, setSnap] = useState<Snap | null>(null);
  const [pct, setPct] = useState(25);
  const [theme, setTheme] = useState<Theme>("dark");
  const [mapStyle, setMapStyle] = useState<MapStyle>("national");
  const [msg, setMsg] = useState("Tap open land to choose your spawn");
  const [gameKey, setGameKey] = useState(0);
  const [reserve, setReserveUI] = useState(20);
  const [incomeOpen, setIncomeOpen] = useState(false);
  const [mode, setMode] = useState<"attack" | "sea">("attack");
  const [selected, setSelected] = useState<number | null>(null);
  const [debug, setDebug] = useState(false);
  const [showFps, setShowFps] = useState(false);
  const statsRef = useRef(new FrameStats());
  useEffect(() => {
    const probe = window as unknown as { __frameStats?: FrameStats; __soloActive?: () => boolean };
    probe.__frameStats = statsRef.current;
    if (import.meta.env.DEV) probe.__soloActive = () => !!soloRef.current;
  }, []);
  // Map display layers (menu → Display), saved between visits; read after hydration.
  const [display, setDisplay] = useState<DisplaySettings>(FULL_DISPLAY);
  const displayLoaded = useRef(false);
  useEffect(() => { setDisplay(loadDisplaySettings()); displayLoaded.current = true; }, []);
  useEffect(() => { if (displayLoaded.current) saveDisplaySettings(display); }, [display]);
  const displayRef = useRef(display);
  displayRef.current = display;
  const [tutorialAsk, setTutorialAsk] = useState(false);
  const [perfTier, setPerfTier] = useState<PerfTier>("high");
  const [perfAsk, setPerfAsk] = useState(false);
  const perfRef = useRef(PERF_PROFILES.high);
  perfRef.current = PERF_PROFILES[perfTier];
  useEffect(() => { const t = loadPerfTier(); if (t) setPerfTier(t); else { const nav = navigator as Navigator & { deviceMemory?: number }; setPerfTier(suggestedPerfTier(window.devicePixelRatio || 1, matchMedia("(pointer: coarse)").matches, nav.hardwareConcurrency || 8, nav.deviceMemory ?? 8)); setPerfAsk(true); } if (!localStorage.getItem("landgrab_tutorial_seen")) setTutorialAsk(true); }, []);
  const perfTierRef = useRef<PerfTier>("high");
  perfTierRef.current = perfTier;
  const autoPerf = useRef({ dropped: false, off: true });
  // Automatic quality drops are off by default: the chosen tier stays until the user changes it.
  const autoLower = useRef<() => void>(() => {});
  autoLower.current = () => {
    const t = lowerTier(perfTierRef.current);
    if (!t || autoPerf.current.off) return;
    autoPerf.current.dropped = true; perfTierRef.current = t; perfRef.current = PERF_PROFILES[t];
    setPerfTier(t); setDisplay({ ...PERF_PROFILES[t].display }); setMsg("Running slowly — switched to smoother graphics"); window.dispatchEvent(new Event("resize"));
  };
  const choosePerf = (t: PerfTier) => { if (autoPerf.current.dropped) autoPerf.current.off = true; perfRef.current = PERF_PROFILES[t]; savePerfTier(t); setPerfTier(t); setPerfAsk(false); setDisplay({ ...PERF_PROFILES[t].display }); window.dispatchEvent(new Event("resize")); };
  const closeAsk = () => { localStorage.setItem("landgrab_tutorial_seen", "1"); setTutorialAsk(false); };
  useEffect(() => {
    if (scenario.id !== "tutorial" && !settingsTutorial) return;
    if (paused) trainingSignals.current.paused = true;
    if (leadersOpen) trainingSignals.current.court = true;
    if (menuOpen && menuTab === "display") trainingSignals.current.settings = true;
  }, [paused, leadersOpen, menuOpen, menuTab, scenario.id, settingsTutorial]);
  const [aiming, setAiming] = useState<false | "single" | "nuke" | "void">(false);
  const [autoMissiles, setAutoMissilesUi] = useState(false);
  const aimRef = useRef<false | "single" | "nuke" | "void">(false);
  const [patrolPick, setPatrolPick] = useState(false);
  const patrolRef = useRef(false);
  const [airportPick, setAirportPick] = useState(false);
  const airportRef = useRef(false);
  const [hover, setHover] = useState<{ x: number; y: number; label: string; color: string } | null>(null);
  const [god, setGod] = useState(false);
  const [godWarSecs, setGodWarSecs] = useState(60);
  useEffect(() => { CONFIG.godWarMinTicks = godWarSecs * CONFIG.ticksPerSec; }, [godWarSecs]);
  const reportAction = useCallback((m: string) => { setMsg(m);  }, []);
  const [godA, setGodA] = useState<number | null>(null);
  const [godB, setGodB] = useState<number | null>(null);
  const godRef = useRef(god);
  godRef.current = god;
  const [godTab, setGodTab] = useState<"war" | "land" | "power" | "army">("war");
  const [godTool, setGodTool] = useState<"pick" | "paint" | "smite" | "plague">("pick");
  const [godBrush, setGodBrush] = useState(3);
  const [godMin, setGodMin] = useState(false);
  const godToolRef = useRef({ tool: godTool, brush: godBrush, a: godA });
  godToolRef.current = { tool: godTool, brush: godBrush, a: godA };
  const godPickRef = useRef<(id: number) => void>(() => {});
  godPickRef.current = (id: number) => {
    if (godA === null || (godA !== null && godB !== null)) { setGodA(id); setGodB(null); }
    else if (id !== godA) setGodB(id);
  };
  useEffect(() => {
    if (gameRef.current && !onlineRef.current) { gameRef.current.godMode = god;  }
  }, [god, loading]);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const uiRef = useRef<OverlayUI>({ route: null, port: -1, selected: null });
  uiRef.current.selected = selected;
  uiRef.current.layers = display;
  useEffect(() => {
    const g = gameRef.current;
    if (onlineRef.current) { onlineRef.current.send({ type: "reserve", value: reserve / 100 }); return; }
    if (g) { setReserve(g, reserve / 100);  }
  }, [reserve, loading]);
  useEffect(() => {
    if (gameRef.current) { gameRef.current.debug = debug;  }
  }, [debug, loading]);
  const [combat, setCombat] = useState<CombatMode>("tokens");
  const [pace, setPace] = useState<FlowPace>("Steady");
  const [speed, setSpeed] = useState(1);
  const timingRef = useRef({ pace, speed });
  timingRef.current = { pace, speed };
  // The country is frozen when the dialog opens, so a border cell changing hands cannot swap it.
  const [diplomacy, setDiplomacy] = useState<{ cell: number; target: number } | null>(null);
  const [conference, setConference] = useState<number | null>(null);
  useEffect(() => { if (diplomacy) trainingSignals.current.diplomacy = true; }, [diplomacy]);
  const [eventQueue, setEventQueue] = useState<GameEvent[]>([]);
  const lastEvent = useRef(0);
  const dismissEvent = useCallback(() => setEventQueue((queue) => queue.slice(1)), []);
  useEventDismiss(eventQueue[0]?.id, dismissEvent);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const g = gameRef.current;
      if (!g) return;
      const fresh = g.events.filter((e) => e.id > lastEvent.current);
      if (fresh.length) {
        lastEvent.current = fresh[fresh.length - 1].id;
        // Only player-relevant events become cards; the rest already sit in the bottom ticker.
        // In online play, skip expired events from before a keyframe catch-up so cards stay in sync.
        const cards = fresh.filter((e) => showsAsCard(g, e) && (!onlineRef.current || g.tick - e.tick <= 15));
        if (cards.length) setEventQueue((queue) => [...queue, ...cards].slice(-CONFIG.maxEventCards));
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => { if (gameRef.current && !onlineRef.current) { setCombatMode(gameRef.current, combat);  } setSelected(null); }, [combat, loading]);
  useEffect(() => { if (gameRef.current && !onlineRef.current) { gameRef.current.flow.aggression = Math.max(0.3, pct / 100);  } }, [pct, loading]);
  const [cultures, setCultures] = useState(true);
  const [chaos, setChaos] = useState(false);
  const [density, setDensity] = useState<UnitDensity>("standard");
  useEffect(() => { setUnitDensity(density); }, [density]);
  useEffect(() => {
    if (gameRef.current && !onlineRef.current) { setChaosMode(gameRef.current, chaos);  }
  }, [chaos, loading]);
  const [bridgesOn, setBridgesOn] = useState(false);
  const bridgeRepaint = useRef(false);
  const customizationRevision = useRef(0);
  const [showBridges, setShowBridges] = useState<"off" | "faint" | "full">("full");
  useEffect(() => { if (gameRef.current) { gameRef.current.showBridges = showBridges; gameRef.current.flow.revision++; bridgeRepaint.current = true;  } }, [showBridges, loading]);
  useEffect(() => {
    if (gameRef.current && !onlineRef.current) { gameRef.current.culturesOn = cultures;  }
  }, [cultures, loading]);
  useEffect(() => {
    try { if (localStorage.getItem("landgrab:cultures") === "0") setCultures(false); } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    try { localStorage.setItem("landgrab:cultures", cultures ? "1" : "0"); } catch { /* ignore */ }
  }, [cultures]);
  const pctRef = useRef(pct);
  pctRef.current = pct;
  const themeRef = useRef(theme);
  const mapStyleRef = useRef(mapStyle);
  const terrainRef = useRef<Awaited<ReturnType<typeof generateTerrain>> | null>(null);

  // theme from system
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    setTheme(mq.matches ? "light" : "dark");
  }, []);
  useEffect(() => {
    themeRef.current = theme;
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);
  useEffect(() => {
    mapStyleRef.current = mapStyle;
  }, [mapStyle]);

  // load terrain once, create game per gameKey
  useEffect(() => {
    let cancelled = false;
    setCustomOpen(false);
    (async () => {
      const resume = resumeRef.current;
      if (resume) {
        // A saved world carries its own terrain and rules; adopt it as the live game.
        await Promise.resolve();
        if (cancelled || onlineRef.current) return;
        terrainRef.current = resume.game.t;
        gameRef.current = resume.game;
        playIdRef.current = resume.meta.playId;
        savedMark.current = "";
        setCombat(resume.game.combatMode); setChaos(!!resume.game.chaosMode); setCultures(resume.game.culturesOn);
        lastEvent.current = resume.game.nextEventId - 1; setEventQueue([]); setDiplomacy(null); setConference(null);
        setMsg("Game resumed"); toast("Game resumed");
        setLoading(null);
        return;
      }
      const terrain = await generateTerrain(scenario, (m) => !cancelled && setLoading(m), bridgesOn);
      if (cancelled || onlineRef.current) return;
      playIdRef.current = newId();
      terrainRef.current = terrain;
      gameRef.current = createGame(terrain, scenario);
      lastEvent.current = 0; setEventQueue([]); setDiplomacy(null); setConference(null);
      setMsg((scenario.map.source && !scenario.freeplay) || scenario.custom ? "Tap a country to choose it" : "Tap open land to choose your spawn");
      setLoading(null);
    })().catch((error) => { if (!cancelled) setLoading(`Map unavailable: ${error instanceof Error ? error.message : "Please try again"}`); });
    return () => {
      cancelled = true;
    };
  }, [scenario, gameKey, bridgesOn]);

  const fit = useCallback(() => {
    const wrap = wrapRef.current;
    const g = gameRef.current;
    if (!wrap || !g) return;
    const W = wrap.clientWidth,
      H = wrap.clientHeight;
    // Zoom-out limit stays "whole map visible"; the camera starts filling the screen (no letterboxing).
    fitRef.current = Math.min(W / g.t.w, H / g.t.h);
    const sc = g.sc.id === "tutorial" ? fitRef.current : Math.max(W / g.t.w, H / g.t.h);
    viewRef.current = { scale: sc, ox: (W - g.t.w * sc) / 2, oy: (H - g.t.h * sc) / 2 };
    initialTrainingView.current = { ...viewRef.current };
  }, []);

  // main loops
  useEffect(() => {
    if (loading) return;
    const g = gameRef.current;
    const wrap = wrapRef.current;
    const map = mapRef.current;
    const lab = labelRef.current;
    const ov = overlayRef.current;
    if (!g || !wrap || !map || !lab || !ov) return;
    if (!g.empires[0]) {
      setLoading("Map unavailable: This map has no countries. Choose another map.");
      return;
    }
    // GPU renderer when available: a shader colours territories straight from the 16-bit
    // ownership grid, so the CPU never composes map pixels. Without WebGL2, compose()
    // fills an off-screen 2D canvas that is blitted as before.
    const glm = GlMap.create(map, g.t.w, g.t.h);
    let small: HTMLCanvasElement | null = null, sctx: CanvasRenderingContext2D | null = null, img: ImageData | null = null;
    if (!glm) {
      small = document.createElement("canvas");
      small.width = g.t.w;
      small.height = g.t.h;
      sctx = small.getContext("2d");
      if (!sctx) return;
      img = sctx.createImageData(g.t.w, g.t.h);
    }
    const push = (x: number, y: number, w: number, h: number) => { sctx!.putImageData(img!, 0, 0, x, y, w, h); };
    const rivers = riverPaint(g.t);
    if (glm) glm.setStatic(staticLayer(g.t, rivers));
    warmSeaRoutes(g.t);
    const glStyle = (th: Theme, style: MapStyle, ly: MapLayers): GlMapStyle => ({
      flags: (ly.borders ? 0 : U_NO_BORDERS) | (ly.terrainTint ? 0 : U_FLAT) | (ly.relief ? 0 : U_NO_RELIEF) | (ly.shores ? 0 : U_NO_SHORE) | (style === "political1939" && g.t.initialOwner ? U_ARCHIVAL : 0) | (g.overlord?.size || ly.unifiedAlliances ? U_BLOCS : 0) | (ly.unifiedAlliances ? U_MERGE : 0)
        | 0 | (g.cultures && g.culturesOn && ly.unrest ? U_CULTURES : 0) | (g.debug ? U_DEBUG : 0),
      bridges: g.showBridges === "full" ? 2 : g.showBridges === "off" ? 0 : 1,
      borderK: g.t.initialOwner ? 0.8 : 0.7,
      river: PALETTES[th].river,
    });
    let lastGlStyle = "", lastPalKey = "";
    const recording = new TimelapseRecorder(g, 'fullhd');
    recordingRef.current = recording;
    let lastRgba: Uint8Array | null = null, lastBlocs: Int16Array | null = null;
    const sameArr = (a: ArrayLike<number> | null, b: ArrayLike<number>) => { if (!a || a.length !== b.length) return false; for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false; return true; };
    /** Slow-changing shader layers: ally frontiers, unrest glow and debug supply (whole map when no rect). */
    const refreshGlLayers = (r: CellRect | null, st: GlMapStyle) => {
      if (!glm) return;
      if (st.flags & U_ALLIES) { const rel = relationsFor(g); glm.setRelations(rel.matrix, rel.n); }
      const all = { x0: 0, y0: 0, x1: g.t.w, y1: g.t.h };
      if (g.cultures && (st.flags & U_CULTURES)) glm.uploadUnrest(g.cultures.unrest, CONFIG.cultureRevoltAt, r ?? all);
      if (st.flags & U_DEBUG) glm.uploadSupplied(g.supplied, r ?? all);
    };
    let baseTheme: Theme | null = null;
    let paintedStyle: MapStyle | null = null;
    let paintedLayers = "", labelsHidden = false, labelsFlagsOnly = false, labelsNamesOnly = false;
    let base: Uint8ClampedArray = new Uint8ClampedArray(0);
    const live = new Map<number, LiveLabel>();
    let pendingLabels: ReturnType<typeof computeLabels> | null = null;
    // Full-grid scans (label geometry, city supply) run in a background worker so frames
    // never wait on them; without workers they run here synchronously as before.
    const sim = attachSimWorker(g, (labels) => { pendingLabels = labels; });
    const refreshLabels = () => {
      const inp = displayRef.current.unifiedAlliances ? unifiedLabelInput(g) : null;
      if (!sim || !sim.requestLabels(inp)) pendingLabels = inp ? labelsFromGrid(inp.owner, g.t.w, g.t.h, inp.names) : computeLabels(g);
    };
    refreshLabels();
    let labelsDue = false, lastLabelCompute = performance.now();
    let lastPaintedTick = -1;
    let dpr = 1;

    // Names and flags get their own sharper canvas: it is cheap to fill, unlike the map.
    let labelDpr = 1;
    let lastW = -1, lastH = -1, lastDpr = 0, lastLabelDpr = 0, fitted = false;
    let lastView = "";
    const resize = () => {
      dpr = perfRef.current.renderScale; // ≤1: lower tiers render fewer pixels and CSS stretches them
      const W = wrap.clientWidth,
        H = wrap.clientHeight;
      labelDpr = Math.min(perfRef.current.labelDprCap, labelCanvasDpr(window.devicePixelRatio || 1, W, H));
      // Reassigning canvas.width clears it, so skip no-op resizes (the initial
      // ResizeObserver callback would otherwise wipe the first paint) and
      // force a repaint whenever the size really changed.
      if (W !== lastW || H !== lastH || dpr !== lastDpr || labelDpr !== lastLabelDpr) {
        lastW = W;
        lastH = H;
        lastDpr = dpr;
        lastLabelDpr = labelDpr;
        for (const c of [map, ov]) {
          c.width = Math.max(1, Math.round(W * dpr));
          c.height = Math.max(1, Math.round(H * dpr));
        }
        lab.width = Math.round(W * labelDpr);
        lab.height = Math.round(H * labelDpr);
        // Keep the camera where it was (only the very first size fits the map). The map
        // texture survives a resize, so just redraw it instead of recomposing every cell.
        if (!fitted) { fit(); fitted = true; }
        lastView = "";
        if (!glm) lastPaintedTick = -1;
        // Label geometry is in map coordinates and does not change on resize.
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const makeSnap = (): Snap => {
      const E = g.empires;
      const sorted = E.filter((e) => e.alive && e.cells > 0).sort((a, b) => b.cells - a.cells);
      const P = meRef.current;
      const me = E[P] ?? E.find((e) => e.isPlayer) ?? E[0] ?? ({ troops: 0, cells: 0, alive: false, name: "", color: [0, 0, 0] } as unknown as (typeof E)[number]);
      const pa = g.offensives.filter((a) => a.from === P);
      let status = "";
      if (pa.length) {
        const a = pa[pa.length - 1];
        const total = Math.round(pa.reduce((s, x) => s + x.troops, 0));
        status =
          a.target < 0
            ? `Expanding with ${formatTroops(total)} troops`
            : `Attacking ${E[a.target]?.name ?? "enemy"} with ${formatTroops(total)} troops`;
      }
      if (g.combatMode === "flow" && g.flow.target !== null) status = g.flow.target < 0 ? "Pushing into open land" : `Pushing against ${E[g.flow.target]?.name ?? "enemy"}`;
      const last = g.messages[g.messages.length - 1];
      if (last && g.tick - last.tick < 50) status = last.text;
      return {
        phase: g.phase,
        troops: me.troops + pa.reduce((total, o) => total + Math.max(0, o.troops), 0) + g.fleets.filter((f) => f.empire === P).reduce((total, f) => total + Math.max(0, f.troops), 0),
        population: me.population ?? 0,
        losses: me.militaryCasualties ?? 0, civilianLosses: me.civilianLosses ?? 0,
        worldMilitary: E.reduce((total, e) => total + (e.militaryCasualties ?? 0), 0),
        worldCivilian: E.reduce((total, e) => total + (e.civilianLosses ?? 0), 0),
        biome: BIOME_NAMES[me.homeBiome ?? 0] ?? "Temperate",
        cap: capOf(me),
        landPct: g.t.landCount ? (me.cells / g.t.landCount) * 100 : 0,
        rank: sorted.indexOf(me) + 1,
        alive: sorted.length,
        top: sorted.slice(0, 5).map((e) => ({
          id: e.id,
          name: e.name,
          color: rgb(e.color),
          pct: (e.cells / g.t.landCount) * 100,
          me: e.isPlayer,
        })),
        status,
        goods: (["arms", "fuel", "steel"] as const).map((good) => ({ good, stock: g.goods.stock[good][P] ?? 0, price: g.goods.prices[good] })),
        ...(() => {
          const flow = g.combatMode === "flow" && (onlineRef.current ? true : !g.spectator) && me.alive;
          const inc = incomeBreakdown(g, P);
          if (!flow) return { flow: false, coins: g.treasury.coins[P] ?? 0, income: inc.total, incomeParts: inc.sources.map((x) => ({ name: x.name, value: x.perSecond })), cityBonus: inc.cityBonus, drag: inc.warDrag, fatigue: g.treasury.fatigue[P] ?? 0, crumbling: false, wars: [] };
          return {
            flow, coins: g.treasury.coins[P] ?? 0, income: inc.total,
            incomeParts: inc.sources.map((x) => ({ name: x.name, value: x.perSecond })), cityBonus: inc.cityBonus, drag: inc.warDrag,
            fatigue: g.treasury.fatigue[P] ?? 0, crumbling: isCrumbling(g, P) && solvency(g, P) < 1,
            wars: currentWars(g).filter(([a, b]) => a === P || b === P).map(([a, b]) => {
              const foe = a === P ? b : a;
              return { foe: E[foe]?.name ?? "Unknown", attack: attackFund(g, P, foe), defense: defenseFund(g, P, foe), foeAttack: attackFund(g, foe, P), foeDefense: defenseFund(g, foe, P) };
            }),
          };
        })(),
      };
    };

    let lastSnap = 0;
    const dayClock = new DayClock();
    let flowTime = 0, previousFrame = performance.now();
    let onlineRevision = -1, onlineFull = -1;
    const slowWatch = new SlowFrameWatch();
    const updateStats = () => {
      if (g.tick % 8 === 0 || g.tick < 3) labelsDue = true;
      const now = performance.now();
      if (now - lastSnap > 500 || g.phase !== "play") { lastSnap = now; setSnap(makeSnap()); }
    };
    setSnap(makeSnap());

    // Ordinary solo simulation stays in one warm worker. UI orders suspend it synchronously, then
    // it adopts the resulting state without worker startup; versioned frames cannot overwrite orders.
    let solo: SoloSimulation | null = null, soloAfter = 0;
    const dropSolo = () => {
      const old = solo;
      solo = null;
      if (soloRef.current === old) soloRef.current = null;
      old?.dispose();
      soloAfter = performance.now() + 100;
    };
    let soloSince = 0;
    const restartSolo = () => {
      if (!solo) return;
      const now = performance.now();
      if (!soloAfter) soloSince = now;
      solo.suspend();
      // Repeated taps and slider drags may extend the hand-over, but never hold the clock beyond 150 ms.
      soloAfter = Math.min(now + 30, soloSince + 150);
    };
    const ensureSolo = (now: number) => {
      if (solo) {
        if (soloAfter && now >= soloAfter) { soloAfter = 0; solo.restart(); }
        return;
      }
      if (now < soloAfter) return;
      const next = attachSoloSimulation(g, {
        onUpdate: (full) => {
          if (full) { lastPaintedTick = -1; bridgeRepaint.current = true; labelsDue = true; }
          updateStats();
        },
        onError: (text) => { setMsg(text); dropSolo(); },
      });
      if (next) { solo = next; soloRef.current = next; soloAfter = 0; }
      else soloAfter = now + 1000;
    };

    const mctx = glm ? null : map.getContext("2d");
    const lctx = lab.getContext("2d");
    const octx = ov.getContext("2d");
    if ((!glm && !mctx) || !lctx || !octx) { ro.disconnect(); glm?.dispose(); return; }
    let raf = 0;
    // Only repaint layers when something they show actually changed — the map
    // canvas is large, so redrawing it every frame was the main source of lag.
    let labelFrames = 0;
    let labelsUnified = false;
    const mapFlags = new Map<string, string[] | null>();
    /** Flag image candidates for an empire, shared by map labels and unit counters. */
    const flagSrcFor = (g: GameState, id: number): string[] | null => {
      const e = g.empires[id];
      if (!e) return null;
      const k = `${e.flagIdentity ?? e.origName ?? e.name}|${e.flagSeed ?? ""}|${e.flagPick ?? ""}|${e.flagSvg ?? ""}|${g.flagRandomMode ? 1 : 0}`;
      let src = mapFlags.get(k);
      if (src === undefined) { const f = countryFlag(g, e); src = f.src ? [f.src, ...(f.fallbacks ?? [])] : null; mapFlags.set(k, src); }
      return src;
    };
    // Unified alliance view: a map-maker alliance shows its own flag; others show the leader's.
    const unifiedFlagFor = (g: GameState, id: number, lead: Int16Array): string[] | null => {
      const ff = factionFlag(g, id), L = g.empires[lead[id] ?? id];
      if (!ff || !L) return flagSrcFor(g, lead[id] ?? id);
      const k = `bloc|${ff.flagPick ?? ""}|${ff.flagSvg ?? ""}`;
      let src = mapFlags.get(k);
      if (src === undefined) { const fake = { ...L, flagIdentity: factionOf(g, id)?.name ?? L.name }; delete fake.flagPick; delete fake.flagSvg; delete fake.flagSeed; const f = countryFlag(g, Object.assign(fake, ff)); src = f.src ? [f.src, ...(f.fallbacks ?? [])] : null; mapFlags.set(k, src); }
      return src;
    };
    let lastOverlay = 0, lastOverlayTick = -2;
    let lastFlowRevision = -1, lastFlowPaint = 0;
    let lastFullTick = -1, lastLayerTick = -1;
    let lastCustomizationRevision = customizationRevision.current;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Off-screen culling: cells outside the camera are skipped by the periodic
    // refresh and the blit; `freshRect` is the area last fully repainted.
    let freshRect: CellRect | null = null;
    // Newly revealed area being refreshed a few rows per frame (no stall after panning).
    let catchUp: (CellRect & { y: number }) | null = null;
    const stats = statsRef.current;
    // Dev-only check that the GPU shader matches the CPU compose() reference pixel for pixel.
    if (import.meta.env.DEV && glm) (window as unknown as { __mapParity?: () => unknown }).__mapParity = () => {
      const th = themeRef.current, style = mapStyleRef.current, ly = displayRef.current, st = glStyle(th, style, ly);
      const ref = new ImageData(g.t.w, g.t.h);
      compose(g, base, rivers, ref, th, style, undefined, ly);
      glm.uploadOwner(g.owner); refreshGlLayers(null, st);
      const pal = paletteFor(g, ly.unifiedAlliances, ly.allianceOneColour); glm.setPalette(pal.rgba, pal.blocs);
      glm.composite(st);
      const gpu = glm.readCells();
      let max = 0, bad = 0, sum = 0, first = -1;
      for (let i = 0; i < g.t.w * g.t.h; i++) {
        const d = Math.max(Math.abs(gpu[i * 4] - ref.data[i * 4]), Math.abs(gpu[i * 4 + 1] - ref.data[i * 4 + 1]), Math.abs(gpu[i * 4 + 2] - ref.data[i * 4 + 2]));
        sum += d; if (d > max) max = d; if (d > 3) { bad++; if (first < 0) first = i; }
      }
      lastView = "";
      return { max, bad, mean: sum / (g.t.w * g.t.h), cells: g.t.w * g.t.h, first, gpu: first >= 0 ? [...gpu.slice(first * 4, first * 4 + 3)] : null, cpu: first >= 0 ? [...ref.data.slice(first * 4, first * 4 + 3)] : null, owner: first >= 0 ? g.owner[first] : null };
    };
    // Dev-only: time n game days run back to back, plus the slowest single phase.
    if (import.meta.env.DEV) (window as unknown as { __simBench?: (n: number) => unknown }).__simBench = (n: number) => {
      let total = 0, worstPhase = 0, worstDay = 0, worstAt = "";
      for (let i = 0; i < n; i++) {
        const phases = tickPhases(g); if (!phases) break;
        let day = 0;
        phases.forEach((ph, pi) => {
          let t0 = performance.now(), k = 0;
          const it = ph();
          const step = () => { const d = performance.now() - t0; day += d; if (d > worstPhase) { worstPhase = d; worstAt = `${pi}:${k}`; } k++; };
          step();
          if (it) for (;;) { t0 = performance.now(); const done = it.next().done; step(); if (done) break; }
        });
        total += day; worstDay = Math.max(worstDay, day);
      }
      return { avgDay: total / n, worstDay, worstPhase, worstAt };
    };
    const frame = () => {
      raf = requestAnimationFrame(frame);
      // Match the pixel buffer to the on-screen size before drawing, so a browser-bar
      // collapse or rotation never shows one frame stretched to the old shape.
      resize();
      const frameNow = performance.now();
      const interval = frameNow - previousFrame;
      const elapsed = Math.min(0.1, interval / 1000);
      previousFrame = frameNow;
      const session = onlineRef.current;
      // God mode retains the original loop because its paint/plague brushes intentionally mutate
      // continuously during pointer movement. Ordinary play always prefers the background worker.
      if (session || godRef.current) { if (solo) dropSolo(); }
      else {
        ensureSolo(frameNow);
        solo?.play(!document.hidden && !pausedRef.current && g.phase === "play", timingRef.current.speed, timingRef.current.pace);
      }
      if (document.hidden || (multiplayerRef.current && !onlineRef.current)) { dayClock.reset(); flowTime = 0; return; }
      if (session) {
        // Host updates mark only the changed cells dirty; a full repaint happens only when the whole map was replaced.
        const rev = session.revision();
        if (rev !== onlineRevision) {
          onlineRevision = rev;
          const full = session.fullRevision?.() ?? rev;
          if (full !== onlineFull) { onlineFull = full; bridgeRepaint.current = true; }
          labelsDue = true; updateStats();
        }
      } else if (!pausedRef.current && g.phase === "play") {
        const timing = timingRef.current;
        if (solo) {
          // Worker snapshots advance the same clock and complete the same days; rendering never waits.
          dayClock.reset(); flowTime = 0;
        } else {
          // Fallback for older browsers, worker startup, and the instant around a local order.
          dayClock.add(interval, TICKS_PER_SEC, timing.speed);
          const simBudget = simBudgetFor(perfRef.current, interval);
          const maxTicks = ticksFor(perfRef.current, interval);
          dayClock.run(maxTicks, simBudget, () => performance.now(), () => {
            if (g.phase !== "play" || !g.empires[0]) return false;
            tick(g); updateStats(); return true;
          });
          if (g.combatMode === "flow") {
            flowTime += elapsed * flowStepsPerSecond(timing.pace, timing.speed);
            let budget = CONFIG.maxFlipsPerFrame;
            const deadline = frameNow + workBudgetFor(perfRef.current, interval);
            while (flowTime >= 1 && budget > 0 && performance.now() < deadline) { budget -= flowStep(g, Math.random, budget); flowTime--; }
            if (flowTime > 4) flowTime = 4;
            if (budget <= 0) flowTime = 0;
          } else flowTime = 0;
        }
      } else { dayClock.reset(); flowTime = 0; }
      // One replay sample at most per drawing frame, even during catch-up.
      if (!session) recording.capture();
      if (walkingRef.current || globeOn.current) { lastView = ""; lastPaintedTick = -1; return; }
      const tSim = performance.now();
      const th = themeRef.current;
      const style = mapStyleRef.current;
      const ly = displayRef.current;
      const layerKey = `${ly.borders}${ly.terrainTint}${ly.relief}${ly.shores}${ly.unrest}${ly.unifiedAlliances}${ly.allianceOneColour}`;
      const namesOff = !ly.countryNames;
      if (lastCustomizationRevision !== customizationRevision.current) {
        lastCustomizationRevision = customizationRevision.current;
        lastPaintedTick = -1;
        sim?.invalidate(); // results computed before a rename/switch use stale names or IDs
        refreshLabels();
        setSnap(makeSnap());
      }
      let mapDirty = false;
      if (baseTheme !== th || paintedStyle !== style || paintedLayers !== layerKey) {
        if (baseTheme !== th || !base.length) { base = buildBase(g.t, th); glm?.setBase(base); }
        baseTheme = th;
        paintedStyle = style;
        paintedLayers = layerKey;
        lastPaintedTick = -1;
      }
      const v = (viewRef.current = clampView(viewRef.current, map.width / dpr, map.height / dpr, g.t.w, g.t.h));
      const vis = visibleCells(v, map.width / dpr, map.height / dpr, g.t.w, g.t.h, 2);
      stats.cells = vis ? (vis.x1 - vis.x0) * (vis.y1 - vis.y0) : 0;
      const vk = `${v.scale},${v.ox},${v.oy},${map.width},${map.height},${th}`;
      const viewDirty = vk !== lastView;
      lastView = vk;
      if (glm) {
        const st = glStyle(th, style, ly);
        const sk = `${st.flags}|${st.bridges}|${th}`;
        let recolorAll = sk !== lastGlStyle;
        if (recolorAll) { if (lastGlStyle) { refreshGlLayers(null, st); lastLayerTick = g.tick; } lastGlStyle = sk; }
        const rects: CellRect[] = [];
        const flowChanged = lastFlowRevision !== g.flow.revision;
        // Coalesce only exceptionally large Flow uploads; ordinary fronts repaint at full rate.
        const heavyFlow = flowChanged && g.flow.dirty.size >= g.t.w * g.t.h / 4;
        const flowDue = !heavyFlow || lastPaintedTick < 0 || bridgeRepaint.current || frameNow - lastFlowPaint >= perfRef.current.overlayMs * 2;
        if ((lastPaintedTick !== g.tick || flowChanged) && flowDue) {
          const reset = lastPaintedTick < 0 || bridgeRepaint.current;
          const full = reset || heavyFlow;
          bridgeRepaint.current = false;
          if (full) {
            glm.uploadOwner(g.owner);
            // Ownership can change every Flow frame; slow auxiliary layers cannot share this full upload.
            if (reset) { refreshGlLayers(null, st); lastLayerTick = g.tick; }
            lastFullTick = g.tick;
            recolorAll = true;
          } else if (g.flow.dirty.size) {
            // Only the 32×32 tiles holding changed cells are re-sent (2 bytes per cell) and recoloured.
            for (const tile of dirtyTiles(g.flow.dirty, g.t.w, g.t.h)) {
              const r = { x0: tile.x, y0: tile.y, x1: tile.x + tile.w, y1: tile.y + tile.h };
              glm.uploadOwner(g.owner, r);
              rects.push(r);
            }
          }
          const ownerSafety = !full && g.tick - lastFullTick >= 30;
          const layersDue = !reset && g.tick - lastLayerTick >= 30;
          if (vis && (ownerSafety || layersDue)) {
            if (ownerSafety) { glm.uploadOwner(g.owner, vis); lastFullTick = g.tick; }
            if (layersDue) { refreshGlLayers(vis, st); lastLayerTick = g.tick; }
            rects.push(vis);
          }
          lastPaintedTick = g.tick;
          lastFlowRevision = g.flow.revision;
          if (flowChanged) lastFlowPaint = frameNow;
          g.flow.dirty.clear();
        }
        // Palette is checked every new tick or display change, so toggles repaint even while paused.
        const palKey = `${g.tick}|${displayRef.current.unifiedAlliances}|${displayRef.current.allianceOneColour}|${customizationRevision.current}`;
        if (palKey !== lastPalKey) {
          lastPalKey = palKey;
          const pal = paletteFor(g, displayRef.current.unifiedAlliances, displayRef.current.allianceOneColour);
          if (!sameArr(lastRgba, pal.rgba) || !sameArr(lastBlocs, pal.blocs)) { lastRgba = pal.rgba; lastBlocs = pal.blocs; glm.setPalette(pal.rgba, pal.blocs); recolorAll = true; }
        }
        if (recolorAll) glm.composite(st);
        else glm.composite(st, rects);
        if (recolorAll || rects.length) mapDirty = true;
      } else {
        const paintRegion = (r: CellRect) => {
          compose(g, base, rivers, img!, th, style, undefined, ly, r);
          push(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
          freshRect = r;
        };
        if (lastPaintedTick !== g.tick || lastFlowRevision !== g.flow.revision) {
          // Changed cells repaint everywhere; the periodic refresh (unrest glow, debug shading)
          // only covers the visible region — off-screen cells catch up when scrolled into view.
          const full = lastPaintedTick < 0 || bridgeRepaint.current || g.flow.dirty.size >= g.t.w * g.t.h / 4;
          bridgeRepaint.current = false;
          if (full) {
            compose(g, base, rivers, img!, th, style, undefined, ly);
            push(0, 0, g.t.w, g.t.h);
            lastFullTick = g.tick;
            freshRect = { x0: 0, y0: 0, x1: g.t.w, y1: g.t.h };
            catchUp = null;
          } else {
            if (g.flow.dirty.size) {
              compose(g, base, rivers, img!, th, style, g.flow.dirty, ly);
              for (const tile of dirtyTiles(g.flow.dirty, g.t.w, g.t.h)) push(tile.x, tile.y, tile.w, tile.h);
            }
            if (g.tick - lastFullTick >= 30) {
              lastFullTick = g.tick;
              if (vis) { paintRegion(vis); catchUp = null; }
            }
          }
          lastPaintedTick = g.tick;
          lastFlowRevision = g.flow.revision;
          g.flow.dirty.clear();
          mapDirty = true;
        }
        // Refresh newly revealed area that missed the last periodic pass, a slice per frame,
        // while the camera moves (the texture already holds every cell's owner meanwhile).
        if (vis && !rectContains(freshRect, vis)) {
          if (!catchUp || !rectContains(catchUp, vis)) {
            const pad = visibleCells(v, map.width / dpr, map.height / dpr, g.t.w, g.t.h, 24) ?? vis;
            catchUp = { ...pad, y: pad.y0 };
          }
          const cw = catchUp.x1 - catchUp.x0;
          const rows = Math.max(1, Math.floor(60000 / Math.max(1, cw)));
          const y1 = Math.min(catchUp.y1, catchUp.y + rows);
          const slice = { x0: catchUp.x0, y0: catchUp.y, x1: catchUp.x1, y1 };
          compose(g, base, rivers, img!, th, style, undefined, ly, slice);
          push(slice.x0, slice.y0, cw, y1 - slice.y0);
          catchUp.y = y1;
          if (y1 >= catchUp.y1) { freshRect = { x0: catchUp.x0, y0: catchUp.y0, x1: catchUp.x1, y1: catchUp.y1 }; catchUp = null; }
          mapDirty = true;
        }
      }
      const tPaint = performance.now();
      if ((mapDirty || viewDirty) && glm) glm.draw(v, dpr);
      else if ((mapDirty || viewDirty) && mctx) {
        mctx.setTransform(1, 0, 0, 1, 0, 0);
        mctx.clearRect(0, 0, map.width, map.height);
        if (vis) {
          // Blit only the on-screen part of the map texture.
          mctx.imageSmoothingEnabled = false;
          mctx.setTransform(dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.ox, dpr * v.oy);
          const sw = vis.x1 - vis.x0, sh = vis.y1 - vis.y0;
          mctx.drawImage(small!, vis.x0, vis.y0, sw, sh, vis.x0, vis.y0, sw, sh);
        }
      }
      const tBlit = performance.now();
      // Labels ease toward new positions for a short while after each update.
      // Coalesce catch-up ticks and high game speeds into one geometry pass.
      if (!namesOff && labelsDue && frameNow - lastLabelCompute >= 800 && (tSim - frameNow < 4 || frameNow - lastLabelCompute >= 3000)) {
        refreshLabels(); labelsDue = false; lastLabelCompute = frameNow;
      }
      if (pendingLabels) labelFrames = 20;
      if (namesOff !== labelsHidden || ly.countryFlagsOnly !== labelsFlagsOnly || ly.countryNamesOnly !== labelsNamesOnly || ly.unifiedAlliances !== labelsUnified) { labelsHidden = namesOff; labelsFlagsOnly = ly.countryFlagsOnly; labelsNamesOnly = ly.countryNamesOnly; if (labelsUnified !== ly.unifiedAlliances) { labelsUnified = ly.unifiedAlliances; live.clear(); refreshLabels(); } labelFrames = 1; }
      if (pendingLabels || viewDirty || labelFrames > 0) {
        stepLabels(live, pendingLabels);
        pendingLabels = null;
        if (namesOff) { lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.clearRect(0, 0, lab.width, lab.height); }
        else {
          const lead = ly.unifiedAlliances ? factionLeaderMap(g) : null;
          drawLabels(lctx, live, v, labelDpr, th, (id) => (lead ? unifiedFlagFor(g, id, lead) : flagSrcFor(g, id)), () => { labelFrames = Math.max(labelFrames, 1); }, ly.countryFlagsOnly, undefined, ly.countryNamesOnly, ly.zoomLabels);
        }
        labelFrames--;
      }
      const now = performance.now();
      // Worker-driven units interpolate on browser time. High tier draws every RAF; lighter
      // tiers retain their active redraw cap so budget devices are not forced into extra work.
      const overlayGap = onlineRef.current || soloRef.current ? (perfTierRef.current === "high" ? 0 : perfRef.current.overlayMs) : g.tick !== lastOverlayTick ? perfRef.current.overlayMs : perfRef.current.idleOverlayMs;
      if (!globeOn.current && (viewDirty || now - lastOverlay > overlayGap)) {
        lastOverlayTick = g.tick;
        lastOverlay = now;
        octx.setTransform(1, 0, 0, 1, 0, 0);
        octx.clearRect(0, 0, ov.width, ov.height);
        uiRef.current.layers = ly;
        uiRef.current.online = !!onlineRef.current || !!soloRef.current;
        { const ulead = ly.unifiedAlliances ? factionLeaderMap(g) : null;
        uiRef.current.me = onlineRef.current ? meRef.current : (g.spectator ? -1 : 0); if (uiRef.current.pending?.length) uiRef.current.pending = prunePendingOrders(uiRef.current.pending, g, meRef.current, performance.now()); drawOverlay(octx, g, v, dpr, uiRef.current, reducedMotion.matches ? 0 : now, th, (id) => (ulead ? unifiedFlagFor(g, id, ulead) : flagSrcFor(g, id))); }
      }
      const tEnd = performance.now();
      stats.frame(interval, { sim: tSim - frameNow, paint: tPaint - tSim, blit: tBlit - tPaint, labels: now - tBlit, overlay: tEnd - now, work: tEnd - frameNow });
      if (g.phase === "play" && slowWatch.push(interval)) autoLower.current();
    };
    raf = requestAnimationFrame(frame);

    // input: pan, pinch, wheel, tap
    const pointers = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch: { d: number; mx: number; my: number } | null = null;
    const toCell = (p: { x: number; y: number }) => {
      const v = viewRef.current;
      return { x: (p.x - v.ox) / v.scale, y: (p.y - v.oy) / v.scale };
    };
    const local = (e: PointerEvent | WheelEvent) => {
      const r = lab.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const zoomAt = (px: number, py: number, next: number) => {
      const v = viewRef.current;
      next = Math.min(maxZoom(fitRef.current, g ? g.t.w * g.t.h : 0), Math.max(fitRef.current * 0.7, next));
      const k = next / v.scale;
      viewRef.current = { scale: next, ox: px - (px - v.ox) * k, oy: py - (py - v.oy) * k };
    };
    let lastGodCell = -1;
    const onDown = (e: PointerEvent) => {
      lab.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, local(e));
      if (pointers.size === 1) { moved = 0; lastGodCell = -1; }
      pinch = null;
    };
    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const p = local(e);
      pointers.set(e.pointerId, p);
      if (pointers.size === 1 && godRef.current && (godToolRef.current.tool === "paint" || godToolRef.current.tool === "plague")) {
        moved = 999;
        const v = viewRef.current, cx = Math.floor((p.x - v.ox) / v.scale), cy = Math.floor((p.y - v.oy) / v.scale);
        if (cx < 0 || cy < 0 || cx >= g.t.w || cy >= g.t.h) return;
        const cell = cy * g.t.w + cx, gt = godToolRef.current;
        if (cell === lastGodCell) return;
        lastGodCell = cell;
        if (gt.tool === "paint") { if (gt.a !== null && godPaint(g, cell, gt.a, gt.brush)) bridgeRepaint.current = true; }
        else { godPlague(g, cell, gt.brush + 2); bridgeRepaint.current = true; }
        return;
      }
      if (pointers.size === 1) {
        const dx = p.x - prev.x,
          dy = p.y - prev.y;
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 6) {
          const v = viewRef.current;
          viewRef.current = { ...v, ox: v.ox + dx, oy: v.oy + dy };
        }
      } else if (pointers.size === 2) {
        moved = 999;
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const mx = (a.x + b.x) / 2,
          my = (a.y + b.y) / 2;
        if (pinch && pinch.d > 0) {
          // One transform per sample: the map point under the old finger midpoint
          // stays under the new midpoint at the new zoom (pan + zoom together).
          const v = viewRef.current;
          const next = Math.min(maxZoom(fitRef.current, g ? g.t.w * g.t.h : 0), Math.max(fitRef.current * 0.7, v.scale * (d / pinch.d)));
          const cx = (pinch.mx - v.ox) / v.scale, cy = (pinch.my - v.oy) / v.scale;
          viewRef.current = { scale: next, ox: mx - cx * next, oy: my - cy * next };
        }
        pinch = { d, mx, my };
      }
    };
    const onUp = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId);
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (!p || moved > 6 || pointers.size > 0) return;
      tap(p, viewRef.current);
    };
    // One tap handler for the flat map and the globe: `p` is a point of view `v`.
    const tap = (p: { x: number; y: number }, v: View) => {
      const cx = Math.floor((p.x - v.ox) / v.scale),
        cy = Math.floor((p.y - v.oy) / v.scale);
      if (cx < 0 || cy < 0 || cx >= g.t.w || cy >= g.t.h) return;
      const cell = cy * g.t.w + cx;
      const ui = uiRef.current;
      const session = onlineRef.current;
      if (session) {
        if (g.phase !== "play") return;
        // Instant overlay-only feedback; the marker times out, the mirrored world is never touched.
        const mark = (at: number, label: string) => { (ui.pending ??= []).push({ cell: at, target: -1, sea: false, at: performance.now(), fronts: Infinity, label }); };
        const owner = g.owner[cell];
        if (airportRef.current) {
          if (owner !== meRef.current) { setMsg("Place the runway on your own land"); return; }
          mark(cell, "Runway ordered"); session.send({ type: "airport", cell }); setMsg("Runway ordered");
          return;
        }
        if (patrolRef.current) {
          patrolRef.current = false; setPatrolPick(false);
          session.send({ type: "airPatrol", ...(owner >= 0 && owner !== meRef.current ? { cell } : {}) });
          setMsg(owner >= 0 && owner !== meRef.current ? "Air patrol ordered" : "Air force on general cover");
          return;
        }
        if (aimRef.current) {
          const nuke = aimRef.current === "nuke";
          const cosmic = aimRef.current === "void";
          const blocked = cosmic ? voidBlock(g, meRef.current, cell) : nuke ? nukeBlock(g, meRef.current, cell) : launchBlock(g, meRef.current, cell);
          if (blocked) { setMsg(blocked); toast(blocked); return; }
          mark(cell, nuke ? "Nuke ordered" : "Missile ordered");
          session.send(cosmic ? { type: "voidNuke", cell } : nuke ? { type: "nuke", cell } : { type: "missile", cell });
          ui.aim = null;
          if (cosmic) { aimRef.current = false; setAiming(false); }
          setMsg(nuke ? "Nuke order sent" : "Missile order sent");
          return;
        }
        const hit = leaderHits.find(h => (h.x - p.x) ** 2 + (h.y - p.y) ** 2 <= 16 * 16);
        const sel = ui.leader ?? null;
        if (hit) {
          if (sel && sel.kind === hit.ref.kind && sel.id === hit.ref.id) { ui.leader = null; setMsg("March order cancelled"); return; }
          ui.leader = hit.ref; setSelected(null); setMsg(`${leaderLabel(g, hit.ref)} selected — tap a destination`); return;
        }
        if (sel) { ui.leader = null; mark(cell, "March ordered"); session.send({ type: "leaderMove", leader: sel, cell }); setMsg("March order sent"); return; }
        if (owner >= 0 && owner !== meRef.current) { setDiplomacy({ cell, target: owner }); return; }
        if (owner < 0 && g.t.terrain[cell] === LAND) { mark(cell, "Expansion ordered"); session.send({ type: "expand", share: pctRef.current / 100 }); setMsg("Expansion ordered"); }
        return;
      }
      // Apply local orders to the visible world before the warm worker adopts it. No click can be
      // overwritten by an already in-flight background snapshot.
      restartSolo();
      if (airportRef.current && g.phase === "play") {
        const r = buildAirport(g, 0, cell);
        const text = typeof r === "string" ? r : `Runway built — ${AIR.planesPerRunway} planes stationed · tap again for another or press Cancel runway`; setMsg(text); toast(text);
        return;
      }
      if (patrolRef.current && g.phase === "play") {
        const o = g.owner[cell] ?? -1;
        const r = setAirPatrol(g, 0, o >= 0 && o !== 0 ? cell : -1);
        patrolRef.current = false; setPatrolPick(false); setMsg(r); toast(r);
        return;
      }
      if (aimRef.current && g.phase === "play") {
        const nuclear = aimRef.current === "nuke";
        const cosmic = aimRef.current === "void";
        const r = cosmic ? launchVoidNuke(g, 0, cell) : nuclear ? launchNuke(g, 0, cell) : launchMissile(g, 0, cell);
        if (typeof r === "string") { setMsg(r); toast(r); }
        else {
          ui.aim = null;
          if (cosmic) { aimRef.current = false; setAiming(false); }
          setMsg(cosmic ? "Void Nuke launched" : nuclear ? "Nuke launched" : "Missile launched");
        }
        return;
      }
      if (godRef.current && g.phase === "play") {
        const gt = godToolRef.current;
        if (gt.tool === "paint") { if (gt.a === null) toast("Pick a country to paint with first"); else if (godPaint(g, cell, gt.a, gt.brush)) bridgeRepaint.current = true; return; }
        if (gt.tool === "smite") { const d = godSmite(g, cell); bridgeRepaint.current = true; toast(`Smite! ${Math.round(d).toLocaleString()} dead`); return; }
        if (gt.tool === "plague") { godPlague(g, cell, gt.brush + 2); bridgeRepaint.current = true; return; }
        if (g.owner[cell] >= 0) godPickRef.current(g.owner[cell]);
        return;
      }
      // Leader units: tap your ruler or a marshal, then tap where their legion should march.
      if (g.phase === "play" && !g.spectator && g.empires[0]?.isPlayer) {
        const hit = leaderHits.find((h) => (h.x - p.x) ** 2 + (h.y - p.y) ** 2 <= 16 * 16);
        const sel = ui.leader ?? null;
        if (hit) {
          if (sel && sel.kind === hit.ref.kind && sel.id === hit.ref.id) { ui.leader = null; setMsg("March order cancelled"); return; }
          ui.leader = hit.ref; setSelected(null);
          setMsg(`${leaderLabel(g, hit.ref)} selected — tap a city, your land or an enemy country`);
          return;
        }
        if (sel) { ui.leader = null; reportAction(orderLeader(g, sel, cell)); return; }
      }
      if (g.phase === "play") {
        if (g.combatMode === "tokens") {
          const mx = (p.x - v.ox) / v.scale, my = (p.y - v.oy) / v.scale;
          const unit = g.tokens?.divisions.find((d) => d.empire === 0 && ((d.cell % g.t.w) + 0.5 - mx) ** 2 + (Math.floor(d.cell / g.t.w) + 0.5 - my) ** 2 <= (14 / v.scale) ** 2);
          if (pendingSplitRef.current.length) {
            const id = pendingSplitRef.current.shift()!, half = g.tokens?.divisions.find((d) => d.id === id);
            if (half) half.target = cell;

            setMsg(pendingSplitRef.current.length ? "Tap a target for the second half" : "Split divisions on the move");
            return;
          }
          if (unit) { splitUnitRef.current = unit.id; setSelected(unit.army); return; }
          if (ui.selected !== null && g.owner[cell] !== 0) {
            const army = g.offensives.find((o) => o.id === ui.selected);
            if (army && g.owner[cell] === army.target) { army.focus = { x: cx + 0.5, y: cy + 0.5 }; army.order = "advance"; reportAction("Divisions redirected"); return; }
          }
        }
        // Tap on one of your army numbers to give it orders.
        const mx = (p.x - v.ox) / v.scale,
          my = (p.y - v.oy) / v.scale;
        const hitR = 22 / v.scale;
        for (const o of g.offensives) {
          const l = armyLabels.get(o.id);
          if (o.from !== 0 || !l || l.hx === undefined || l.hy === undefined) continue;
          if ((l.hx - mx) ** 2 + (l.hy - my) ** 2 <= hitR * hitR) {
            setSelected(o.id);
            return;
          }
        }
      }
      if (g.phase === "play" && g.combatMode === "fronts" && g.owner[cell] === 0) {
        const id = selectOwnFront(g, cell);
        setSelected(id);
        if (id === null) setMsg("Tap enemy or open land to attack");
        return;
      }
      setSelected(null);
      if (g.phase === "play" && g.owner[cell] > 0) { setDiplomacy({ cell, target: g.owner[cell] }); return; }
      if (g.combatMode === "flow" && g.owner[cell] === 0 && g.phase === "play") { g.flow.target = null; reportAction("Push stopped"); return; }
      const m = playerTap(g, cell, pctRef.current / 100);
      if (m) setMsg(m);

      lastPaintedTick = -1;
      refreshLabels();
      setSnap(makeSnap());
    };
    globeApi.current = {
      tap,
      hover: (cell) => { uiRef.current.aim = cell >= 0 && aimRef.current ? { cell, kind: aimRef.current } : null; },
      draw: (ctx, v, dpr) => {
        if (!g) return;
        const ly = displayRef.current, th = themeRef.current, ui = uiRef.current;
        const lead = ly.unifiedAlliances ? factionLeaderMap(g) : null;
        const flag = (id: number) => (lead ? unifiedFlagFor(g, id, lead) : flagSrcFor(g, id));
        if (ly.countryNames) drawLabels(ctx, live, v, dpr, th, flag, () => globeApi.current?.invalidate?.(), ly.countryFlagsOnly, undefined, ly.countryNamesOnly, ly.zoomLabels, true);
        ui.layers = ly; ui.online = !!onlineRef.current || !!soloRef.current; ui.me = onlineRef.current ? meRef.current : (g.spectator ? -1 : 0);
        if (ui.pending?.length) ui.pending = prunePendingOrders(ui.pending, g, meRef.current, performance.now());
        ui.globe = true;
        try { drawOverlay(ctx, g, v, dpr, ui, reducedMotion.matches ? 0 : performance.now(), th, flag); } finally { ui.globe = false; }
      },
      leave: (cx, cy, scale) => {
        const r = lab.getBoundingClientRect();
        const sc = Math.min(maxZoom(fitRef.current, g ? g.t.w * g.t.h : 0), Math.max(fitRef.current * 0.7, scale));
        viewRef.current = { scale: sc, ox: r.width / 2 - cx * sc, oy: r.height / 2 - cy * sc };
      },
      style: () => ({ mapStyle: mapStyleRef.current, layers: displayRef.current, tier: perfTierRef.current }),
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      const p = local(e);
      zoomAt(p.x, p.y, viewRef.current.scale * Math.exp(-dy * 0.0018));
    };
    // Hover readout: show who owns the land under the mouse cursor.
    let lastHoverKey = "";
    const onHover = (e: MouseEvent) => {
      if (!g) return;
      const r = lab.getBoundingClientRect();
      const p = { x: e.clientX - r.left, y: e.clientY - r.top };
      const v = viewRef.current;
      const cx = Math.floor((p.x - v.ox) / v.scale),
        cy = Math.floor((p.y - v.oy) / v.scale);
      let next: { x: number; y: number; label: string; color: string } | null = null;
      if (cx >= 0 && cy >= 0 && cx < g.t.w && cy < g.t.h) {
        const cell = cy * g.t.w + cx;
        uiRef.current.aim = aimRef.current ? { cell, kind: aimRef.current } : null;
        if (g.t.terrain[cell] === LAND) {
          const o = g.owner[cell];
          if (o >= 0) {
            const col = g.empires[o].color;
            next = { x: p.x, y: p.y, label: g.empires[o].name, color: rgb(col) };
          } else {
            next = { x: p.x, y: p.y, label: "Unclaimed land", color: "#6a9e5f" };
          }
        }
      }
      const key = next ? `${next.label}|${Math.round(p.x / 12)}|${Math.round(p.y / 12)}` : "";
      if (key !== lastHoverKey) {
        lastHoverKey = key;
        setHover(next);
      }
    };
    const onHoverEnd = () => {
      uiRef.current.aim = null;
      if (lastHoverKey !== "") {
        lastHoverKey = "";
        setHover(null);
      }
    };
    // Buttons, dialogs, sliders and Tools commands retain their synchronous handlers. The same worker
    // resumes from the resulting state, avoiding repeated worker creation on ordinary menu clicks.
    const interruptSolo = (event: Event) => {
      if (onlineRef.current || godRef.current) return;
      if (event.type === "click" && event.target === lab) return; // map taps use tap(), not click
      // Only controls that can change the world pause the background simulation: stray taps, typing
      // and navigation keys used to freeze it and re-send the whole game on every event.
      const el = event.target instanceof Element ? event.target : null;
      if (event.type === "click" && !el?.closest("button, a, input, select, textarea, label, summary, canvas, [role], [tabindex]")) return;
      if (event.type === "keydown" && (event as KeyboardEvent).key !== "Enter") return;
      if (event.type === "input" && el instanceof HTMLTextAreaElement) return;
      if (event.type === "input" && el instanceof HTMLInputElement && ["text", "search", "email", "password"].includes(el.type)) return;
      restartSolo();
    };
    document.addEventListener("click", interruptSolo, true);
    document.addEventListener("input", interruptSolo, true);
    document.addEventListener("keydown", interruptSolo, true);
    lab.addEventListener("pointerdown", onDown);
    lab.addEventListener("pointermove", onMove);
    lab.addEventListener("pointerup", onUp);
    lab.addEventListener("pointercancel", onUp);
    lab.addEventListener("wheel", onWheel, { passive: false });
    lab.addEventListener("mousemove", onHover);
    lab.addEventListener("mouseleave", onHoverEnd);

    return () => {
      cancelAnimationFrame(raf);
      dropSolo(); soloRef.current = null;
      ro.disconnect(); glm?.dispose(); sim?.dispose();
      document.removeEventListener("click", interruptSolo, true);
      document.removeEventListener("input", interruptSolo, true);
      document.removeEventListener("keydown", interruptSolo, true);
      lab.removeEventListener("pointerdown", onDown);
      lab.removeEventListener("pointermove", onMove);
      lab.removeEventListener("pointerup", onUp);
      lab.removeEventListener("pointercancel", onUp);
      lab.removeEventListener("wheel", onWheel);
      lab.removeEventListener("mousemove", onHover);
      lab.removeEventListener("mouseleave", onHoverEnd);
    };
  }, [loading, fit, onlineKey]);

  const expand = () => {
    const g = gameRef.current;
    if (!g) return;
    if (onlineRef.current) { onlineRef.current.send({ type: "expand", share: pct / 100 }); setMsg("Expansion ordered"); return; }
    const m = playerExpand(g, pct / 100);
    if (m) setMsg(m);

  };

  const reinforce = () => {
    const g = gameRef.current;
    const player = g?.empires[0];
    if (onlineRef.current) { if (selected !== null) { onlineRef.current.send({ type: "reinforce", army: selected, share: Math.max(0.05, pct / 100) }); setMsg("Reinforcements sent"); } return; }
    if (g && player && selected !== null) reportAction(reinforceOffensive(g, selected, (player.troops * pct) / 100));
  };
  const order = (o: "advance" | "hold") => {
    const g = gameRef.current;
    if (onlineRef.current) { if (selected !== null) { onlineRef.current.send({ type: "armyOrder", army: selected, order: o }); setMsg(o === "hold" ? "Holding the line" : "Advancing"); } return; }
    if (g && selected !== null) reportAction(setOrder(g, selected, o));
  };
  const split = () => {
    const g = gameRef.current;
    if (!g || selected === null) return;
    if (onlineRef.current) {
      onlineRef.current.send({ type: "split", army: selected, ...(splitUnitRef.current !== null ? { unit: splitUnitRef.current } : {}) });
      splitUnitRef.current = null; setMsg("Split order sent"); return;
    }
    const units = g.tokens?.divisions.filter((d) => d.army === selected) ?? [];
    const pick = units.find((d) => d.id === splitUnitRef.current) ?? [...units].sort((a, b) => b.strength - a.strength)[0];
    const halves = pick && splitDivision(g, pick.id);
    if (!halves) { setMsg("Division too small to split"); return; }
    pendingSplitRef.current = [halves[0].id, halves[1].id];
    reportAction("Tap a target for the first half");
  };
  const withdraw = () => {
    const g = gameRef.current;
    if (onlineRef.current) { if (selected !== null) { onlineRef.current.send({ type: "withdraw", army: selected }); setMsg("Retreat ordered"); } setSelected(null); return; }
    if (g && selected !== null) reportAction(withdrawOffensive(g, selected));
    setSelected(null);
  };

  const refreshSaves = useCallback(() => { listSaves().then(setSaves).catch(() => undefined); }, []);
  useEffect(() => { refreshSaves(); }, [refreshSaves]);
  /** Stores the live solo world: a rolling auto-save per playthrough, or a new manual save. */
  const storeGame = useCallback(async (kind: SaveMeta["kind"]) => {
    const g = gameRef.current;
    if (!g || onlineRef.current || g.phase !== "play" || g.sc.id === "tutorial" || !playIdRef.current) return false;
    const mark = `${playIdRef.current}:${g.tick}`;
    if (kind === "auto" && (savingRef.current || savedMark.current === mark)) return false;
    savingRef.current = true;
    try {
      await saveGame(g, kind, playIdRef.current);
      if (kind === "auto") savedMark.current = mark;
      else { toast("Game saved"); refreshSaves(); }
      return true;
    } catch (error) {
      if (kind === "manual") toast(error instanceof Error && error.message === "full" ? `All ${MAX_SAVES} save slots are full — delete one in Maps → Saved games` : "Could not save the game");
      return false;
    } finally { savingRef.current = false; }
  }, [refreshSaves]);
  useEffect(() => {
    const auto = () => { void storeGame("auto"); };
    const hidden = () => { if (document.visibilityState === "hidden") auto(); };
    const timer = window.setInterval(auto, AUTOSAVE_MS);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", auto);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", auto); };
  }, [storeGame]);
  const resumeSave = async (id: string) => {
    if (multiplayer) { toast("Leave multiplayer before opening a saved game"); return; }
    setSaveBusy(id);
    try {
      await storeGame("auto"); // keep the game being left
      const saved = await loadGame(id);
      if (!saved) { toast("This save can no longer be opened"); refreshSaves(); return; }
      resumeRef.current = saved;
      setMapOpen(false); setMenuOpen(false); setTitleOpen(false); setPaused(false); setGod(false);
      setScenario(saved.scenario); restart(true);
    } catch { toast("Could not open this save"); }
    finally { setSaveBusy(null); }
  };
  const removeSave = async (m: SaveMeta) => {
    if (!(await confirm({ title: "Delete this save?", description: `${m.name} — ${m.country}. This cannot be undone.`, confirmLabel: "Delete" }))) return;
    await deleteSave(m.id).catch(() => undefined);
    refreshSaves();
  };

  const restart = (keepResume = false) => {
    if (!keepResume) resumeRef.current = null;
    trainingPause.current = null;
    setSettingsTutorial(false);
    trainingSignals.current = { camera: false, court: false, settings: false, paused: false, built: false };
    initialTrainingView.current = null;
    setTutorialVisible(true);
    setGuideChapter(null);
    setToolsGuideOpen(false);
    setLeadersOpen(false);
    setDefeatChoosing(false);
    setDefeatCountry(null);
    setSelected(null);
    setSnap(null);
    setLoading("Preparing new game");
    setGameKey((k) => k + 1);
  };
  const startTraining = async () => {
    if (multiplayer) { toast("Leave multiplayer before starting the tutorial map"); return; }
    if (phase === "play" && !(await confirm({ title: "Start tutorial?", description: "This replaces the current single-player map.", confirmLabel: "Start tutorial" }))) return;
    setMapOpen(false); setMenuOpen(false); setPaused(false); setGod(false); setCombat("tokens"); setSpeed(1); setChaos(false);
    setScenario(TUTORIAL); restart();
  };

  // Jump the camera to a country's capital (falls back to its first owned cell).
  const focusCountry = (id: number) => {
    const g = gameRef.current;
    const lab = labelRef.current;
    if (!g || !lab) return;
    let city = g.capitalCities[id];
    if (!city) {
      const cell = g.owner.indexOf(id);
      if (cell < 0) return;
      city = { cell, name: g.empires[id]?.name ?? "", x: (cell % g.t.w) + 0.5, y: Math.floor(cell / g.t.w) + 0.5 };
    }
    const fit = fitRef.current;
    const scale = Math.min(fit * 6, Math.max(fit * 2, viewRef.current.scale));
    viewRef.current = {
      scale,
      ox: lab.clientWidth / 2 - (city.x + 0.5) * scale,
      oy: lab.clientHeight / 2 - (city.y + 0.5) * scale,
    };
  };

  const phase = snap?.phase ?? "spawn";
  const continueAfterDefeat = (target: number | null) => {
    const g = gameRef.current;
    if (!g || g.phase !== "lost") return;
    if (target === null) spectate(g);
    else {
      const err = switchCountry(g, target);
      if (err) { toast(err); return; }
      focusCountry(0);
    }
    setSelected(null); setDiplomacy(null); setHover(null);
    setLeadersOpen(false); setCustomOpen(false); setMenuOpen(false);
    setDefeatChoosing(false); setDefeatCountry(null);
    setPaused(false); pausedRef.current = false;
    aimRef.current = false; uiRef.current.aim = null; setAiming(false);
    splitUnitRef.current = null; pendingSplitRef.current = [];
    bridgeRepaint.current = true; customizationRevision.current++;
    setSnap((prev) => prev ? { ...prev, phase: "play" } : prev);

    setMsg(target === null ? "Spectating" : `You now play as ${g.empires[0]?.name ?? "your new country"}`);
  };
  const status = phase === "spawn" ? ((scenario.map.source && !scenario.freeplay) || scenario.custom ? "Tap a country to choose it" : "Tap open land to choose your spawn") : msg;
  const live = phase === "play" ? snap?.status : "";

  return (
    <div className="game-root fixed inset-0 overflow-hidden bg-background text-foreground select-none">
      {confirmDialog}
      {!multiplayer && <Toaster position="top-center" />}
      <div ref={wrapRef} className="absolute inset-0">
        <canvas ref={mapRef} className="pixelated absolute inset-0 h-full w-full" />
        <canvas ref={overlayRef} className="pointer-events-none absolute inset-0 h-full w-full" />
        <canvas ref={labelRef} className="absolute inset-0 h-full w-full touch-none" />
        {globe && gameRef.current && <Suspense fallback={null}><GlobeView game={gameRef.current} mode={globe} theme={theme} api={globeApi} {...(terrainRef.current?.geoBounds ? { bounds: terrainRef.current.geoBounds } : {})} /></Suspense>}
        {showFps && <FpsMeter stats={statsRef.current} />}
        {hover && (
          <div
            className="pointer-events-none absolute z-20 flex -translate-y-full items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-popover/95 px-2 py-1 text-xs font-medium text-popover-foreground shadow-md"
            style={{ left: Math.min(hover.x + 14, window.innerWidth - 140), top: hover.y - 10 }}
          >
            <span className="inline-block h-2.5 w-2.5 rounded-sm border border-border" style={{ background: hover.color }} />
            {hover.label}
          </div>
        )}
      </div>

      {/* Top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-2 sm:p-3">
        <div className="flex max-w-full flex-col items-start gap-2">
        <div className="hud-panel pointer-events-auto flex max-w-full flex-nowrap items-center gap-1 whitespace-nowrap px-1.5 py-1 text-sm sm:gap-2 sm:px-2.5">
          {gameRef.current?.empires[ME] && <button aria-label="Your country" onClick={() => { const g = gameRef.current; if (g) setDiplomacy({ cell: Math.max(0, g.capital[ME] ?? 0), target: ME }); }} className="flex min-w-0 shrink items-center gap-1.5 rounded-md px-1 py-0.5 text-left font-semibold hover:bg-muted/60">
            <CountryFlag flag={countryFlag(gameRef.current, gameRef.current.empires[ME])} empire={gameRef.current.empires[ME]} />
            <span className="max-w-[80px] truncate sm:max-w-[140px]">{gameRef.current.empires[ME].name}</span>
          </button>}
          <Clock gameRef={gameRef} start={online ? online.world.sc.startDate : scenario.startDate} paused={online ? false : paused} />
          {phase === "play" && <Button variant="ghost" size="sm" aria-label="Global market" className="gap-1 px-1.5 tabular-nums" onClick={() => setMarketOpen(true)}><Coins />${fmt(Math.floor(snap?.coins ?? 0))}</Button>}
          {!online && <Button variant="ghost" size="icon" aria-label={paused ? "Resume game" : "Pause game"} aria-pressed={paused} onClick={() => setPaused((v) => !v)}>{paused ? <Play /> : <Pause />}</Button>}
          {online && <Button variant="ghost" size="sm" className="gap-1 px-1.5 text-primary" aria-label="Multiplayer" onClick={online.openHub}><Users />{online.code} · {online.playerCount}/10</Button>}
          {phase === "play" && (online ? !!gameRef.current?.empires[ME]?.alive : !gameRef.current?.spectator) && <Button variant="ghost" size="icon" aria-label="Court and command" onClick={() => setLeadersOpen(true)}><Crown /></Button>}
          <Button variant="ghost" size="icon" aria-label="Menu" onClick={() => { setMenuTab("game"); setMenuOpen(true); }}><Menu /></Button>
        </div>
          {(live || status) && <div className="hud-panel pointer-events-auto max-w-full truncate px-2.5 py-1 text-xs font-medium text-primary">{live || status}</div>}
        </div>
        <div className="ml-auto flex w-full max-w-full items-start justify-end gap-2 sm:w-auto">
  <div className="min-w-0 max-w-[22rem] flex-1 sm:w-64 sm:max-w-none sm:flex-none">
          <EventNotifications event={eventQueue[0]} onDismiss={dismissEvent} onReview={(id) => {
            const g = gameRef.current;
            if (!g?.empires[id]?.alive) return;
            dismissEvent();
            setDiplomacy({ cell: Math.max(0, g.capital[id] ?? 0), target: id });
          }} />
          </div>
          {snap && snap.top.length > 0 && (
          <ol aria-label="Top countries" className="hud-panel pointer-events-auto flex min-w-36 max-w-[10.5rem] shrink-0 flex-col px-2 py-1.5 text-xs">
            {snap.top.map((e, i) => (
              <li key={e.id}>
                <button
                  aria-label={`Show ${e.name} on the map`}
                  onClick={() => focusCountry(e.id)}
                  className={`flex w-full items-center gap-2 rounded-sm py-0.5 text-left transition hover:text-primary ${e.me ? "text-primary" : ""}`}
                >
                  <span className="w-3 shrink-0 text-muted-foreground">{i + 1}</span>
                  {gameRef.current?.empires[e.id] && <CountryFlag flag={countryFlag(gameRef.current, gameRef.current.empires[e.id])} empire={gameRef.current.empires[e.id]} />}
                  <span className="min-w-0 flex-1 truncate font-medium">{e.name}</span>
                  <span className="tabular-nums text-muted-foreground">{e.pct.toFixed(1)}%</span>
                </button>
              </li>
            ))}
          </ol>
          )}
        </div>
      </div>

      {snap && incomeOpen && (
        <div className="hud-panel absolute left-2 top-16 z-10 w-56 p-3 text-xs sm:left-3">
          <div className="mb-1 flex items-center justify-between font-semibold uppercase tracking-wider">Income per second<button aria-label="Close income breakdown" onClick={() => setIncomeOpen(false)} className="px-1 text-muted-foreground">×</button></div>
          {snap.incomeParts.map((p) => <div key={p.name} className="flex justify-between"><span>{p.name}</span><span className="tabular-nums">{p.value.toFixed(2)}</span></div>)}
          <div className="flex justify-between"><span>City bonus</span><span className="tabular-nums">×{snap.cityBonus.toFixed(2)}</span></div>
          <div className="flex justify-between"><span>War drag ({Math.round(snap.fatigue)}s at war)</span><span className="tabular-nums">×{snap.drag.toFixed(2)}</span></div>
          <div className="mt-1 flex justify-between border-t border-border pt-1 font-semibold"><span>Total</span><span className="tabular-nums">{snap.income.toFixed(2)}</span></div>
        </div>
      )}

      {/* Bottom bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-3">
        <div className="pointer-events-auto mx-auto flex max-w-md justify-center">
          <button onClick={() => setHudMin((v) => !v)} aria-label={hudMin ? "Show controls" : "Hide controls"} className="hud-panel mb-1 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-primary">{hudMin ? "▲ Show controls" : "▼ Hide"}</button>
        </div>
        <div className={`hud-panel pointer-events-auto mx-auto max-h-[34dvh] max-w-md flex-col gap-1.5 overflow-y-auto px-2.5 py-2 ${hudMin ? "hidden" : "flex"}`}>
          {snap?.crumbling && <div role="alert" className="rounded-md bg-destructive px-2 py-1 text-center text-xs font-semibold text-destructive-foreground">Bankrupt — your front is crumbling. Make peace or win quickly.</div>}
          {snap?.flow && snap.wars.length > 0 && (
            <div className="flex flex-col gap-1">
              {snap.wars.map((w) => {
                const bar = (mine: number, theirs: number, label: string) => {
                  const total = Math.max(1, mine + theirs);
                  return (
                    <div className="flex items-center gap-1.5 text-[10px]">
                      <span className="w-24 truncate text-muted-foreground">{label}</span>
                      <span className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><span className="bg-primary" style={{ width: `${(mine / total) * 100}%` }} /><span className="flex-1 bg-destructive" /></span>
                      <span className="w-20 text-right tabular-nums">{Math.round(mine)} / {Math.round(theirs)}</span>
                    </div>
                  );
                };
                return <div key={w.foe}>{bar(w.attack, w.foeDefense, `Attack ${w.foe}`)}{bar(w.defense, w.foeAttack, `Defend vs ${w.foe}`)}</div>;
              })}
            </div>
          )}
          {phase === "spawn" && !loading && (
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setMapOpen(true)}><MapIcon />New map</Button>
              <Button variant="outline" size="sm" onClick={() => void startTraining()}><GraduationCap />Play tutorial</Button>
              <Button size="sm" aria-pressed={bridgesOn} variant={bridgesOn ? "default" : "outline"} onClick={() => setBridgesOn((v) => !v)}><Layers />Water bridges {bridgesOn ? "on" : "off"}</Button>
              <Button variant="outline" size="sm" onClick={() => {
                const g = gameRef.current;
                if (!g) return;
                spectate(g);
                setGod(true);

                setMsg("God mode: tap two countries to set war or peace");
              }}><Eye />Watch in god mode</Button>
            </div>
          )}
          {(online ? gameRef.current?.combatMode === "tokens" && !!gameRef.current?.empires[ME]?.alive : combat === "tokens" && !gameRef.current?.spectator) && phase === "play" && <ChoiceSelect label="Select army" placeholder="Armies" size="sm" className="w-full" value={selected ?? -1}
            onChange={(v) => setSelected(v < 0 ? null : v)}
            options={[{ value: -1, label: "Armies" }, ...(gameRef.current?.offensives.filter((o) => o.from === ME).map((o) => ({ value: o.id, label: (o.target >= 0 ? gameRef.current?.empires[o.target]?.name : undefined) ?? "Open land", hint: `${formatTroops(o.troops)} troops` })) ?? [])]} />}
          {selected !== null && phase === "play" && (() => {
            const off = gameRef.current?.offensives.find((o) => o.id === selected);
            if (!off) return null;
            const target = off.target >= 0 ? gameRef.current?.empires[off.target]?.name : "open land";
            const btn = "flex-1 rounded-md px-2 py-1.5 text-xs font-semibold uppercase tracking-wider transition";
            const units = gameRef.current?.tokens?.divisions.filter((d) => d.army === off.id) ?? [];
            return (
              <div className="flex flex-col gap-1.5 rounded-md border border-border p-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    {off.beachhead ? "Landing" : off.sector ? "Flank" : gameRef.current?.combatMode === "tokens" ? "Divisions" : "Army"} vs {target} · <span className="font-semibold tabular-nums text-foreground">{formatTroops(off.troops)}</span>
                  </span>
                  <button onClick={() => setSelected(null)} aria-label="Close" className="px-1 text-muted-foreground hover:text-foreground">×</button>
                </div>
                {gameRef.current?.combatMode === "tokens" && units.length > 0 && <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] tabular-nums text-muted-foreground">
                  <span>{units.length} divisions</span>
                  <span>{Math.round(units.reduce((sum, d) => sum + d.readiness, 0) / units.length * 100)}% readiness</span>
                  <span>{units.filter((d) => d.supplied).length}/{units.length} supplied</span>
                  <span>{units.filter((d) => d.recovering).length} recovering</span>
                </div>}
                <div className="flex gap-1.5">
                  <Button size="sm" onClick={() => order("advance")} className={btn} variant={off.order === "advance" ? "default" : "outline"}>Advance</Button>
                  <Button size="sm" onClick={() => order("hold")} className={btn} variant={off.order === "hold" ? "default" : "outline"}>Hold</Button>
                  {gameRef.current?.combatMode === "tokens" && <Button size="sm" onClick={split} className={btn} variant="outline">Split</Button>}
                  <Button size="sm" onClick={withdraw} className={btn} variant="outline">Retreat</Button>
                </div>
                <Button variant="outline" size="sm" onClick={reinforce} className="text-[11px] font-semibold uppercase tracking-wider">
                  Send +{pct}% troops
                </Button>
              </div>
            );
          })()}
          {(online ? !!gameRef.current?.empires[ME]?.alive : !gameRef.current?.spectator) && (<>
          {combat === "flow" ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Allocate {pct}% ({fmt(Math.floor(((snap?.coins ?? 0) * pct) / 100))} dollars)</span>
              <div className="flex flex-1 justify-end gap-1">
                {CONFIG.treasury.allocPresets.map((p) => (
                  <button key={p} aria-pressed={pct === p} onClick={() => setPct(p)} className={`rounded-md px-2 py-1 text-xs font-semibold tabular-nums ${pct === p ? "bg-primary text-primary-foreground" : "border border-border"}`}>{p}%</button>
                ))}
              </div>
              <button onClick={expand} disabled={phase !== "play"} className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-primary-foreground disabled:opacity-40">Expand</button>
            </div>
          ) : (<>
          <div className="flex items-center gap-2">
            <span className="w-11 text-right text-[10px] uppercase tracking-wider text-muted-foreground">Reserve</span>
            <input
              type="range"
              min={0}
              max={40}
              step={5}
              value={reserve}
              onChange={(e) => { trainingSignals.current.reserve = true; setReserveUI(Number(e.target.value)); }}
              className={`hud-range flex-1 ${trainingTarget === "bottom" ? "rounded ring-2 ring-primary ring-offset-2 ring-offset-background" : ""}`}
              aria-label="Percent of troops held in reserve"
              data-tutorial-target={trainingTarget === "bottom" ? "active" : undefined}
            />
            <span className="w-9 text-xs font-semibold tabular-nums">{reserve}%</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-11 text-right text-xs font-semibold tabular-nums">{pct}%</span>
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              value={pct}
              onChange={(e) => setPct(Number(e.target.value))}
              className="hud-range flex-1"
              aria-label="Percent of troops to send"
            />
            <button
              onClick={expand}
              disabled={phase !== "play"}
              className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-primary-foreground transition hover:brightness-110 disabled:opacity-40"
            >
              Expand
            </button>
          </div>
          </>)}
          <div className="grid grid-cols-4 gap-1">
            <Button variant="outline" disabled={phase !== "play"} onClick={() => { const g = gameRef.current; if (!g) return; if (onlineRef.current) { onlineRef.current.send({ type: "bank" }); return; } const result = buildBank(g, 0); toast(typeof result === "string" ? result : `Bank built · ${result} banks · +${(result * 500).toLocaleString("en-US")} coins/day`); }} className="h-auto min-w-0 px-1.5 py-1 text-[10px] font-semibold uppercase">Bank (20k)</Button>
            <button disabled={phase !== "play"} onClick={() => { const g = gameRef.current; if (!g) return; if (onlineRef.current) { onlineRef.current.send({ type: "fort" }); return; } const n = buildForts(g, 0); if (!n) toast((g.empires[0]?.troops ?? 0) < CONFIG.fortCost ? `Need ${(CONFIG.fortCost * 1000).toLocaleString("en-US")} troops` : constructionBlock(g, 0, CONFIG.goods.fortSteel, CONFIG.goods.fortDollars) ?? "No foreign border to fortify"); else { trainingSignals.current.built = true;  let lv = 0; const f = g.fort; if (f) for (let c = 0; c < f.length; c++) if (f[c] > lv && g.owner[c] === 0) lv = f[c]; setFortLvl(lv); toast(`Fortified ${n} positions · level ${lv}/5`); } }} className="truncate rounded-md border border-border px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide hover:text-primary disabled:opacity-40">Fortify{fortLvl ? ` ${fortLvl}/5` : ""} ({(CONFIG.fortCost * 1000).toLocaleString("en-US")})</button>
            <button disabled={phase !== "play"} onClick={() => { const g = gameRef.current; if (!g) return; if (onlineRef.current) { onlineRef.current.send({ type: "city" }); return; } const n = foundTown(g, 0); toast(n ? `Founded ${n}` : (g.empires[0]?.troops ?? 0) < CONFIG.townCost ? `Need ${(CONFIG.townCost * 1000).toLocaleString("en-US")} troops` : constructionBlock(g, 0, CONFIG.goods.citySteel, CONFIG.goods.cityDollars) ?? "No free room for a city"); }} className="truncate rounded-md border border-border px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide hover:text-primary disabled:opacity-40">City ({(CONFIG.townCost * 1000).toLocaleString("en-US")})</button>
            <button disabled={phase !== "play"} onClick={() => { const g = gameRef.current; if (!g) return; if (onlineRef.current) { onlineRef.current.send({ type: "silo" }); return; } const r = buildSilo(g, 0); toast(typeof r === "string" ? r : "Silo built"); }} className="truncate rounded-md border border-border px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide hover:text-primary disabled:opacity-40">Silo ({(CONFIG.missiles.siloCost * 1000).toLocaleString("en-US")})</button>
            <button disabled={phase !== "play"} onClick={() => { const g = gameRef.current; if (!g) return; if (onlineRef.current) { onlineRef.current.send({ type: "sam" }); return; } const r = buildSam(g, 0); toast(typeof r === "string" ? r : "SAM site built"); }} className="truncate rounded-md border border-border px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide hover:text-primary disabled:opacity-40">SAM ({(CONFIG.missiles.samCost * 1000).toLocaleString("en-US")})</button>
            <button disabled={phase !== "play"} aria-pressed={airportPick} onClick={() => { const next = !airportPick; airportRef.current = next; setAirportPick(next); if (next) { patrolRef.current = false; setPatrolPick(false); aimRef.current = false; uiRef.current.aim = null; setAiming(false); toast("Tap your own land to build runways · press Cancel runway when done"); } }} title={`${(AIR.airportCost * 1000).toLocaleString("en-US")} troops + steel and coins · from ${AIR.firstYear} · ${AIR.planesPerRunway} planes per runway`} className={`truncate rounded-md border px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide disabled:opacity-40 ${airportPick ? "border-primary bg-primary text-primary-foreground" : "border-border hover:text-primary"}`}>{airportPick ? "Cancel runway" : `Runway (${gameRef.current ? airportsOf(gameRef.current, onlineRef.current ? meRef.current : 0).length : 0}/${AIR.airportMax})`}</button>
            <button disabled={phase !== "play"} aria-pressed={patrolPick} onClick={() => { const next = !patrolPick; patrolRef.current = next; setPatrolPick(next); if (next) { airportRef.current = false; setAirportPick(false); aimRef.current = false; uiRef.current.aim = null; setAiming(false); toast("Tap enemy land to focus your air force · tap your own land for general cover"); } }} className={`truncate rounded-md border px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide disabled:opacity-40 ${patrolPick ? "border-primary bg-primary text-primary-foreground" : "border-border hover:text-primary"}`}>{patrolPick ? "Cancel patrol" : "Air patrol"}</button>
            <button disabled={phase !== "play" || (aiming !== "single" && (snap?.troops ?? 0) < CONFIG.missiles.cost)} aria-pressed={aiming === "single"} onClick={() => { const next = aiming === "single" ? false : "single" as const; aimRef.current = next; uiRef.current.aim = null; setAiming(next); if (next) toast("Tap the map to choose a missile target"); }} className={`truncate rounded-md border px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide disabled:opacity-40 ${aiming === "single" ? "border-primary bg-primary text-primary-foreground" : "border-border hover:text-primary"}`}>{aiming === "single" ? "Cancel aim" : `Missile (${(CONFIG.missiles.cost * 1000).toLocaleString("en-US")})`}</button>
            <Button variant={aiming === "nuke" ? "default" : "outline"} disabled={phase !== "play" || (aiming !== "nuke" && (snap?.troops ?? 0) < CONFIG.missiles.nukeCost)} aria-pressed={aiming === "nuke"} onClick={() => {
              const g = gameRef.current;
              if (!g) return;
              const next = aiming === "nuke" ? false : "nuke" as const;
              aimRef.current = next; uiRef.current.aim = null; setAiming(next);
              if (next) setMsg("Choose a nuke target");
            }} className="h-auto min-w-0 truncate px-1.5 py-1 text-[10px] font-semibold uppercase">{aiming === "nuke" ? "Cancel nuke" : `Nuke (${CONFIG.missiles.nukeCost / 1000}M)`}</Button>
            <button disabled={phase !== "play"} aria-pressed={autoMissiles} onClick={() => { const g = gameRef.current; if (!g) return; const next = !autoMissiles; if (onlineRef.current) onlineRef.current.send({ type: "autoMissiles", on: next }); else { setAutoMissiles(g, 0, next);  } setAutoMissilesUi(next); }} className={`truncate rounded-md border px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide disabled:opacity-40 ${autoMissiles ? "border-primary bg-primary text-primary-foreground" : "border-border hover:text-primary"}`}>Auto {autoMissiles ? "on" : "off"}</button>
          </div>
          </>)}
          {snap && gameRef.current?.pendingTreaty && (() => { const g = gameRef.current; const tr = g?.pendingTreaty; if (!g || !tr || tr.victor !== ME) return null; const name = g.empires[tr.loser]?.name; return (
            <div className="rounded-md border border-primary p-2 text-xs">
              <div className="mb-1 font-semibold uppercase tracking-wider">{name} awaits peace terms</div>
              <div className="flex gap-1">
                <Button size="sm" className="flex-1" onClick={() => setConference(tr.loser)}>Peace conference</Button>
                <Button size="sm" variant="outline" onClick={() => { if (online) online.send({ type: "fightOn", target: tr.loser }); else delete g.pendingTreaty; }}>Fight on</Button>
              </div>
            </div>); })()}
        </div>
      </div>

      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background">
          <h1 className="text-4xl font-bold uppercase tracking-[0.3em]">Landgrab</h1>
          <div className="text-sm text-muted-foreground">{loading}…</div>
          <Button variant="outline" onClick={() => setMapOpen(true)}><MapIcon />New map</Button>
        </div>
      )}

      {multiplayer && <Suspense fallback={<div className="absolute inset-0 z-[60] flex items-center justify-center bg-background">Connecting multiplayer…</div>}><Multiplayer onSession={handleSession} onGuide={() => setGuideChapter("multiplayer")} onClose={() => { const wasOnline = !!onlineRef.current; setOnline(null); setMultiplayer(false); if (wasOnline) { gameRef.current = null; setLoading("Loading"); setGameKey((k) => k + 1); } const url = new URL(window.location.href); url.searchParams.delete("room"); window.history.replaceState(null, "", url); }} /></Suspense>}
      {(settingsTutorial || (scenario.id === "tutorial" && tutorialVisible)) && !loading && phase !== "lost" && !multiplayer && <div className={menuOpen || mapOpen || leadersOpen || customOpen || studio || diplomacy ? "hidden" : "contents"}><TutorialTracker key={`${gameKey}-${settingsTutorial ? "settings" : "map"}`} {...(settingsTutorial ? { lessons: SETTINGS_LESSONS } : {})} readGame={readTrainingGame} readSignals={readTrainingSignals} onPause={explainTraining} onTarget={targetTraining} onSettings={openTrainingSettings} onGuide={setGuideChapter} onClose={() => { if (settingsTutorial) setSettingsTutorial(false); else setTutorialVisible(false); }} /></div>}
      {guideChapter !== null && <Suspense fallback={<div className="fixed inset-0 z-[110] grid place-items-center bg-background/90">Opening guide…</div>}><TutorialGuide chapter={guideChapter} onClose={() => setGuideChapter(null)} onTraining={() => void startTraining()} /></Suspense>}
      {toolsGuideOpen && <Suspense fallback={<div className="fixed inset-0 z-[110] grid place-items-center bg-background/90">Opening Tools reference…</div>}><ToolsGuide online={!!online} onClose={() => setToolsGuideOpen(false)} onTry={(cmd) => { setToolsGuideOpen(false); openTools(cmd); }} /></Suspense>}

      {customOpen && gameRef.current && (
        <CustomizePanel game={gameRef.current} onChanged={() => { bridgeRepaint.current = true; customizationRevision.current++; setHover(null);  }} onClose={() => setCustomOpen(false)}
          onChangeCountry={(id) => { const g = gameRef.current; if (!g) return; const err = switchCountry(g, id); if (err) { toast(err); return; } setSelected(null); setDiplomacy(null); bridgeRepaint.current = true; customizationRevision.current++; focusCountry(0); setCustomOpen(false);  toast(`You now play as ${g.empires[0].name}`); }} />
      )}
      {titleOpen && !menuOpen && !mapOpen && !multiplayer && !studio && guideChapter === null && !toolsGuideOpen && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-md">
          <div className="flex w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-2 text-center">
            <h1 className="mb-1 cursor-default text-5xl font-black tracking-[0.2em]" onClick={clickToolsTitle}>LANDGRAB</h1>
            <p className="mb-4 text-sm text-muted-foreground">Grand strategy &amp; historical conquest</p>
            <Button size="lg" onClick={() => setTitleOpen(false)}><Play />Play</Button>
            <Button variant="outline" onClick={() => { setTitleOpen(false); setMapTab("new"); setMapOpen(true); }}><MapIcon />Maps</Button>
            <Button variant="outline" onClick={() => { setTitleOpen(false); void startTraining(); }}><GraduationCap />Tutorial</Button>
            <Button variant="outline" onClick={() => { setTitleOpen(false); setMenuTab("display"); setMenuOpen(true); }}><Layers />Settings</Button>
            <Button variant="outline" onClick={() => { setTitleOpen(false); setMultiplayer(true); }}><Play />Multiplayer</Button>
          </div>
          {perfAsk && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60">
              <div role="dialog" aria-modal="true" aria-labelledby="perf-title" className="hud-panel flex w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-2 p-4 text-center">
                <h2 id="perf-title" className="text-lg font-semibold">Choose performance</h2>
                <p className="text-sm text-muted-foreground">Pick what suits your device. You can change it later in Menu → Display.</p>
                <Button variant="outline" onClick={() => choosePerf("low")}>Low performance — smoothest</Button>
                <Button variant="outline" onClick={() => choosePerf("medium")}>Medium performance</Button>
                <Button onClick={() => choosePerf("high")}>High performance — full detail</Button>
              </div>
            </div>
          )}
          {tutorialAsk && !perfAsk && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/60">
              <div role="dialog" aria-modal="true" aria-labelledby="ask-title" className="hud-panel flex w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-2 p-4 text-center">
                <h2 id="ask-title" className="text-lg font-semibold">Welcome to Landgrab!</h2>
                <p className="text-sm text-muted-foreground">Would you like to play the tutorial?</p>
                <Button onClick={() => { closeAsk(); setTitleOpen(false); void startTraining(); }}><GraduationCap />Play tutorial</Button>
                <Button variant="outline" onClick={closeAsk}>Maybe later</Button>
              </div>
            </div>
          )}
        </div>
      )}
      {toolsUnlocked && <DevConsole game={gameRef.current} actor={ME} online={online} open={toolsOpen} initial={toolsInitial} onOpen={openTools} onClose={() => setToolsOpen(false)} onGuide={() => { setToolsOpen(false); setToolsGuideOpen(true); }} onEffects={applyDevEffects} />}
      {toolsUnlockOpen && <div className="absolute inset-0 z-[130] flex items-center justify-center bg-background/80 p-4 backdrop-blur-md">
        <form role="dialog" aria-modal="true" aria-labelledby="tools-unlock-title" className="hud-panel flex w-80 max-w-full flex-col gap-3 p-5" onSubmit={(e) => { e.preventDefault(); unlockTools(); }}>
          <div className="flex items-center gap-2"><Terminal className="text-primary" /><h2 id="tools-unlock-title" className="text-lg font-semibold">Tools</h2></div>
          <p className="text-sm text-muted-foreground">Enter the Tools code to unlock the command console and guide for this tab.</p>
          <input autoFocus type="password" aria-label="Tools code" autoComplete="off" value={toolsCode} onChange={(e) => { setToolsCode(e.target.value); setToolsError(""); }} className="rounded-md border border-input bg-background px-3 py-2 font-mono text-sm text-foreground outline-none focus:ring-2 focus:ring-ring" />
          {toolsError && <p role="alert" className="text-xs text-destructive">{toolsError}</p>}
          <Button type="submit" disabled={!toolsCode}>Unlock Tools</Button>
          <Button type="button" variant="ghost" onClick={() => setToolsUnlockOpen(false)}>Cancel</Button>
        </form>
      </div>}
      {replayOpen && recordingRef.current && <Suspense fallback={<div className="fixed inset-0 z-[120] grid place-items-center bg-background">Opening timelapse…</div>}><TimelapseModal live={replaySnapshot(recordingRef.current)} onClose={() => setReplayOpen(false)} /></Suspense>}
      {menuOpen && (
        <div className={`absolute inset-0 z-50 flex items-center justify-center ${menuTab === "tools" ? "bg-background/25" : "bg-background/70 backdrop-blur-sm"}`}>
          <div role="dialog" aria-modal="true" aria-labelledby="menu-title" className="hud-panel flex max-h-[80dvh] w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-1.5 overflow-y-auto overscroll-contain p-3 [&>button]:h-8 [&>button]:shrink-0 [&>button]:text-xs">
            <h2 id="menu-title" className="text-center text-base font-semibold">{menuTab === "display" ? "Settings" : menuTab === "guide" ? "Guide" : menuTab === "tools" ? "Tools" : "Menu"}</h2>
            <Button onClick={() => { if (menuTab !== "game") setMenuTab("game"); else setMenuOpen(false); }}><X />Return</Button>
            {menuTab === "game" && toolsUnlocked && <Button variant="outline" onClick={() => setMenuTab("tools")}><Terminal />Tools</Button>}
            {menuTab === "game" && online ? <>
                <Button variant="outline" disabled={!gameRef.current} onClick={() => { setMenuOpen(false); setGlobe(globe ? null : "globe"); }}><Globe2 />{globe ? "Flat map" : "Globe view"}</Button>
                <Button variant="outline" onClick={() => { setMenuOpen(false); online.openHub(); }}><Users />Players &amp; chat</Button>
                <Button variant="outline" onClick={() => setMenuTab("display")}><Layers />Settings</Button>
                <Button variant="outline" onClick={() => setMenuTab("guide")}><BookOpen />Guide</Button>
                <Button variant="outline" onClick={() => { setMenuOpen(false); online.leave(); }}><X />Leave game</Button>
            </> : menuTab === "game" ? <>
                <Button variant="outline" disabled={!gameRef.current} onClick={() => { setMenuOpen(false); setGlobe(globe ? null : "globe"); }}><Globe2 />{globe ? "Flat map" : "Globe view"}</Button>
                <Button variant="outline" disabled={!recordingRef.current?.frames.length} onClick={() => { recordingRef.current?.capture(true); setMenuOpen(false); setReplayOpen(true); }}><Play />Timelapse</Button>
                <Button variant="outline" disabled={phase !== "play" || scenario.id === "tutorial"} onClick={() => { void storeGame("manual"); }}><Save />Save game</Button>
                <Button variant="outline" onClick={() => { setPaused(false); setMenuOpen(false); restart(); }}><RotateCcw />Restart map</Button>
                <Button variant="outline" onClick={() => { setMapTab("new"); setMapOpen(true); }}><MapIcon />Maps</Button>
                <Button variant="outline" onClick={() => { setMenuOpen(false); setStudio({}); }}><PenTool />Map editor</Button>
                <Button variant="outline" onClick={() => { setMenuOpen(false); setMultiplayer(true); }}><Play />Multiplayer</Button>
                <Button variant="outline" onClick={() => setMenuTab("display")}><Layers />Settings</Button>
                <Button variant="outline" onClick={() => setMenuTab("guide")}><BookOpen />Guide</Button>
                <Button variant="outline" onClick={() => { setMenuOpen(false); setTitleOpen(true); }}><X />Exit to title</Button>
            </> : menuTab === "guide" ? <>
                <Button variant="outline" onClick={() => void startTraining()}><GraduationCap />Play tutorial</Button>
                {scenario.id === "tutorial" && !tutorialVisible && <Button variant="outline" onClick={() => { setTutorialVisible(true); setMenuOpen(false); }}><GraduationCap />Resume lessons</Button>}
                <Button variant="outline" onClick={() => { trainingSignals.current.settings = true; setSettingsTutorial(true); setMenuOpen(false); }}><GraduationCap />Settings tutorial</Button>
                {(settingsTutorial || (scenario.id === "tutorial" && tutorialVisible)) && <Button variant="secondary" onClick={() => setMenuOpen(false)}><GraduationCap />Return to lesson</Button>}
                <Button variant="outline" onClick={() => { setMenuOpen(false); setGuideChapter("basics"); }}><BookOpen />Game guide</Button>
                <Button variant="outline" onClick={() => { setMenuOpen(false); setGuideChapter("settings"); }}><BookOpen />Settings guide</Button>
            </> : menuTab === "tools" ? <ToolsPanel game={gameRef.current} online={!!online} onCommand={openTools} onGuide={() => { setMenuOpen(false); setToolsGuideOpen(true); }} /> : <>
              <input aria-label="Search settings" placeholder="Search settings…" value={sQuery} onChange={(e) => setSQuery(e.target.value)} className="rounded-md border border-border bg-background px-2 py-1 text-sm" />
              {!sQuery && <div className="grid grid-cols-4 gap-1" role="tablist" aria-label="Settings sections">{(["game", "map", "military", "advanced"] as const).map((t) => <Button key={t} size="sm" role="tab" aria-selected={sTab === t} className="px-1 text-[11px] capitalize" variant={sTab === t ? "default" : "outline"} onClick={() => { setSTab(t); try { localStorage.setItem("settingsTab", t); } catch { /* ignore */ } }}>{t}</Button>)}</div>}
              {!online && sTab === "game" && !sQuery && <>
              <h3 className="px-1 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Game rules</h3>
              <div className="flex flex-col gap-1.5">
                <Button variant={god ? "default" : "outline"} onClick={() => setGod((v) => !v)}><Sparkles />God mode {god ? "on" : "off"}</Button>
                <Button aria-pressed={cultures} variant={cultures ? "default" : "outline"} onClick={() => setCultures((v) => !v)}><Flame />Rebellions {cultures ? "on" : "off"}</Button>
                <label className="flex items-center justify-between gap-2 text-sm">Chaos Mode
                  <Switch aria-label="Chaos Mode" checked={chaos} onCheckedChange={setChaos} />
                </label>
                <label className="flex items-center justify-between gap-2 text-sm">Globe View
                  <Switch aria-label="Globe View" checked={globe === "globe"} onCheckedChange={(on) => setGlobe(on ? "globe" : null)} />
                </label>
                <label className="flex flex-col gap-1 text-sm">Army counters
                  <ChoiceSelect label="Army counters" value={density} onChange={setDensity} className="w-full" options={[{ value: "high", label: "High" }, { value: "standard", label: "Standard" }, { value: "low", label: "Low" }] as const} />
                </label>
                <Button aria-pressed={bridgesOn} variant={bridgesOn ? "default" : "outline"} onClick={() => setBridgesOn((v) => !v)}><Layers />Water bridges {bridgesOn ? "on" : "off"}</Button>
                {bridgesOn && <label className="flex flex-col gap-1 text-sm">Show bridges
                  <ChoiceSelect label="Show bridges" value={showBridges} onChange={setShowBridges} className="w-full" options={[{ value: "off", label: "Off" }, { value: "faint", label: "Faint" }, { value: "full", label: "Full" }] as const} />
                </label>}
                <label className="flex items-center justify-between gap-2 text-sm">Combat
                  <ChoiceSelect<CombatMode> label="Combat mode" value={combat} onChange={setCombat} className="w-28" options={[{ value: "flow", label: "Flow" }, { value: "fronts", label: "Fronts" }, { value: "tokens", label: "Tokens" }]} />
                </label>
                {combat === "flow" && <label className="flex items-center justify-between gap-2 text-sm">Pace
                  <ChoiceSelect<FlowPace> label="Flow pace" value={pace} onChange={setPace} className="w-28" options={(Object.keys(CONFIG.flowPaces) as FlowPace[]).map((p) => ({ value: p, label: p }))} />
                </label>}
                <div className="grid grid-cols-5 gap-1">{[0.5, 1, 2, 4, 8].map((n) => <Button key={n} size="sm" aria-label={`Speed ${n}x`} aria-pressed={speed === n} variant={speed === n ? "default" : "outline"} onClick={() => setSpeed(n)}>{n}×</Button>)}</div>
              </div>
              </>}
              {!sQuery && sTab === "game" && <div className="flex flex-col gap-1.5"><label className="flex items-center justify-between gap-2 text-sm">Dark theme
                  <Switch aria-label="Dark theme" checked={theme === "dark"} onCheckedChange={(on) => setTheme(on ? "dark" : "light")} />
                </label></div>}
              {(sQuery || sTab === "map" || sTab === "military") && <DisplaySettingsPanel section={sTab === "military" ? "military" : "map"} query={sQuery} value={display} onChange={(value) => { trainingSignals.current.display = true; setDisplay(value); }} />}
              {!sQuery && sTab === "advanced" && <div className="flex flex-col gap-1.5">
                <span className="px-1 text-[10px] uppercase tracking-wider text-muted-foreground">Performance</span>
                <div className="grid grid-cols-3 gap-1" role="group" aria-label="Performance">
                  {([["low", "Smooth"], ["medium", "Balanced"], ["high", "Best looking"]] as const).map(([t, name]) => <Button key={t} size="sm" aria-label={t} variant={perfTier === t ? "default" : "outline"} onClick={() => choosePerf(t)}>{name}</Button>)}
                </div>
                <span className="px-1 text-[11px] text-muted-foreground">{perfTier === "low" ? "For slow phones and laptops: fewer details, smoothest play." : perfTier === "medium" ? "A mix of good looks and smooth play." : "All details on. Best on fast devices."}</span>
                {scenario.id === "europe1939" && (
                  <div className="flex flex-col gap-1.5 border-t border-border pt-2">
                    <span className="px-1 text-[10px] uppercase text-muted-foreground">Map style</span>
                    <div className="flex gap-1">
                      <Button size="sm" variant={mapStyle === "national" ? "default" : "outline"} onClick={() => setMapStyle("national")}><Layers />National</Button>
                      <Button size="sm" variant={mapStyle === "political1939" ? "default" : "outline"} onClick={() => setMapStyle("political1939")}><MapIcon />1939 atlas</Button>
                    </div>
                  </div>
                )}
                {!online && <MapSizeControl confirm={confirm} />}
                <label className="flex items-center justify-between gap-2 text-sm">Debug overlay
                  <Switch aria-label="Debug overlay" checked={debug} onCheckedChange={setDebug} />
                </label>
                <label className="flex items-center justify-between gap-2 text-sm">FPS meter
                  <Switch aria-label="FPS meter" checked={showFps} onCheckedChange={setShowFps} />
                </label>
              </div>}
            </>}
          </div>
        </div>
      )}
      {god && !menuOpen && !mapOpen && phase === "play" && gameRef.current && (() => {
        const g = gameRef.current;
        // Option lists only re-render when the set of countries changes, not on every HUD refresh.
        const aliveKey = g.empires.filter((e) => e.alive && e.cells > 0).map((e) => `${e.id}\u0001${e.name}\u0001${e.isPlayer ? 1 : 0}`).join("\u0002");
        const sel = (v: number | null, set: (n: number | null) => void, label: string) => <CountrySelect value={v} onChange={set} label={label} optionsKey={aliveKey} />;
        const act = (fn: typeof godWar) => { if (godA !== null && godB !== null) reportAction(fn(g, godA, godB)); };
        const ready = godA !== null && godB !== null && godA !== godB;
        const wars = currentWars(g);
        const allies = currentAlliances(g);
        if (godMin) return (
          <div className="hud-panel absolute left-2 top-20 flex items-center gap-2 px-2 py-1 text-xs sm:left-3">
            <Sparkles className="h-3.5 w-3.5" /><span className="font-semibold">God</span>
            <span className="text-muted-foreground">{godTool === "pick" ? "Select" : godTool}</span>
            <button onClick={() => setGodMin(false)} className="px-1 font-semibold">Open</button>
            <button aria-label="Close god mode" onClick={() => setGod(false)} className="px-1 text-muted-foreground">×</button>
          </div>
        );
        return (
        <div className="hud-panel absolute left-2 top-20 flex max-h-[60vh] w-64 flex-col gap-2 overflow-y-auto p-3 text-xs sm:left-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 font-semibold uppercase tracking-wider"><Sparkles className="h-3.5 w-3.5" />God mode</span>
              <span className="flex gap-1"><button aria-label="Hide god mode panel" onClick={() => setGodMin(true)} className="px-1 text-muted-foreground hover:text-foreground">–</button><button aria-label="Close god mode" onClick={() => setGod(false)} className="px-1 text-muted-foreground hover:text-foreground">×</button></span>
            </div>
            {!!terrainRef.current?.setupWarnings?.length && (
              <div className="rounded-md border border-border bg-muted/40 p-2 text-[11px] text-muted-foreground">
                <div className="mb-1 font-semibold text-foreground">Border data warnings</div>
                {terrainRef.current.setupWarnings.map((w) => <p key={w}>{w}</p>)}
              </div>
            )}
            {sel(godA, setGodA, "First country")}
            {sel(godB, setGodB, "Second country")}
            {godA !== null && g.empires[godA] && (
              <div className="rounded-md border border-border bg-muted/40 p-2 text-[11px]">
                <div className="truncate font-semibold">{g.empires[godA].name}</div>
                <div className="text-muted-foreground">{Math.round(g.empires[godA].troops).toLocaleString()} troops{g.combatMode !== "tokens" ? ` · $${Math.round(g.treasury.coins[godA] ?? 0).toLocaleString()}` : ""} · {g.empires[godA].cells} land</div>
                {!g.spectator && godA !== 0 && <Button size="sm" variant="outline" className="mt-1 h-7 w-full" onClick={() => { const err = switchCountry(g, godA); if (err) { toast(err); return; } setGodA(0); setGodB(null); bridgeRepaint.current = true; customizationRevision.current++; toast(`You now play as ${g.empires[0].name}`); }}>Possess this country</Button>}
              </div>
            )}
            <div className="grid grid-cols-4 gap-1">
              {([["war", "War"], ["land", "Land"], ["power", "Powers"], ["army", "Army"]] as const).map(([k, l]) => (
                <Button key={k} size="sm" className="h-7 px-1 text-[11px]" variant={godTab === k ? "default" : "outline"} onClick={() => setGodTab(k)}>{l}</Button>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-1">
              {([["pick", "Select"], ["paint", "Paint"], ["smite", "Smite"], ["plague", "Plague"]] as const).map(([k, l]) => (
                <Button key={k} size="sm" className="h-7 px-1 text-[11px]" variant={godTool === k ? "secondary" : "ghost"} onClick={() => setGodTool(k)}>{l}</Button>
              ))}
            </div>
            {godTool !== "pick" && (
              <label className="flex items-center justify-between gap-2 text-muted-foreground">
                {godTool === "paint" ? "Drag on the map to paint" : godTool === "smite" ? "Tap to strike" : "Drag to spread plague"}
                {godTool !== "smite" && <ChoiceSelect label="Brush size" size="sm" value={godBrush} onChange={setGodBrush} className="w-16" options={[1, 3, 5, 8].map((v) => ({ value: v, label: `${v}` }))} />}
              </label>
            )}
            {godTab === "war" && <>
            <label className="flex items-center justify-between gap-2 text-muted-foreground">
              Minimum war length
              <ChoiceSelect label="Minimum war length" size="sm" value={godWarSecs} onChange={setGodWarSecs} className="w-24"
                options={[0, 30, 60, 120, 300, 600].map((s) => ({ value: s, label: s === 0 ? "None" : s < 60 ? `${s}s` : `${s / 60} min` }))} />
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <Button size="sm" variant="destructive" disabled={!ready} onClick={() => act(godWar)}>War</Button>
              <Button size="sm" disabled={!ready} onClick={() => act(godAlly)}>Ally</Button>
              <Button size="sm" variant="outline" disabled={!ready} onClick={() => act(godPeace)}>Peace</Button>
              <Button size="sm" variant="outline" disabled={!ready} onClick={() => act(godBreak)}>Break ally</Button>
              <Button size="sm" variant="destructive" onClick={() => reportAction(godWorldWar(g))}>World war</Button>
              <Button size="sm" variant="outline" onClick={() => reportAction(godWorldPeace(g))}>World peace</Button>
            </div>
            </>}
            {godTab === "land" && (
              <div className="grid grid-cols-2 gap-1.5">
                <Button className="col-span-2" size="sm" variant="destructive" disabled={!ready} onClick={() => { reportAction(godAnnex(g, godA!, godB!)); setGodB(null); bridgeRepaint.current = true; }}>First annexes second</Button>
                <Button size="sm" variant="outline" disabled={godA === null} onClick={() => { reportAction(godFortify(g, godA!, true)); bridgeRepaint.current = true; }}>Fortify all</Button>
                <Button size="sm" variant="outline" disabled={godA === null} onClick={() => { reportAction(godFortify(g, godA!, false)); bridgeRepaint.current = true; }}>Raze forts</Button>
              </div>
            )}
            {godTab === "army" && (
              <div className="grid grid-cols-3 gap-1.5">
                {[1000, 10000, 50000].map((n) => <Button key={n} size="sm" variant="outline" disabled={godA === null} onClick={() => reportAction(godTroops(g, godA!, n))}>+{n / 1000}k</Button>)}
                <Button size="sm" variant="destructive" disabled={godA === null} onClick={() => reportAction(godTroops(g, godA!, -Math.ceil(g.empires[godA!]?.troops ?? 0) * 0.5))}>−50%</Button>
                {g.combatMode !== "tokens" && <><Button size="sm" variant="outline" disabled={godA === null} onClick={() => reportAction(godCoins(g, godA!, 1000))}>+1k dollars</Button>
                <Button size="sm" variant="destructive" disabled={godA === null} onClick={() => reportAction(godCoins(g, godA!, null))}>Bankrupt</Button></>}
              </div>
            )}
            {godTab === "power" && godA !== null && (
              <div className="grid grid-cols-2 gap-1.5">
                {gameRef.current?.cultures && <Button size="sm" variant="outline" disabled={!cultures} onClick={() => reportAction(godIncite(g, godA))}><Flame />Incite</Button>}
                {gameRef.current?.cultures && <Button size="sm" variant="outline" onClick={() => reportAction(godSuppress(g, godA))}>Calm</Button>}
                <Button className="col-span-2" size="sm" variant="destructive" disabled={!cultures} onClick={() => reportAction(godRevolt(g, godA))}><Flame />Start revolution</Button>
              </div>
            )}
            {wars.length > 0 && (
              <div className="border-t border-border pt-2">
                <div className="mb-1 text-[10px] uppercase text-muted-foreground">Wars</div>
                {wars.map(([a, b]) => <div key={`w${a}-${b}`} className="truncate">{g.empires[a].name} vs {g.empires[b].name}</div>)}
              </div>
            )}
            {allies.length > 0 && (
              <div className="border-t border-border pt-2">
                <div className="mb-1 text-[10px] uppercase text-muted-foreground">Alliances ({allies.length})</div>
                {allies.slice(0, 12).map(([a, b]) => <div key={`a${a}-${b}`} className="truncate">{g.empires[a].name} + {g.empires[b].name}</div>)}
              </div>
            )}
          </div>
        );
      })()}
      {diplomacy !== null && gameRef.current && <DiplomacyModal game={gameRef.current} target={diplomacy.target} me={ME}
        onPeace={() => { setConference(diplomacy.target); setDiplomacy(null); }}
        {...(online ? { act: (a: Parameters<OnlineSession["send"]>[0]) => { online.send(a); return "Order sent"; } } : { onCustomize: () => setCustomOpen(true), onFlagChanged: () => { bridgeRepaint.current = true; customizationRevision.current++; setHover(null);  } })}
        onClose={() => setDiplomacy(null)} onResult={reportAction} onWar={(via = "border") => {
        const g = gameRef.current;
        if (!g) return;
        if (online) {
          let target = g.owner[diplomacy.cell] === diplomacy.target ? diplomacy.cell : -1;
          for (let c = 0; target < 0 && c < g.owner.length; c++) if (g.owner[c] === diplomacy.target) target = c;
          if (target >= 0) { (uiRef.current.pending ??= []).push({ cell: target, target: diplomacy.target, sea: via === "sea", at: performance.now(), fronts: frontsAgainst(g, online.me, diplomacy.target) }); online.send({ type: "attack", cell: target, share: pct / 100, via }); setMsg(via === "sea" ? "Landing ordered" : "Attack ordered"); }
          return;
        }
        // Attack the country the dialog was opened for, even if the tapped cell changed hands.
        let cell = g.owner[diplomacy.cell] === diplomacy.target ? diplomacy.cell : -1;
        for (let c = 0; cell < 0 && c < g.owner.length; c++) if (g.owner[c] === diplomacy.target) cell = c;
        if (cell < 0) { setMsg("That country no longer holds land"); return; }
        if (via !== "sea") g.flow.target = null;
        reportAction(playerTap(g, cell, pct / 100, undefined, via));
      }} />}
      {conference !== null && gameRef.current && <PeaceConference key={`${gameKey}-${ME}-${conference}`} game={gameRef.current} victor={ME} loser={conference}
        onClose={() => { setConference(null); bridgeRepaint.current = true; customizationRevision.current++; }} onResult={reportAction}
        {...(online ? { act: (terms: import("@/game/peace").PeaceTerm[]) => online.send({ type: "peaceConference", target: conference, terms }) } : {})} />}
      {snap && !online && gameRef.current?.phase === "play" && gameRef.current.leaders?.stirner?.pending?.empire === 0 && gameRef.current.leaders.stirner.nomad && !gameRef.current.spectator
        && <StirnerOffer game={gameRef.current} onResult={(t) => { reportAction(t); setSnap((v) => v ? { ...v } : v); }} />}
      {leadersOpen && gameRef.current && <LeadersPanel game={gameRef.current} me={ME} {...(online ? { act: (a: Parameters<OnlineSession["send"]>[0]) => { online.send(a); return "Order sent"; } } : {})} onClose={() => setLeadersOpen(false)} onResult={reportAction} />}
      {walk && gameRef.current && terrainRef.current && <Suspense fallback={null}><WalkWorld game={gameRef.current} terrain={terrainRef.current} at={walk} onExit={() => { setWalk(null); setPaused(walkResume.current); }} /></Suspense>}
      {marketOpen && gameRef.current && <MarketModal game={gameRef.current} me={ME} onAimVoid={() => { setMarketOpen(false); aimRef.current = "void"; uiRef.current.aim = null; setAiming("void"); setMsg("Choose a Void Nuke target"); }} onClose={() => setMarketOpen(false)} onResult={reportAction} {...(online ? { onOrder: (order: Parameters<OnlineSession["send"]>[0]) => { online.send(order); return "Trade order sent"; } } : {})} />}
      {mapOpen && (
        <div className="absolute inset-0 z-[60] flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="map-title" className="hud-panel flex max-h-[80dvh] w-full max-w-sm flex-col gap-2 overflow-hidden p-3">
            <div className="flex items-center justify-between"><h2 id="map-title" className="text-base font-semibold">Maps</h2><Button variant="ghost" size="icon" aria-label="Close map options" onClick={() => setMapOpen(false)}><X /></Button></div>
            <div role="tablist" className="grid shrink-0 grid-cols-3 gap-1">
              {([["new", "Maps"], ["saved", "Saved"], ["recent", "Recent"]] as const).map(([id, label]) => (
                <Button key={id} role="tab" aria-selected={mapTab === id} size="sm" variant={mapTab === id ? "default" : "outline"} className="px-1 text-xs" onClick={() => { setMapTab(id); if (id === "saved" || id === "recent") refreshSaves(); }}>{label}</Button>
              ))}
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain pr-1 [&>button]:h-8 [&>button]:shrink-0 [&>button]:text-xs">
            {mapTab === "saved" && <SavedGames kind="manual" saves={saves} busy={saveBusy} onResume={(id) => void resumeSave(id)} onDelete={(m) => void removeSave(m)} />}
            {mapTab === "recent" && <SavedGames kind="auto" saves={saves} busy={saveBusy} onResume={(id) => void resumeSave(id)} onDelete={(m) => void removeSave(m)} />}
            {mapTab === "new" && <>
            <Button onClick={() => setRandomOpen(true)}><Dices />Random world</Button>
            <Button variant="outline" onClick={() => { setMapOpen(false); setMenuOpen(false); setStudio({}); }}><PenTool />Create your own map</Button>
            {myMaps.length > 0 && <div className="flex flex-col gap-1.5 border-b border-border pb-3">
              <span className="text-[10px] uppercase text-muted-foreground">Your maps</span>
              {myMaps.map((m) => (
                <div key={m.id} className="flex gap-1.5">
                  <Button variant={scenario.custom?.id === m.id ? "default" : "outline"} className="min-w-0 flex-1 justify-start truncate" onClick={async () => {
                    const { customScenario } = await import("@/game/customMap");
                    setMapOpen(false); setMenuOpen(false); setPaused(false); setScenario(customScenario(m)); restart();
                  }}><Play />{m.name || "Untitled map"}</Button>
                  <Button variant="outline" size="icon" aria-label={`Edit ${m.name}`} onClick={() => { setMapOpen(false); setMenuOpen(false); setStudio({ map: m }); }}><PenTool /></Button>
                </div>
              ))}
            </div>}
            {[...SCENARIOS, ...FREEPLAY_SCENARIOS].map((option) => <Button key={option.id} variant={option.id === scenario.id ? "default" : "outline"} className="justify-between" onClick={() => {
              if (option.id === "tutorial") { void startTraining(); return; }
              setMapOpen(false); setMenuOpen(false); setPaused(false); setScenario(option); restart();
            }}><span className="truncate">{option.name}</span></Button>)}
            </>}
            </div>
          </div>
        </div>
      )}

      {randomOpen && <Suspense fallback={null}><RandomizerModal onClose={() => setRandomOpen(false)} onPlay={async (m) => {
        const { customScenario } = await import("@/game/customMap");
        setRandomOpen(false); setMapOpen(false); setMenuOpen(false); setPaused(false); setScenario(customScenario(m)); restart();
      }} /></Suspense>}

      {studio && (
        <Suspense fallback={<div className="fixed inset-0 z-[80] flex items-center justify-center bg-background text-sm text-muted-foreground">Opening the map studio…</div>}>
          <MapStudio initialMap={studio.map} onClose={() => setStudio(null)} onPlay={(sc) => {
            setStudio(null); setMapOpen(false); setMenuOpen(false); setPaused(false); setScenario(sc); restart();
          }} />
        </Suspense>
      )}

      {!online && !replayOpen && (phase === "won" || phase === "lost") && (
        <div className="absolute inset-0 z-[90] flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="game-end-title" className="hud-panel flex max-h-[90dvh] w-96 max-w-full flex-col items-center gap-4 overflow-y-auto px-6 py-8 text-center">
            <h2 id="game-end-title" className="text-3xl font-bold uppercase tracking-[0.2em]">
              {phase === "won" ? "Victory" : "Defeated"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {phase === "won"
                ? `You hold ${snap?.landPct.toFixed(0)}% of the land.`
                : "Your empire has fallen."}
            </p>
            <Button variant="outline" onClick={() => { recordingRef.current?.capture(true); setReplayOpen(true); }}><Play />Timelapse</Button>
            {phase === "lost" && <div className="flex w-full flex-col gap-2">
              <Button disabled={!gameRef.current?.empires.some((e) => e.id !== 0 && e.alive && e.cells > 0)} onClick={() => setDefeatChoosing(true)}><Crown />Switch country</Button>
              {defeatChoosing && <>
                <CountrySelect label="Choose country" value={defeatCountry} onChange={setDefeatCountry}
                  optionsKey={(gameRef.current?.empires ?? []).filter((e) => e.id !== 0 && e.alive && e.cells > 0).map((e) => `${e.id}\u0001${e.name}\u00010`).join("\u0002")} />
                <Button disabled={defeatCountry === null} onClick={() => { if (defeatCountry !== null) continueAfterDefeat(defeatCountry); }}><Play />Play as selected country</Button>
              </>}
              <Button variant="outline" onClick={() => continueAfterDefeat(null)}><Eye />Spectate</Button>
            </div>}
            <Button variant="outline" onClick={() => restart()}><RotateCcw />Play again</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col leading-tight">
      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
    </div>
  );
}

function fmt(n: number) {
  return n >= 10000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

const CountrySelect = memo(function CountrySelect({ value, onChange, label, optionsKey }: { value: number | null; onChange: (n: number | null) => void; label: string; optionsKey: string }) {
  const options = useMemo(() => (optionsKey ? optionsKey.split("\u0002") : []).map((row) => {
    const [id, name, me] = row.split("\u0001");
    return { id: Number(id), name, me: me === "1" };
  }).sort((a, b) => a.name.localeCompare(b.name)), [optionsKey]);
  return (
    <ChoiceSelect label={label} placeholder={label} size="sm" className="w-full" value={value ?? -1} onChange={(v) => onChange(v < 0 ? null : v)}
      options={[{ value: -1, label }, ...options.map((e) => ({ value: e.id, label: e.name ?? "", hint: e.me ? "(you)" : undefined }))]} />
  );
});

/** In-game calendar: one day per simulation tick, starting on the scenario's date. */
function Clock({ gameRef, start, paused }: { gameRef: React.RefObject<GameState | null>; start?: string | undefined; paused: boolean }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const iv = window.setInterval(() => setTick(gameRef.current?.tick ?? 0), 100);
    return () => clearInterval(iv);
  }, [gameRef]);
  if (!start) return null;
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + tick);
  const label = `${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })} ${d.getUTCFullYear()}`;
  return <div className={`min-w-[6.5rem] text-center font-mono text-xs tabular-nums ${paused ? "text-muted-foreground" : ""}`} aria-label="Date">{label}{paused ? " ⏸" : ""}</div>;
}
