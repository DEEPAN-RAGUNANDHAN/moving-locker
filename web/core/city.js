// A made-up town on a grid of streets. Distances are in metres.
export const COLS = [-500, -300, -100, 100, 300, 500], ROWS = [-300, -100, 100, 300];

// at: where the cart stops. side: which side of the street the building is on.
export const PLACES = {
  yard: { name: 'Locker yard', kind: 'yard', at: [0, 100], side: 1 },
  market: { name: 'Wholesale market', kind: 'shop', at: [-400, 100], side: 1 },
  greens: { name: 'Vegetable market', kind: 'shop', at: [-200, -100], side: 1 },
  dairy: { name: 'Milk and fish shop', kind: 'shop', at: [0, -100], side: -1 },
  store: { name: 'Home store', kind: 'shop', at: [200, 100], side: -1 },
  lake: { name: 'Lake View Flats', kind: 'home', at: [400, -100], side: -1 },
  palm: { name: '4 Palm Street', kind: 'home', at: [400, 100], side: 1 },
  temple: { name: '12 Temple Road', kind: 'home', at: [-400, -100], side: 1 },
  garden: { name: '3 Garden Lane', kind: 'home', at: [200, 300], side: -1 },
  hill: { name: '21 Hill Road', kind: 'home', at: [-200, 300], side: -1 },
  station: { name: '8 Station Road', kind: 'home', at: [-200, -300], side: 1 },
};
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const length = p => p.slice(1).reduce((a, q, i) => a + dist(p[i], q), 0);

// Shortest way along the streets.
export function route(a, b) {
  const starts = ROWS.includes(a[1]) ? [[a]] : [Math.max(...ROWS.filter(y => y < a[1])), Math.min(...ROWS.filter(y => y > a[1]))].map(y => [a, [a[0], y]]);
  let best = null;
  for (const s of starts) {
    const from = s.at(-1), ways = from[1] === b[1] ? [[...s, b]] : COLS.map(x => [...s, [x, from[1]], [x, b[1]], b]);
    for (const w of ways) if (!best || length(w) < length(best) - 1e-6) best = w;
  }
  return best.filter((p, i) => !i || dist(p, best[i - 1]) > 1e-6);
}
export const metres = (a, b) => length(route(a, b));

// How far a point is from a planned route
export function offRoute(p, path) {
  let d = Infinity;
  for (let i = 1; i < path.length; i++) { const [a, b] = [path[i - 1], path[i]], l = dist(a, b) || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l / l)); d = Math.min(d, dist(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])); }
  return path.length > 1 ? d : dist(p, path[0]);
}
