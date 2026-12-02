// Plaatsen met coördinaten (ruwweg het centrum) om afstanden te kunnen tonen
// zonder externe geocoder. Bewust een korte lijst: aanbieders en klanten kiezen
// de dichtstbijzijnde plaats. Vervang dit later door postcodes (bv. via PDOK).

const LIST = [
  ['Alkmaar', 52.63, 4.75], ['Almelo', 52.36, 6.66], ['Almere', 52.37, 5.22],
  ['Alphen aan den Rijn', 52.13, 4.66], ['Amersfoort', 52.16, 5.39], ['Amstelveen', 52.3, 4.86],
  ['Amsterdam', 52.37, 4.9], ['Apeldoorn', 52.21, 5.97], ['Arnhem', 51.98, 5.91],
  ['Assen', 52.99, 6.56], ['Barneveld', 52.14, 5.59], ['Bergen op Zoom', 51.49, 4.29],
  ['Breda', 51.59, 4.78], ['Capelle aan den IJssel', 51.93, 4.58], ['Culemborg', 51.95, 5.23],
  ['Delft', 52.01, 4.36], ['Delfzijl', 53.33, 6.92], ['Den Bosch', 51.69, 5.3],
  ['Den Haag', 52.08, 4.31], ['Den Helder', 52.96, 4.76], ['Deventer', 52.25, 6.16],
  ['Doetinchem', 51.96, 6.29], ['Dordrecht', 51.81, 4.67], ['Drachten', 53.11, 6.1],
  ['Ede', 52.04, 5.67], ['Eindhoven', 51.44, 5.48], ['Emmeloord', 52.71, 5.75],
  ['Emmen', 52.79, 6.9], ['Enschede', 52.22, 6.89], ['Goes', 51.5, 3.89],
  ['Gorinchem', 51.83, 4.97], ['Gouda', 52.01, 4.71], ['Groningen', 53.22, 6.57],
  ['Haarlem', 52.38, 4.64], ['Harderwijk', 52.34, 5.62], ['Heerenveen', 52.96, 5.92],
  ['Heerhugowaard', 52.67, 4.83], ['Heerlen', 50.89, 5.98], ['Helmond', 51.48, 5.66],
  ['Hengelo', 52.27, 6.79], ['Hilversum', 52.22, 5.17], ['Hoofddorp', 52.3, 4.69],
  ['Hoogeveen', 52.72, 6.48], ['Hoorn', 52.64, 5.06], ['Houten', 52.03, 5.17],
  ['Kampen', 52.56, 5.91], ['Katwijk', 52.2, 4.42], ['Leeuwarden', 53.2, 5.8],
  ['Leiden', 52.16, 4.49], ['Lelystad', 52.52, 5.47], ['Maastricht', 50.85, 5.69],
  ['Meppel', 52.7, 6.19], ['Middelburg', 51.5, 3.61], ['Nieuwegein', 52.03, 5.08],
  ['Nijkerk', 52.22, 5.49], ['Nijmegen', 51.84, 5.86], ['Oosterhout', 51.64, 4.86],
  ['Oss', 51.77, 5.52], ['Purmerend', 52.5, 4.96], ['Roermond', 51.19, 5.99],
  ['Roosendaal', 51.53, 4.46], ['Rotterdam', 51.92, 4.48], ['Schiedam', 51.92, 4.4],
  ['Sittard', 51.0, 5.87], ['Sneek', 53.03, 5.66], ['Spijkenisse', 51.85, 4.33],
  ['Stadskanaal', 52.99, 6.95], ['Terneuzen', 51.34, 3.83], ['Tiel', 51.89, 5.43],
  ['Tilburg', 51.56, 5.09], ['Uden', 51.66, 5.62], ['Utrecht', 52.09, 5.12],
  ['Veenendaal', 52.03, 5.56], ['Veldhoven', 51.42, 5.4], ['Venlo', 51.37, 6.17],
  ['Vlaardingen', 51.91, 4.34], ['Vlissingen', 51.44, 3.57], ['Waalwijk', 51.68, 5.07],
  ['Wageningen', 51.97, 5.67], ['Weert', 51.25, 5.71], ['Winterswijk', 51.97, 6.72],
  ['Woerden', 52.09, 4.88], ['Zaandam', 52.44, 4.83], ['Zeist', 52.09, 5.23],
  ['Zoetermeer', 52.06, 4.49], ['Zutphen', 52.14, 6.2], ['Zwolle', 52.51, 6.09],
];

const byName = new Map(LIST.map(([name, lat, lon]) => [name, { lat, lon }]));

export const CITIES = LIST.map(([name]) => name);
export const isCity = (name) => byName.has(name);

/** Afstand in hele kilometers (hemelsbreed), of null als een plaats onbekend is. */
export function distanceKm(from, to) {
  const a = byName.get(from);
  const b = byName.get(to);
  if (!a || !b) return null;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
}
