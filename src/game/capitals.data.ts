// Geographic capital coordinates from concap.csv; historical overrides live in capitals.ts.
export interface CapitalLocation { name: string; lon: number; lat: number }
export const CAPITAL_LOCATIONS: Record<string, CapitalLocation> = {
  "Somaliland": {
    "name": "Hargeisa",
    "lon": 44.05,
    "lat": 9.55
  },
  "South Georgia and South Sandwich Islands": {
    "name": "King Edward Point",
    "lon": -36.5,
    "lat": -54.283333
  },
  "French Southern and Antarctic Lands": {
    "name": "Port-aux-Français",
    "lon": 70.216667,
    "lat": -49.35
  },
  "Palestine": {
    "name": "Jerusalem",
    "lon": 35.233333,
    "lat": 31.766666666666666
  },
  "Aland Islands": {
    "name": "Mariehamn",
    "lon": 19.9,
    "lat": 60.116667
  },
  "Nauru": {
    "name": "Yaren",
    "lon": 166.920867,
    "lat": -0.5477
  },
  "Saint Martin": {
    "name": "Marigot",
    "lon": -63.0822,
    "lat": 18.0731
  },
  "Tokelau": {
    "name": "Atafu",
    "lon": -171.833333,
    "lat": -9.166667
  },
  "Western Sahara": {
    "name": "El-Aaiún",
    "lon": -13.203333,
    "lat": 27.153611
  },
  "Afghanistan": {
    "name": "Kabul",
    "lon": 69.183333,
    "lat": 34.516666666666666
  },
  "Albania": {
    "name": "Tirana",
    "lon": 19.816667,
    "lat": 41.31666666666667
  },
  "Algeria": {
    "name": "Algiers",
    "lon": 3.05,
    "lat": 36.75
  },
  "American Samoa": {
    "name": "Pago Pago",
    "lon": -170.7,
    "lat": -14.266666666666667
  },
  "Andorra": {
    "name": "Andorra la Vella",
    "lon": 1.516667,
    "lat": 42.5
  },
  "Angola": {
    "name": "Luanda",
    "lon": 13.216667,
    "lat": -8.833333333333334
  },
  "Anguilla": {
    "name": "The Valley",
    "lon": -63.05,
    "lat": 18.216666666666665
  },
  "Antigua and Barbuda": {
    "name": "Saint John's",
    "lon": -61.85,
    "lat": 17.116666666666667
  },
  "Argentina": {
    "name": "Buenos Aires",
    "lon": -58.666667,
    "lat": -34.583333333333336
  },
  "Armenia": {
    "name": "Yerevan",
    "lon": 44.5,
    "lat": 40.166666666666664
  },
  "Aruba": {
    "name": "Oranjestad",
    "lon": -70.033333,
    "lat": 12.516666666666667
  },
  "Australia": {
    "name": "Canberra",
    "lon": 149.133333,
    "lat": -35.266666666666666
  },
  "Austria": {
    "name": "Vienna",
    "lon": 16.366667,
    "lat": 48.2
  },
  "Azerbaijan": {
    "name": "Baku",
    "lon": 49.866667,
    "lat": 40.38333333333333
  },
  "Bahamas": {
    "name": "Nassau",
    "lon": -77.35,
    "lat": 25.083333333333332
  },
  "Bahrain": {
    "name": "Manama",
    "lon": 50.566667,
    "lat": 26.233333333333334
  },
  "Bangladesh": {
    "name": "Dhaka",
    "lon": 90.4,
    "lat": 23.716666666666665
  },
  "Barbados": {
    "name": "Bridgetown",
    "lon": -59.616667,
    "lat": 13.1
  },
  "Belarus": {
    "name": "Minsk",
    "lon": 27.566667,
    "lat": 53.9
  },
  "Belgium": {
    "name": "Brussels",
    "lon": 4.333333,
    "lat": 50.833333333333336
  },
  "Belize": {
    "name": "Belmopan",
    "lon": -88.766667,
    "lat": 17.25
  },
  "Benin": {
    "name": "Porto-Novo",
    "lon": 2.616667,
    "lat": 6.483333333333333
  },
  "Bermuda": {
    "name": "Hamilton",
    "lon": -64.783333,
    "lat": 32.28333333333333
  },
  "Bhutan": {
    "name": "Thimphu",
    "lon": 89.633333,
    "lat": 27.466666666666665
  },
  "Bolivia": {
    "name": "La Paz",
    "lon": -68.15,
    "lat": -16.5
  },
  "Bosnia and Herzegovina": {
    "name": "Sarajevo",
    "lon": 18.416667,
    "lat": 43.86666666666667
  },
  "Botswana": {
    "name": "Gaborone",
    "lon": 25.9,
    "lat": -24.633333333333333
  },
  "Brazil": {
    "name": "Brasilia",
    "lon": -47.916667,
    "lat": -15.783333333333333
  },
  "British Virgin Islands": {
    "name": "Road Town",
    "lon": -64.616667,
    "lat": 18.416666666666668
  },
  "Brunei Darussalam": {
    "name": "Bandar Seri Begawan",
    "lon": 114.933333,
    "lat": 4.883333333333333
  },
  "Bulgaria": {
    "name": "Sofia",
    "lon": 23.316667,
    "lat": 42.68333333333333
  },
  "Burkina Faso": {
    "name": "Ouagadougou",
    "lon": -1.516667,
    "lat": 12.366666666666667
  },
  "Myanmar": {
    "name": "Rangoon",
    "lon": 96.15,
    "lat": 16.8
  },
  "Burundi": {
    "name": "Bujumbura",
    "lon": 29.35,
    "lat": -3.3666666666666667
  },
  "Cambodia": {
    "name": "Phnom Penh",
    "lon": 104.916667,
    "lat": 11.55
  },
  "Cameroon": {
    "name": "Yaounde",
    "lon": 11.516667,
    "lat": 3.8666666666666667
  },
  "Canada": {
    "name": "Ottawa",
    "lon": -75.7,
    "lat": 45.416666666666664
  },
  "Cape Verde": {
    "name": "Praia",
    "lon": -23.516667,
    "lat": 14.916666666666666
  },
  "Cayman Islands": {
    "name": "George Town",
    "lon": -81.383333,
    "lat": 19.3
  },
  "Central African Republic": {
    "name": "Bangui",
    "lon": 18.583333,
    "lat": 4.366666666666666
  },
  "Chad": {
    "name": "N'Djamena",
    "lon": 15.033333,
    "lat": 12.1
  },
  "Chile": {
    "name": "Santiago",
    "lon": -70.666667,
    "lat": -33.45
  },
  "China": {
    "name": "Beijing",
    "lon": 116.383333,
    "lat": 39.916666666666664
  },
  "Christmas Island": {
    "name": "The Settlement",
    "lon": 105.716667,
    "lat": -10.416666666666666
  },
  "Cocos Islands": {
    "name": "West Island",
    "lon": 96.833333,
    "lat": -12.166666666666666
  },
  "Colombia": {
    "name": "Bogota",
    "lon": -74.083333,
    "lat": 4.6
  },
  "Comoros": {
    "name": "Moroni",
    "lon": 43.233333,
    "lat": -11.7
  },
  "Democratic Republic of the Congo": {
    "name": "Kinshasa",
    "lon": 15.3,
    "lat": -4.316666666666666
  },
  "Republic of Congo": {
    "name": "Brazzaville",
    "lon": 15.283333,
    "lat": -4.25
  },
  "Cook Islands": {
    "name": "Avarua",
    "lon": -159.766667,
    "lat": -21.2
  },
  "Costa Rica": {
    "name": "San Jose",
    "lon": -84.083333,
    "lat": 9.933333333333334
  },
  "Cote d'Ivoire": {
    "name": "Yamoussoukro",
    "lon": -5.266667,
    "lat": 6.816666666666666
  },
  "Croatia": {
    "name": "Zagreb",
    "lon": 16.0,
    "lat": 45.8
  },
  "Cuba": {
    "name": "Havana",
    "lon": -82.35,
    "lat": 23.116666666666667
  },
  "Curaçao": {
    "name": "Willemstad",
    "lon": -68.916667,
    "lat": 12.1
  },
  "Cyprus": {
    "name": "Nicosia",
    "lon": 33.366667,
    "lat": 35.166666666666664
  },
  "Czech Republic": {
    "name": "Prague",
    "lon": 14.466667,
    "lat": 50.083333333333336
  },
  "Denmark": {
    "name": "Copenhagen",
    "lon": 12.583333,
    "lat": 55.666666666666664
  },
  "Djibouti": {
    "name": "Djibouti",
    "lon": 43.15,
    "lat": 11.583333333333334
  },
  "Dominica": {
    "name": "Roseau",
    "lon": -61.4,
    "lat": 15.3
  },
  "Dominican Republic": {
    "name": "Santo Domingo",
    "lon": -69.9,
    "lat": 18.466666666666665
  },
  "Ecuador": {
    "name": "Quito",
    "lon": -78.5,
    "lat": -0.21666666666666667
  },
  "Egypt": {
    "name": "Cairo",
    "lon": 31.25,
    "lat": 30.05
  },
  "El Salvador": {
    "name": "San Salvador",
    "lon": -89.2,
    "lat": 13.7
  },
  "Equatorial Guinea": {
    "name": "Malabo",
    "lon": 8.783333,
    "lat": 3.75
  },
  "Eritrea": {
    "name": "Asmara",
    "lon": 38.933333,
    "lat": 15.333333333333334
  },
  "Estonia": {
    "name": "Tallinn",
    "lon": 24.716667,
    "lat": 59.43333333333333
  },
  "Ethiopia": {
    "name": "Addis Ababa",
    "lon": 38.7,
    "lat": 9.033333333333333
  },
  "Falkland Islands": {
    "name": "Stanley",
    "lon": -57.85,
    "lat": -51.7
  },
  "Faroe Islands": {
    "name": "Torshavn",
    "lon": -6.766667,
    "lat": 62.0
  },
  "Fiji": {
    "name": "Suva",
    "lon": 178.416667,
    "lat": -18.133333333333333
  },
  "Finland": {
    "name": "Helsinki",
    "lon": 24.933333,
    "lat": 60.166666666666664
  },
  "France": {
    "name": "Paris",
    "lon": 2.333333,
    "lat": 48.86666666666667
  },
  "French Polynesia": {
    "name": "Papeete",
    "lon": -149.566667,
    "lat": -17.533333333333335
  },
  "Gabon": {
    "name": "Libreville",
    "lon": 9.45,
    "lat": 0.38333333333333336
  },
  "The Gambia": {
    "name": "Banjul",
    "lon": -16.566667,
    "lat": 13.45
  },
  "Georgia": {
    "name": "Tbilisi",
    "lon": 44.833333,
    "lat": 41.68333333333333
  },
  "Germany": {
    "name": "Berlin",
    "lon": 13.4,
    "lat": 52.516666666666666
  },
  "Ghana": {
    "name": "Accra",
    "lon": -0.216667,
    "lat": 5.55
  },
  "Gibraltar": {
    "name": "Gibraltar",
    "lon": -5.35,
    "lat": 36.13333333333333
  },
  "Greece": {
    "name": "Athens",
    "lon": 23.733333,
    "lat": 37.983333333333334
  },
  "Greenland": {
    "name": "Nuuk",
    "lon": -51.75,
    "lat": 64.18333333333334
  },
  "Grenada": {
    "name": "Saint George's",
    "lon": -61.75,
    "lat": 12.05
  },
  "Guam": {
    "name": "Hagatna",
    "lon": 144.733333,
    "lat": 13.466666666666667
  },
  "Guatemala": {
    "name": "Guatemala City",
    "lon": -90.516667,
    "lat": 14.616666666666667
  },
  "Guernsey": {
    "name": "Saint Peter Port",
    "lon": -2.533333,
    "lat": 49.45
  },
  "Guinea": {
    "name": "Conakry",
    "lon": -13.7,
    "lat": 9.5
  },
  "Guinea-Bissau": {
    "name": "Bissau",
    "lon": -15.583333,
    "lat": 11.85
  },
  "Guyana": {
    "name": "Georgetown",
    "lon": -58.15,
    "lat": 6.8
  },
  "Haiti": {
    "name": "Port-au-Prince",
    "lon": -72.333333,
    "lat": 18.533333333333335
  },
  "Vatican City": {
    "name": "Vatican City",
    "lon": 12.45,
    "lat": 41.9
  },
  "Honduras": {
    "name": "Tegucigalpa",
    "lon": -87.216667,
    "lat": 14.1
  },
  "Hungary": {
    "name": "Budapest",
    "lon": 19.083333,
    "lat": 47.5
  },
  "Iceland": {
    "name": "Reykjavik",
    "lon": -21.95,
    "lat": 64.15
  },
  "India": {
    "name": "New Delhi",
    "lon": 77.2,
    "lat": 28.6
  },
  "Indonesia": {
    "name": "Jakarta",
    "lon": 106.816667,
    "lat": -6.166666666666667
  },
  "Iran": {
    "name": "Tehran",
    "lon": 51.416667,
    "lat": 35.7
  },
  "Iraq": {
    "name": "Baghdad",
    "lon": 44.4,
    "lat": 33.333333333333336
  },
  "Ireland": {
    "name": "Dublin",
    "lon": -6.233333,
    "lat": 53.31666666666667
  },
  "Isle of Man": {
    "name": "Douglas",
    "lon": -4.483333,
    "lat": 54.15
  },
  "Israel": {
    "name": "Jerusalem",
    "lon": 35.233333,
    "lat": 31.766666666666666
  },
  "Italy": {
    "name": "Rome",
    "lon": 12.483333,
    "lat": 41.9
  },
  "Jamaica": {
    "name": "Kingston",
    "lon": -76.8,
    "lat": 18.0
  },
  "Japan": {
    "name": "Tokyo",
    "lon": 139.75,
    "lat": 35.68333333333333
  },
  "Jersey": {
    "name": "Saint Helier",
    "lon": -2.1,
    "lat": 49.18333333333333
  },
  "Jordan": {
    "name": "Amman",
    "lon": 35.933333,
    "lat": 31.95
  },
  "Kazakhstan": {
    "name": "Astana",
    "lon": 71.416667,
    "lat": 51.166666666666664
  },
  "Kenya": {
    "name": "Nairobi",
    "lon": 36.816667,
    "lat": -1.2833333333333332
  },
  "Kiribati": {
    "name": "Tarawa",
    "lon": 169.533333,
    "lat": -0.8833333333333333
  },
  "North Korea": {
    "name": "Pyongyang",
    "lon": 125.75,
    "lat": 39.016666666666666
  },
  "South Korea": {
    "name": "Seoul",
    "lon": 126.983333,
    "lat": 37.55
  },
  "Kosovo": {
    "name": "Pristina",
    "lon": 21.166667,
    "lat": 42.666666666666664
  },
  "Kuwait": {
    "name": "Kuwait City",
    "lon": 47.966667,
    "lat": 29.366666666666667
  },
  "Kyrgyzstan": {
    "name": "Bishkek",
    "lon": 74.6,
    "lat": 42.86666666666667
  },
  "Laos": {
    "name": "Vientiane",
    "lon": 102.6,
    "lat": 17.966666666666665
  },
  "Latvia": {
    "name": "Riga",
    "lon": 24.1,
    "lat": 56.95
  },
  "Lebanon": {
    "name": "Beirut",
    "lon": 35.5,
    "lat": 33.86666666666667
  },
  "Lesotho": {
    "name": "Maseru",
    "lon": 27.483333,
    "lat": -29.316666666666666
  },
  "Liberia": {
    "name": "Monrovia",
    "lon": -10.8,
    "lat": 6.3
  },
  "Libya": {
    "name": "Tripoli",
    "lon": 13.166667,
    "lat": 32.88333333333333
  },
  "Liechtenstein": {
    "name": "Vaduz",
    "lon": 9.516667,
    "lat": 47.13333333333333
  },
  "Lithuania": {
    "name": "Vilnius",
    "lon": 25.316667,
    "lat": 54.68333333333333
  },
  "Luxembourg": {
    "name": "Luxembourg",
    "lon": 6.116667,
    "lat": 49.6
  },
  "Macedonia": {
    "name": "Skopje",
    "lon": 21.433333,
    "lat": 42.0
  },
  "Madagascar": {
    "name": "Antananarivo",
    "lon": 47.516667,
    "lat": -18.916666666666668
  },
  "Malawi": {
    "name": "Lilongwe",
    "lon": 33.783333,
    "lat": -13.966666666666667
  },
  "Malaysia": {
    "name": "Kuala Lumpur",
    "lon": 101.7,
    "lat": 3.1666666666666665
  },
  "Maldives": {
    "name": "Male",
    "lon": 73.5,
    "lat": 4.166666666666667
  },
  "Mali": {
    "name": "Bamako",
    "lon": -8.0,
    "lat": 12.65
  },
  "Malta": {
    "name": "Valletta",
    "lon": 14.5,
    "lat": 35.88333333333333
  },
  "Marshall Islands": {
    "name": "Majuro",
    "lon": 171.383333,
    "lat": 7.1
  },
  "Mauritania": {
    "name": "Nouakchott",
    "lon": -15.966667,
    "lat": 18.066666666666666
  },
  "Mauritius": {
    "name": "Port Louis",
    "lon": 57.483333,
    "lat": -20.15
  },
  "Mexico": {
    "name": "Mexico City",
    "lon": -99.133333,
    "lat": 19.433333333333334
  },
  "Federated States of Micronesia": {
    "name": "Palikir",
    "lon": 158.15,
    "lat": 6.916666666666667
  },
  "Moldova": {
    "name": "Chisinau",
    "lon": 28.85,
    "lat": 47.0
  },
  "Monaco": {
    "name": "Monaco",
    "lon": 7.416667,
    "lat": 43.733333333333334
  },
  "Mongolia": {
    "name": "Ulaanbaatar",
    "lon": 106.916667,
    "lat": 47.916666666666664
  },
  "Montenegro": {
    "name": "Podgorica",
    "lon": 19.266667,
    "lat": 42.43333333333333
  },
  "Montserrat": {
    "name": "Plymouth",
    "lon": -62.216667,
    "lat": 16.7
  },
  "Morocco": {
    "name": "Rabat",
    "lon": -6.816667,
    "lat": 34.016666666666666
  },
  "Mozambique": {
    "name": "Maputo",
    "lon": 32.583333,
    "lat": -25.95
  },
  "Namibia": {
    "name": "Windhoek",
    "lon": 17.083333,
    "lat": -22.566666666666666
  },
  "Nepal": {
    "name": "Kathmandu",
    "lon": 85.316667,
    "lat": 27.716666666666665
  },
  "Netherlands": {
    "name": "Amsterdam",
    "lon": 4.916667,
    "lat": 52.35
  },
  "New Caledonia": {
    "name": "Noumea",
    "lon": 166.45,
    "lat": -22.266666666666666
  },
  "New Zealand": {
    "name": "Wellington",
    "lon": 174.783333,
    "lat": -41.3
  },
  "Nicaragua": {
    "name": "Managua",
    "lon": -86.25,
    "lat": 12.133333333333333
  },
  "Niger": {
    "name": "Niamey",
    "lon": 2.116667,
    "lat": 13.516666666666667
  },
  "Nigeria": {
    "name": "Abuja",
    "lon": 7.533333,
    "lat": 9.083333333333334
  },
  "Niue": {
    "name": "Alofi",
    "lon": -169.916667,
    "lat": -19.016666666666666
  },
  "Norfolk Island": {
    "name": "Kingston",
    "lon": 167.966667,
    "lat": -29.05
  },
  "Northern Mariana Islands": {
    "name": "Saipan",
    "lon": 145.75,
    "lat": 15.2
  },
  "Norway": {
    "name": "Oslo",
    "lon": 10.75,
    "lat": 59.916666666666664
  },
  "Oman": {
    "name": "Muscat",
    "lon": 58.583333,
    "lat": 23.616666666666667
  },
  "Pakistan": {
    "name": "Islamabad",
    "lon": 73.05,
    "lat": 33.68333333333333
  },
  "Palau": {
    "name": "Melekeok",
    "lon": 134.633333,
    "lat": 7.483333333333333
  },
  "Panama": {
    "name": "Panama City",
    "lon": -79.533333,
    "lat": 8.966666666666667
  },
  "Papua New Guinea": {
    "name": "Port Moresby",
    "lon": 147.183333,
    "lat": -9.45
  },
  "Paraguay": {
    "name": "Asuncion",
    "lon": -57.666667,
    "lat": -25.266666666666666
  },
  "Peru": {
    "name": "Lima",
    "lon": -77.05,
    "lat": -12.05
  },
  "Philippines": {
    "name": "Manila",
    "lon": 120.966667,
    "lat": 14.6
  },
  "Pitcairn Islands": {
    "name": "Adamstown",
    "lon": -130.083333,
    "lat": -25.066666666666666
  },
  "Poland": {
    "name": "Warsaw",
    "lon": 21.0,
    "lat": 52.25
  },
  "Portugal": {
    "name": "Lisbon",
    "lon": -9.133333,
    "lat": 38.71666666666667
  },
  "Puerto Rico": {
    "name": "San Juan",
    "lon": -66.116667,
    "lat": 18.466666666666665
  },
  "Qatar": {
    "name": "Doha",
    "lon": 51.533333,
    "lat": 25.283333333333335
  },
  "Romania": {
    "name": "Bucharest",
    "lon": 26.1,
    "lat": 44.43333333333333
  },
  "Russia": {
    "name": "Moscow",
    "lon": 37.6,
    "lat": 55.75
  },
  "Rwanda": {
    "name": "Kigali",
    "lon": 30.05,
    "lat": -1.95
  },
  "Saint Barthelemy": {
    "name": "Gustavia",
    "lon": -62.85,
    "lat": 17.883333333333333
  },
  "Saint Helena": {
    "name": "Jamestown",
    "lon": -5.716667,
    "lat": -15.933333333333334
  },
  "Saint Kitts and Nevis": {
    "name": "Basseterre",
    "lon": -62.716667,
    "lat": 17.3
  },
  "Saint Lucia": {
    "name": "Castries",
    "lon": -61.0,
    "lat": 14.0
  },
  "Saint Pierre and Miquelon": {
    "name": "Saint-Pierre",
    "lon": -56.183333,
    "lat": 46.766666666666666
  },
  "Saint Vincent and the Grenadines": {
    "name": "Kingstown",
    "lon": -61.216667,
    "lat": 13.133333333333333
  },
  "Samoa": {
    "name": "Apia",
    "lon": -171.766667,
    "lat": -13.816666666666666
  },
  "San Marino": {
    "name": "San Marino",
    "lon": 12.416667,
    "lat": 43.93333333333333
  },
  "Sao Tome and Principe": {
    "name": "Sao Tome",
    "lon": 6.733333,
    "lat": 0.3333333333333333
  },
  "Saudi Arabia": {
    "name": "Riyadh",
    "lon": 46.7,
    "lat": 24.65
  },
  "Senegal": {
    "name": "Dakar",
    "lon": -17.633333,
    "lat": 14.733333333333333
  },
  "Serbia": {
    "name": "Belgrade",
    "lon": 20.5,
    "lat": 44.833333333333336
  },
  "Seychelles": {
    "name": "Victoria",
    "lon": 55.45,
    "lat": -4.616666666666667
  },
  "Sierra Leone": {
    "name": "Freetown",
    "lon": -13.233333,
    "lat": 8.483333333333333
  },
  "Singapore": {
    "name": "Singapore",
    "lon": 103.85,
    "lat": 1.2833333333333332
  },
  "Sint Maarten": {
    "name": "Philipsburg",
    "lon": -63.033333,
    "lat": 18.016666666666666
  },
  "Slovakia": {
    "name": "Bratislava",
    "lon": 17.116667,
    "lat": 48.15
  },
  "Slovenia": {
    "name": "Ljubljana",
    "lon": 14.516667,
    "lat": 46.05
  },
  "Solomon Islands": {
    "name": "Honiara",
    "lon": 159.95,
    "lat": -9.433333333333334
  },
  "Somalia": {
    "name": "Mogadishu",
    "lon": 45.333333,
    "lat": 2.066666666666667
  },
  "South Africa": {
    "name": "Pretoria",
    "lon": 28.216667,
    "lat": -25.7
  },
  "South Sudan": {
    "name": "Juba",
    "lon": 31.616667,
    "lat": 4.85
  },
  "Spain": {
    "name": "Madrid",
    "lon": -3.683333,
    "lat": 40.4
  },
  "Sri Lanka": {
    "name": "Colombo",
    "lon": 79.833333,
    "lat": 6.916666666666667
  },
  "Sudan": {
    "name": "Khartoum",
    "lon": 32.533333,
    "lat": 15.6
  },
  "Suriname": {
    "name": "Paramaribo",
    "lon": -55.166667,
    "lat": 5.833333333333333
  },
  "Svalbard": {
    "name": "Longyearbyen",
    "lon": 15.633333,
    "lat": 78.21666666666667
  },
  "Swaziland": {
    "name": "Mbabane",
    "lon": 31.133333,
    "lat": -26.316666666666666
  },
  "Sweden": {
    "name": "Stockholm",
    "lon": 18.05,
    "lat": 59.333333333333336
  },
  "Switzerland": {
    "name": "Bern",
    "lon": 7.466667,
    "lat": 46.916666666666664
  },
  "Syria": {
    "name": "Damascus",
    "lon": 36.3,
    "lat": 33.5
  },
  "Taiwan": {
    "name": "Taipei",
    "lon": 121.516667,
    "lat": 25.033333333333335
  },
  "Tajikistan": {
    "name": "Dushanbe",
    "lon": 68.766667,
    "lat": 38.55
  },
  "Tanzania": {
    "name": "Dar es Salaam",
    "lon": 39.283333,
    "lat": -6.8
  },
  "Thailand": {
    "name": "Bangkok",
    "lon": 100.516667,
    "lat": 13.75
  },
  "Timor-Leste": {
    "name": "Dili",
    "lon": 125.6,
    "lat": -8.583333333333334
  },
  "Togo": {
    "name": "Lome",
    "lon": 1.216667,
    "lat": 6.116666666666666
  },
  "Tonga": {
    "name": "Nuku'alofa",
    "lon": -175.2,
    "lat": -21.133333333333333
  },
  "Trinidad and Tobago": {
    "name": "Port of Spain",
    "lon": -61.516667,
    "lat": 10.65
  },
  "Tunisia": {
    "name": "Tunis",
    "lon": 10.183333,
    "lat": 36.8
  },
  "Turkey": {
    "name": "Ankara",
    "lon": 32.866667,
    "lat": 39.93333333333333
  },
  "Turkmenistan": {
    "name": "Ashgabat",
    "lon": 58.383333,
    "lat": 37.95
  },
  "Turks and Caicos Islands": {
    "name": "Grand Turk",
    "lon": -71.133333,
    "lat": 21.466666666666665
  },
  "Tuvalu": {
    "name": "Funafuti",
    "lon": 179.216667,
    "lat": -8.516666666666667
  },
  "Uganda": {
    "name": "Kampala",
    "lon": 32.55,
    "lat": 0.31666666666666665
  },
  "Ukraine": {
    "name": "Kyiv",
    "lon": 30.516667,
    "lat": 50.43333333333333
  },
  "United Arab Emirates": {
    "name": "Abu Dhabi",
    "lon": 54.366667,
    "lat": 24.466666666666665
  },
  "United Kingdom": {
    "name": "London",
    "lon": -0.083333,
    "lat": 51.5
  },
  "United States": {
    "name": "Washington",
    "lon": -77.0,
    "lat": 38.883333
  },
  "Uruguay": {
    "name": "Montevideo",
    "lon": -56.166667,
    "lat": -34.85
  },
  "Uzbekistan": {
    "name": "Tashkent",
    "lon": 69.25,
    "lat": 41.31666666666667
  },
  "Vanuatu": {
    "name": "Port-Vila",
    "lon": 168.316667,
    "lat": -17.733333333333334
  },
  "Venezuela": {
    "name": "Caracas",
    "lon": -66.866667,
    "lat": 10.483333333333333
  },
  "Vietnam": {
    "name": "Hanoi",
    "lon": 105.85,
    "lat": 21.033333333333335
  },
  "US Virgin Islands": {
    "name": "Charlotte Amalie",
    "lon": -64.933333,
    "lat": 18.35
  },
  "Wallis and Futuna": {
    "name": "Mata-Utu",
    "lon": -171.933333,
    "lat": -13.95
  },
  "Yemen": {
    "name": "Sanaa",
    "lon": 44.2,
    "lat": 15.35
  },
  "Zambia": {
    "name": "Lusaka",
    "lon": 28.283333,
    "lat": -15.416666666666666
  },
  "Zimbabwe": {
    "name": "Harare",
    "lon": 31.033333,
    "lat": -17.816666666666666
  },
  "US Minor Outlying Islands": {
    "name": "Washington",
    "lon": -77.0,
    "lat": 38.883333
  },
  "Antarctica": {
    "name": "N/A",
    "lon": 0.0,
    "lat": 0.0
  },
  "Northern Cyprus": {
    "name": "North Nicosia",
    "lon": 33.366667,
    "lat": 35.183333
  },
  "Hong Kong": {
    "name": "N/A",
    "lon": 0.0,
    "lat": 0.0
  },
  "Heard Island and McDonald Islands": {
    "name": "N/A",
    "lon": 0.0,
    "lat": 0.0
  },
  "British Indian Ocean Territory": {
    "name": "Diego Garcia",
    "lon": 72.4,
    "lat": -7.3
  },
  "Macau": {
    "name": "N/A",
    "lon": 0.0,
    "lat": 0.0
  }
};
