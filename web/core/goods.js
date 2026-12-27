// What people buy, which locker it needs, and what that costs.
export const TYPES = {
  steel: { name: 'Steel', about: 'Strong and dry. For rice, oil and heavy bags', sizes: ['S', 'M', 'L'], rate: 1 },
  cool: { name: 'Cool', about: 'Insulated, 2 to 8 °C. For milk, fish and medicine', sizes: ['S', 'M'], rate: 1.5 },
  fresh: { name: 'Fresh', about: 'Air vents, easy to wash. For fruit and vegetables', sizes: ['M', 'L'], rate: 1.1 },
  padded: { name: 'Padded', about: 'Soft foam walls. For eggs, glass and phones', sizes: ['S', 'M'], rate: 1.25 },
};
export const SIZES = { S: { name: 'Small', litres: 60, kg: 15, base: 40 }, M: { name: 'Medium', litres: 120, kg: 40, base: 60 }, L: { name: 'Large', litres: 240, kg: 100, base: 90 } };

// ok: the lockers that suit it, best one first. apart: must not share a locker with other things.
export const GOODS = [
  { id: 'rice', name: 'Rice', unit: '25 kg bag', litres: 34, kg: 25, ok: ['steel'] },
  { id: 'dal', name: 'Dal and spices', unit: '5 kg', litres: 8, kg: 5, ok: ['steel', 'padded'] },
  { id: 'oil', name: 'Cooking oil', unit: '5 litre can', litres: 7, kg: 5, ok: ['steel'] },
  { id: 'veg', name: 'Vegetables', unit: '5 kg', litres: 16, kg: 5, ok: ['fresh', 'cool'] },
  { id: 'fruit', name: 'Fruit', unit: '3 kg', litres: 9, kg: 3, ok: ['fresh', 'cool'] },
  { id: 'milk', name: 'Milk and curd', unit: '4 litres', litres: 6, kg: 4.2, ok: ['cool'] },
  { id: 'fish', name: 'Fish or meat', unit: '2 kg', litres: 4, kg: 2, ok: ['cool'], apart: 'raw' },
  { id: 'medicine', name: 'Medicine', unit: '1 pack', litres: 2, kg: .4, ok: ['cool'] },
  { id: 'eggs', name: 'Eggs', unit: 'tray of 30', litres: 7, kg: 1.9, ok: ['padded'] },
  { id: 'glass', name: 'Glass and plates', unit: '1 box', litres: 20, kg: 6, ok: ['padded'] },
  { id: 'phone', name: 'Phone or gadget', unit: '1 box', litres: 4, kg: .8, ok: ['padded', 'steel'] },
  { id: 'soap', name: 'Soap and cleaners', unit: '5 kg', litres: 10, kg: 5, ok: ['steel'], apart: 'cleaners' },
];
export const good = id => { const g = GOODS.find(g => g.id === id); if (!g) throw new Error(`We do not know "${id}"`); return g; };

const loadOf = items => items.reduce((a, [id, n]) => ({ litres: a.litres + good(id).litres * n, kg: a.kg + good(id).kg * n }), { litres: 0, kg: 0 });
export const fits = (size, items) => { const l = loadOf(items), s = SIZES[size]; return l.litres <= s.litres && l.kg <= s.kg; };
export const suits = (type, items) => items.every(([id]) => good(id).ok.includes(type));
export const smallest = (type, items) => TYPES[type].sizes.find(s => fits(s, items));

// Share a shopping list between as few lockers as possible, never mixing things that must stay apart.
export function pack(list) {
  const lots = [];
  for (const [id, n] of Object.entries(list)) {
    if (!Number.isInteger(n) || n < 0) throw new Error('Amounts must be whole numbers');
    const g = good(id), type = g.ok[0], apart = g.apart || '';
    for (let i = 0; i < n; i++) {
      const top = TYPES[type].sizes.at(-1), add = l => { const m = new Map(l?.items); m.set(id, (m.get(id) || 0) + 1); return [...m]; };
      const lot = lots.find(l => l.type === type && l.apart === apart && fits(top, add(l)));
      if (lot) lot.items = add(lot); else lots.push({ type, apart, items: add() });
    }
  }
  return lots.map(l => ({ type: l.type, size: smallest(l.type, l.items), items: l.items }));
}

export const RATE = { km: 12, half: 10, freeHours: 1 };              // example prices in rupees
export function priceOf(boxes, metres, seconds) {
  const lockers = boxes.reduce((a, b) => a + SIZES[b.size].base * TYPES[b.type].rate, 0), halves = Math.max(0, Math.ceil((seconds / 3600 - RATE.freeHours) * 2));
  return Math.round(lockers + metres / 1000 * RATE.km + halves * RATE.half);
}
export const laterPrice = seconds => Math.max(1, Math.ceil(seconds / 1800)) * RATE.half * 2;
