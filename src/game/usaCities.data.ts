import type { CapitalLocation } from "./capitals.data";

type Pair = [string, number, number, string, number, number];
/** State capital and a notable non-capital city per state: [capital, lon, lat, city, lon, lat]. */
const STATES: Record<string, Pair> = {
  Alabama: ["Montgomery", -86.3, 32.377, "Birmingham", -86.802, 33.521],
  Alaska: ["Juneau", -134.42, 58.302, "Anchorage", -149.9, 61.218],
  Arizona: ["Phoenix", -112.074, 33.448, "Tucson", -110.975, 32.222],
  Arkansas: ["Little Rock", -92.289, 34.746, "Fayetteville", -94.157, 36.062],
  California: ["Sacramento", -121.494, 38.582, "Los Angeles", -118.244, 34.052],
  Colorado: ["Denver", -104.99, 39.739, "Colorado Springs", -104.821, 38.834],
  Connecticut: ["Hartford", -72.685, 41.764, "Bridgeport", -73.195, 41.186],
  Delaware: ["Dover", -75.524, 39.158, "Wilmington", -75.546, 39.746],
  Florida: ["Tallahassee", -84.28, 30.438, "Miami", -80.192, 25.762],
  Georgia: ["Atlanta", -84.388, 33.749, "Savannah", -81.099, 32.081],
  Hawaii: ["Honolulu", -157.858, 21.307, "Hilo", -155.087, 19.707],
  Idaho: ["Boise", -116.202, 43.615, "Idaho Falls", -112.034, 43.492],
  Illinois: ["Springfield", -89.65, 39.781, "Chicago", -87.63, 41.878],
  Indiana: ["Indianapolis", -86.158, 39.768, "Fort Wayne", -85.139, 41.079],
  Iowa: ["Des Moines", -93.625, 41.587, "Cedar Rapids", -91.665, 41.978],
  Kansas: ["Topeka", -95.69, 39.048, "Wichita", -97.336, 37.687],
  Kentucky: ["Frankfort", -84.873, 38.2, "Louisville", -85.759, 38.253],
  Louisiana: ["Baton Rouge", -91.187, 30.451, "New Orleans", -90.072, 29.951],
  Maine: ["Augusta", -69.779, 44.311, "Portland", -70.256, 43.661],
  Maryland: ["Annapolis", -76.492, 38.978, "Baltimore", -76.612, 39.29],
  Massachusetts: ["Boston", -71.059, 42.36, "Springfield", -72.59, 42.101],
  Michigan: ["Lansing", -84.555, 42.733, "Detroit", -83.046, 42.331],
  Minnesota: ["Saint Paul", -93.09, 44.954, "Duluth", -92.1, 46.787],
  Mississippi: ["Jackson", -90.185, 32.299, "Gulfport", -89.093, 30.367],
  Missouri: ["Jefferson City", -92.173, 38.577, "St. Louis", -90.199, 38.627],
  Montana: ["Helena", -112.036, 46.589, "Billings", -108.501, 45.784],
  Nebraska: ["Lincoln", -96.7, 40.814, "Omaha", -95.934, 41.257],
  Nevada: ["Carson City", -119.767, 39.164, "Las Vegas", -115.14, 36.17],
  "New Hampshire": ["Concord", -71.538, 43.208, "Manchester", -71.455, 42.996],
  "New Jersey": ["Trenton", -74.759, 40.217, "Newark", -74.172, 40.736],
  "New Mexico": ["Santa Fe", -105.938, 35.687, "Albuquerque", -106.651, 35.084],
  "New York": ["Albany", -73.757, 42.653, "New York City", -74.006, 40.713],
  "North Carolina": ["Raleigh", -78.638, 35.78, "Charlotte", -80.843, 35.227],
  "North Dakota": ["Bismarck", -100.784, 46.808, "Fargo", -96.79, 46.877],
  Ohio: ["Columbus", -82.999, 39.961, "Cleveland", -81.694, 41.499],
  Oklahoma: ["Oklahoma City", -97.516, 35.468, "Tulsa", -95.993, 36.154],
  Oregon: ["Salem", -123.035, 44.943, "Portland", -122.677, 45.515],
  Pennsylvania: ["Harrisburg", -76.887, 40.264, "Philadelphia", -75.165, 39.953],
  "Rhode Island": ["Providence", -71.413, 41.824, "Newport", -71.313, 41.49],
  "South Carolina": ["Columbia", -81.035, 34.0, "Charleston", -79.931, 32.777],
  "South Dakota": ["Pierre", -100.351, 44.368, "Sioux Falls", -96.731, 43.546],
  Tennessee: ["Nashville", -86.781, 36.163, "Memphis", -90.049, 35.149],
  Texas: ["Austin", -97.743, 30.267, "Houston", -95.37, 29.76],
  Utah: ["Salt Lake City", -111.891, 40.761, "Provo", -111.658, 40.234],
  Vermont: ["Montpelier", -72.575, 44.26, "Burlington", -73.212, 44.476],
  Virginia: ["Richmond", -77.436, 37.541, "Virginia Beach", -75.978, 36.853],
  Washington: ["Olympia", -122.9, 47.038, "Seattle", -122.332, 47.606],
  "West Virginia": ["Charleston", -81.633, 38.35, "Huntington", -82.445, 38.419],
  Wisconsin: ["Madison", -89.401, 43.073, "Milwaukee", -87.907, 43.039],
  Wyoming: ["Cheyenne", -104.82, 41.14, "Casper", -106.313, 42.867],
};
/** A third major city per state, away from the capital and the first city (SimpleMaps World Cities, CC BY 4.0). */
const THIRD_CITIES: Record<string, [string, number, number]> = {
  Alabama: ["Huntsville", -86.641, 34.698],
  Alaska: ["Fairbanks", -147.653, 64.835],
  Arizona: ["Yuma", -114.549, 32.599],
  Arkansas: ["Fort Smith", -94.37, 35.349],
  California: ["San Francisco", -122.445, 37.756],
  Colorado: ["Fort Collins", -105.066, 40.548],
  Connecticut: ["New London", -72.102, 41.35],
  Delaware: ["Georgetown", -75.385, 38.69],
  Florida: ["Tampa", -82.445, 27.994],
  Georgia: ["Augusta", -82.071, 33.364],
  Hawaii: ["Kahului", -156.46, 20.872],
  Idaho: ["Coeur d'Alene", -116.794, 47.704],
  Illinois: ["Rockford", -89.064, 42.26],
  Indiana: ["South Bend", -86.27, 41.677],
  Iowa: ["Davenport", -90.605, 41.556],
  Kansas: ["Overland Park", -94.687, 38.887],
  Kentucky: ["Bowling Green", -86.438, 36.972],
  Louisiana: ["Shreveport", -93.796, 32.465],
  Maine: ["Bangor", -68.791, 44.832],
  Maryland: ["Hagerstown", -77.722, 39.64],
  Massachusetts: ["Worcester", -71.808, 42.27],
  Michigan: ["Grand Rapids", -85.656, 42.962],
  Minnesota: ["Rochester", -92.478, 44.015],
  Mississippi: ["Hattiesburg", -89.317, 31.307],
  Missouri: ["Kansas City", -94.554, 39.124],
  Montana: ["Missoula", -114.021, 46.875],
  Nebraska: ["Grand Island", -98.359, 40.922],
  Nevada: ["Reno", -119.813, 39.53],
  "New Hampshire": ["Keene", -72.3, 42.949],
  "New Jersey": ["Vineland", -74.998, 39.465],
  "New Mexico": ["Las Cruces", -106.789, 32.327],
  "New York": ["Buffalo", -78.849, 42.902],
  "North Carolina": ["Winston-Salem", -80.261, 36.103],
  "North Dakota": ["Grand Forks", -97.088, 47.921],
  Ohio: ["Cincinnati", -84.506, 39.141],
  Oklahoma: ["Lawton", -98.42, 34.617],
  Oregon: ["Eugene", -123.117, 44.056],
  Pennsylvania: ["Pittsburgh", -79.976, 40.44],
  "Rhode Island": ["Westerly", -71.827, 41.378],
  "South Carolina": ["Greenville", -82.365, 34.835],
  "South Dakota": ["Rapid City", -103.22, 44.072],
  Tennessee: ["Knoxville", -83.95, 35.969],
  Texas: ["Dallas", -96.767, 32.794],
  Utah: ["St. George", -113.575, 37.076],
  Vermont: ["Rutland", -72.978, 43.609],
  Virginia: ["Arlington", -77.101, 38.879],
  Washington: ["Spokane", -117.433, 47.667],
  "West Virginia": ["Morgantown", -79.946, 39.638],
  Wisconsin: ["Appleton", -88.389, 44.278],
  Wyoming: ["Gillette", -105.498, 44.275],
};
const NEIGHBOR_CITIES: Record<string, [string, number, number]> = {
  Canada: ["Toronto", -79.383, 43.653], Mexico: ["Monterrey", -100.316, 25.687], Cuba: ["Santiago de Cuba", -75.821, 20.02],
  Russia: ["Anadyr", 177.5, 64.73], Colombia: ["Barranquilla", -74.796, 10.964], Venezuela: ["Maracaibo", -71.64, 10.654],
  Guatemala: ["Quetzaltenango", -91.518, 14.834], Honduras: ["San Pedro Sula", -88.025, 15.505], Nicaragua: ["León", -86.878, 12.435],
  Panama: ["Colón", -79.9, 9.359], "Costa Rica": ["Limón", -83.033, 9.99], "Dominican Republic": ["Santiago", -70.697, 19.451],
  Haiti: ["Cap-Haïtien", -72.2, 19.76], Jamaica: ["Montego Bay", -77.918, 18.471], Bahamas: ["Freeport", -78.696, 26.533],
};

export function usaCapital(name: string): CapitalLocation | undefined {
  const s = STATES[name];
  return s ? { name: s[0], lon: s[1], lat: s[2] } : undefined;
}
/** A state's other major cities (largest first), or a neighbouring country's border city. */
export function usaCity(name: string): CapitalLocation[] {
  const s = STATES[name];
  if (s) {
    const third = THIRD_CITIES[name];
    return [{ name: s[3], lon: s[4], lat: s[5] }, ...(third ? [{ name: third[0], lon: third[1], lat: third[2] }] : [])];
  }
  const n = NEIGHBOR_CITIES[name];
  return n ? [{ name: n[0], lon: n[1], lat: n[2] }] : [];
}
