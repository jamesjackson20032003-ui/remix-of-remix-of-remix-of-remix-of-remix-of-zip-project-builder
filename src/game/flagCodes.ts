// Country name -> ISO 3166 flag code, with the years the CURRENT design was in use.
// Year spec: "1960" = from 1960 onward; "1959-1970,1991" = [1959,1970) and 1991 onward.
// A name outside its years gets no modern flag (era guard), so past scenarios never
// show an anachronistic design. Countries whose current flag is disputed/outdated in
// the offline set (Afghanistan, Syria) are limited or omitted.
const TABLE = `
ad 1866 Andorra
ae 1971 United Arab Emirates|UAE
ag 1967 Antigua and Barbuda|Antigua and Barb.
ai 1990 Anguilla
al 1992 Albania
am 1990 Armenia
ao 1975 Angola
ar 1818 Argentina
as 1960 American Samoa
at 1918-1938,1945 Austria
au 1908 Australia
aw 1976 Aruba
ax 1954 Åland|Aland|Aland Islands
az 1991 Azerbaijan
ba 1998 Bosnia and Herzegovina|Bosnia|Bosnia and Herz.
bb 1966 Barbados
bd 1972 Bangladesh
be 1831 Belgium
bf 1984 Burkina Faso
bg 1990 Bulgaria
bh 2002 Bahrain
bi 1967 Burundi
bj 1959-1975,1990 Benin
bl 2007 Saint Barthélemy|St-Barthélemy
bm 1910 Bermuda
bn 1959 Brunei|Brunei Darussalam
bo 1851 Bolivia
br 1889 Brazil|Brazilian Empire
bs 1973 Bahamas|The Bahamas
bt 1969 Bhutan
bw 1966 Botswana
by 1995 Belarus
bz 1981 Belize
ca 1965 Canada
cd 2006 DR Congo|Dem. Rep. Congo|Democratic Republic of the Congo|Congo (Kinshasa)
cf 1958 Central African Republic|Central African Rep.
cg 1959-1970,1991 Congo|Republic of the Congo|Congo (Brazzaville)|Republic of the Congo (Brazzaville)
ch 1889 Switzerland
ci 1959 Côte d'Ivoire|Cote d'Ivoire|Ivory Coast
ck 1979 Cook Islands|Cook Is.
cl 1817 Chile
cm 1975 Cameroon
cn 1949 China|People's Republic of China
co 1861 Colombia
cr 1906 Costa Rica
cu 1902 Cuba
cv 1992 Cabo Verde|Cape Verde
cw 1984 Curaçao|Curacao
cy 1960 Cyprus
cz 1920-1939,1945 Czechia|Czech Republic|Czech Rep.|Czechoslovakia
de 1949 Germany|German Empire|German Reich
dj 1977 Djibouti
dk 1800 Denmark|Danish Realm
dm 1990 Dominica
do 1844 Dominican Republic|Dominican Rep.
dz 1962 Algeria
ec 1900 Ecuador
ee 1918-1940,1990 Estonia
eg 1984 Egypt
er 1995 Eritrea
es 1981 Spain|Spanish Empire
et 1996 Ethiopia
fi 1918 Finland
fj 1970 Fiji
fk 1999 Falkland Islands|Falkland Is.|Falklands
fm 1978 Micronesia|Federated States of Micronesia
fo 1948 Faroe Islands|Faeroe Is.|Faroes
fr 1794-1815,1830 France|French Empire|French Republic
ga 1960 Gabon
gb 1801 United Kingdom|UK|Britain|Great Britain|British Empire
gb-eng 1500 England
gb-sct 1542 Scotland
gb-wls 1959 Wales
gd 1974 Grenada
ge 2004 Georgia
gh 1957-1964,1966 Ghana
gi 1982 Gibraltar
gl 1985 Greenland
gm 1965 Gambia|The Gambia
gn 1958 Guinea
gq 1979 Equatorial Guinea|Eq. Guinea
gr 1978 Greece
gt 1871 Guatemala
gu 1948 Guam
gw 1973 Guinea-Bissau
gy 1966 Guyana
hk 1997 Hong Kong
hn 1949 Honduras
hr 1990 Croatia
ht 1986 Haiti
hu 1957 Hungary
id 1945 Indonesia
ie 1922 Ireland
il 1948 Israel
im 1932 Isle of Man
in 1947 India
iq 2008 Iraq
ir 1980 Iran
is 1944 Iceland
it 1946 Italy|Kingdom of Italy|Italian Empire
je 1981 Jersey
jm 1962 Jamaica
jo 1928 Jordan
jp 1870 Japan|Japanese Empire
ke 1963 Kenya
kg 2023 Kyrgyzstan
kh 1948-1970,1993 Cambodia
ki 1979 Kiribati
km 2001 Comoros
kn 1983 Saint Kitts and Nevis|St. Kitts and Nevis
kp 1948 North Korea|DPRK|Dem. Rep. Korea
kr 1948 South Korea|Republic of Korea
kw 1961 Kuwait
ky 1999 Cayman Islands|Cayman Is.
kz 1992 Kazakhstan
la 1975 Laos|Lao PDR
lb 1943 Lebanon
lc 1967 Saint Lucia|St. Lucia
li 1982 Liechtenstein
lk 1972 Sri Lanka
lr 1847 Liberia
ls 2006 Lesotho
lt 1918-1940,1989 Lithuania
lu 1845 Luxembourg
lv 1918-1940,1990 Latvia
ly 1951-1969,2011 Libya
ma 1915 Morocco
mc 1881 Monaco
md 1990 Moldova
me 2004 Montenegro
mf 2007 Saint Martin|St-Martin
mg 1958 Madagascar
mh 1979 Marshall Islands|Marshall Is.
mk 1995 North Macedonia|Macedonia
ml 1961 Mali
mm 2010 Myanmar|Burma
mn 1992 Mongolia
mo 1999 Macau|Macao
mp 1985 Northern Mariana Islands|N. Mariana Is.
mr 2017 Mauritania
ms 1999 Montserrat
mt 1964 Malta
mu 1968 Mauritius
mv 1965 Maldives
mw 1964-2010,2012 Malawi
mx 1968 Mexico
my 1963 Malaysia
mz 1983 Mozambique
na 1990 Namibia
nc 2010 New Caledonia
ne 1959 Niger
nf 1980 Norfolk Island
ng 1960 Nigeria
ni 1971 Nicaragua
nl 1815 Netherlands|Dutch Empire
no 1821 Norway
np 1962 Nepal
nr 1968 Nauru
nu 1975 Niue
nz 1902 New Zealand
om 1995 Oman
pa 1903 Panama
pe 1825 Peru
pf 1984 French Polynesia|Fr. Polynesia
pg 1971 Papua New Guinea
ph 1998 Philippines
pk 1947 Pakistan
pl 1919 Poland
pm 1980 Saint Pierre and Miquelon|St. Pierre and Miquelon
pn 1984 Pitcairn Islands|Pitcairn Is.
pr 1952 Puerto Rico
ps 1964 Palestine|State of Palestine
pt 1911 Portugal|Portuguese Empire
pw 1981 Palau
py 1842 Paraguay
qa 1971 Qatar
ro 1989 Romania
rs 2004 Serbia
ru 1991 Russia|Russian Federation
rw 2001 Rwanda
sa 1973 Saudi Arabia
sb 1977 Solomon Islands|Solomon Is.
sc 1996 Seychelles
sd 1970 Sudan
se 1906 Sweden
sg 1959 Singapore
sh 1984 Saint Helena|St. Helena
si 1991 Slovenia
sk 1992 Slovakia
sl 1961 Sierra Leone
sm 1862 San Marino
sn 1960 Senegal
so 1954 Somalia
sr 1975 Suriname
ss 2011 South Sudan|S. Sudan
st 1975 São Tomé and Príncipe|São Tomé and Principe|Sao Tome and Principe
sv 1912 El Salvador
sx 1985 Sint Maarten
sy 1980-2025 Syria
sz 1968 Eswatini|eSwatini|Swaziland
tc 1968 Turks and Caicos Islands|Turks and Caicos Is.
td 1959 Chad
tg 1960 Togo
th 1917 Thailand|Siam
tj 1992 Tajikistan
tl 2002 Timor-Leste|East Timor
tm 2001 Turkmenistan
tn 1831 Tunisia
to 1875 Tonga
tr 1936 Turkey|Türkiye
tt 1962 Trinidad and Tobago|Trinidad
tv 1978-1995,1997 Tuvalu
tw 1928 Taiwan|Republic of China
tz 1964 Tanzania
ua 1992 Ukraine
ug 1962 Uganda
us 1777 United States|USA|United States of America|Union
uy 1830 Uruguay
uz 1991 Uzbekistan
va 1929 Vatican|Vatican City|Holy See
vc 1985 Saint Vincent and the Grenadines|St. Vin. and Gren.
ve 2006 Venezuela
vg 1960 British Virgin Islands|British Virgin Is.
vi 1921 U.S. Virgin Islands|U.S. Virgin Is.|US Virgin Islands
vn 1955 Vietnam
vu 1980 Vanuatu
wf 1985 Wallis and Futuna|Wallis and Futuna Is.
ws 1949 Samoa
xk 2008 Kosovo
ye 1990 Yemen
za 1994 South Africa
zm 1964 Zambia
zw 1980 Zimbabwe
`;

export interface FlagCode { code: string; years: [number, number][]; }
const parseYears = (spec: string): [number, number][] => spec.split(",").map((part) => {
  const [a, b] = part.split("-").map(Number);
  return [a, Number.isFinite(b) ? b : Infinity];
});

export const FLAG_CODES = new Map<string, FlagCode>();
for (const line of TABLE.trim().split("\n")) {
  const [code, spec, ...rest] = line.split(" ");
  const entry = { code, years: parseYears(spec) };
  for (const name of rest.join(" ").split("|")) FLAG_CODES.set(name.toLowerCase(), entry);
}

/** ISO code for a country name, or undefined outside the years its current flag was used. */
export function flagCodeFor(name: string, year: number): string | undefined {
  const hit = FLAG_CODES.get(name.toLowerCase());
  return hit && hit.years.some(([a, b]) => year >= a && year < b) ? hit.code : undefined;
}

/** US states by name -> FlagCDN subdivision code; only today's designs are served. */
const STATES = "Alabama al|Alaska ak|Arizona az|Arkansas ar|California ca|Colorado co|Connecticut ct|Delaware de|Florida fl|Georgia ga|Hawaii hi|Idaho id|Illinois il|Indiana in|Iowa ia|Kansas ks|Kentucky ky|Louisiana la|Maine me|Maryland md|Massachusetts ma|Michigan mi|Minnesota mn|Mississippi ms|Missouri mo|Montana mt|Nebraska ne|Nevada nv|New Hampshire nh|New Jersey nj|New Mexico nm|New York ny|North Carolina nc|North Dakota nd|Ohio oh|Oklahoma ok|Oregon or|Pennsylvania pa|Rhode Island ri|South Carolina sc|South Dakota sd|Tennessee tn|Texas tx|Utah ut|Vermont vt|Virginia va|Washington wa|West Virginia wv|Wisconsin wi|Wyoming wy|District of Columbia dc";
export const US_STATE_CODES = new Map(STATES.split("|").map((s) => { const i = s.lastIndexOf(" "); return [s.slice(0, i).toLowerCase(), `us-${s.slice(i + 1)}`] as const; }));
export const US_STATE_FLAGS_SINCE = 2024; // Minnesota and Utah adopted new designs in 2024

export const flagCdnUrl = (code: string) => `https://flagcdn.com/${code}.svg`;
