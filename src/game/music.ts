import ambient from "@/assets/audio/ambient.mp3.asset.json";
import ww2 from "@/assets/audio/ww2.mp3.asset.json";
import coldwar from "@/assets/audio/coldwar.mp3.asset.json";
import vietnam from "@/assets/audio/vietnam-intro.mp3.asset.json";

export interface Soundtrack { url: string; title: string; credit: string; source: string }
const modern: Soundtrack = { url: ambient.url, title: "World Map", credit: "Scott Elliott · CC BY 4.0 · 2018", source: "https://opengameart.org/content/world-map-1" };
const radio1939: Soundtrack = { url: ww2.url, title: "Washington radio · 21 September 1939", credit: "WJSV broadcast · Public-domain archive · Music and speech", source: "https://archive.org/details/CompleteBroadcastDay" };
const address1961: Soundtrack = { url: coldwar.url, title: "JFK inaugural address · 20 January 1961", credit: "U.S. government recording · Public domain · Speech", source: "https://archive.org/details/JFK_Inaugural_Address_19610120" };
const vietnam1968: Soundtrack = { url: vietnam.url, title: "Ready to Strike · 1968 opening", credit: "U.S. Army · Public-domain government film · 30-second excerpt", source: "https://archive.org/details/81964USArmyReadyToStrike" };

export function soundtrack(source?: string): Soundtrack | undefined {
  if (source === "vietnam1968") return vietnam1968;
  if (source === "coldWar1961") return address1961;
  if (source === "atlantic1939" || source === "europe1939") return radio1939;
  if (!source || ["modern", "worldModern", "eurasia", "atlanticModern", "southeastAsia", "oceania", "africaModern", "asiaModern", "americas", "britishIsles", "usaStates"].includes(source)) return modern;
  return undefined; // Never pass off a later recording as period music.
}