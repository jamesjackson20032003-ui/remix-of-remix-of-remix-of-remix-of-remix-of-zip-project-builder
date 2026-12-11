# Boundary sources

- UK constituent countries: Office for National Statistics, Countries December 2024 Boundaries UK BUC (500 m), Open Government Licence v3.0; contains OS data © Crown copyright and database right 2024. https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/Countries_December_2024_Boundaries_UK_BUC/FeatureServer . Used for modern England, Wales, Scotland and Northern Ireland, not medieval internal divisions.

- Germany states: https://github.com/isellsoap/deutschlandGeoJSON, `2_bundeslaender/4_niedrig.geo.json` (Open Data Commons Open Database License). Modern state boundaries are used to reconstruct the main 1949 occupation-zone frontier; Berlin's sector split is approximate and Saar remains separate.
- Philippines: https://github.com/faeldon/philippines-json-maps, 2023 `geojson/regions/lowres/provdists-region-*.0.001.json` (MIT). Includes provinces, NCR districts, and Bangsamoro's Special Geographic Area, as defined in that edition. Rings are reversed for D3's spherical winding convention.
- Historical context: https://www.britannica.com/place/Mali-historical-empire-Africa ; https://www.worldhistory.org/image/10129/map-of-the-mali-empire-c-1337-ce/ ; https://www.britannica.com/place/Roman-Empire ; https://www.loc.gov/item/97687641/ ; https://www.britannica.com/event/War-of-1812 ; https://www.britannica.com/biography/Charlemagne ; https://www.britannica.com/place/Abbasid-caliphate

Ancient and medieval frontier partitions are gameplay approximations, not exact surveyed historical boundaries. Dark Ages Capital Start deliberately preserves the user's supplied realm table; the normal AD 800 map has a separate territory table. Corporate 2100's territorial allocations are fictional.

## Late Umayyad map

Umayyad Caliphate, circa 750 starts in January 749, before the Abbasid takeover. Built-in geographic control polygons follow the reference-scale realm from Iberia and North Africa through Arabia, Persia, Transoxiana and Sindh. Frankish, Byzantine, Lombard and Asturian neighbors are separate. Ancient frontiers remain approximate; no AD 700 or AD 800 snapshot is substituted. Sources for chronology: https://www.britannica.com/topic/Umayyad-dynasty and https://www.britannica.com/place/Byzantine-Empire .
## Historical border snapshots (runtime only)

- https://github.com/aourednik/historical-basemaps (GPL-3.0). Not bundled: `src/game/historicalSnapshots.ts` downloads `geojson/world_<year>.geojson` from GitHub in the browser, using the nearest snapshot year at or before each scenario's year. Snapshot polygons only set ownership; land and coasts still come from the existing Natural Earth atlas. If the download fails, scenarios use their built-in rules and god mode lists a warning.
- AD 800 uses the matching snapshot. Mali 1325 uses 1300 outlines, explicitly reported as an approximation. Rome 117 and War of 1812 retain reference-guided geographic control points rather than importing a wrong-year snapshot that would remove Dacia or the Louisiana Purchase. The supplied Mali image is dated 1418, Germany shows occupation zones rather than 1949 states, and the Mongol image is dated 1279 rather than 1259; these are visual context, not permission to change scenario dates.

## uk-ireland-counties.json
England ceremonial counties, Wales principal areas, Scotland council areas (OS Boundary-Line, OGL v3), Northern Ireland counties (OSNI, OGL v3), Ireland counties (Tailte Éireann/OSi, CC-BY 4.0). Simplified to ~0.004°.
