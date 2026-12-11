# Flag artwork sources

Modern SVGs: https://github.com/hampusborgos/country-flags (country SVG collection sourced primarily from Wikimedia Commons; national flag designs generally public domain). Original files are served through project asset pointers, not remote hotlinks.

Historical SVGs: https://github.com/niemela/flags/tree/master/data . Each pointer retains its source identifier. Repository metadata is CC BY-SA 4.0; artwork retains original source licensing. Historical naming uses the ending year, not the adoption year (for example US_1959 is the 48-star 1912–1959 flag). Original source metadata and period tables are available at `https://github.com/niemela/flags/blob/master/data/<identifier>.json`.

Imported historical identifiers: GB_1801, US_1795, US_1818, US_1861, US_1863, US_1959, US_1960, DE_1918, DE_1945, IT_1946, ES_1931, ottoman, qing_1889, qing, SUHH_1955, SUHH_1991.

Curated date selection deliberately leaves unsupported periods unavailable rather than substituting a modern flag. Random heraldry is original generated artwork, never presented as an accurate national flag. Historical German artwork appears only within its historical scenario period.

Offline ISO set: the `flag-icons` npm package (MIT, https://github.com/lipis/flag-icons), 4:3 SVGs bundled with the app. Online backup: FlagCDN (https://flagcdn.com), also used directly for US state flags on the USA map. Both are only used within the years listed in `src/game/flagCodes.ts`.
