/** Named colors used in variants → hex used by 3D materials and generated imagery. */
export const COLOR_HEX: Record<string, string> = {
  Black: '#1c1d21',
  'Matte Black': '#232428',
  'Jet Black': '#111214',
  White: '#ecebe7',
  'Glacier White': '#f3f4f6',
  'Olympic White': '#efe9da',
  Silver: '#c4c8ce',
  'Space Gray': '#4b4f56',
  Graphite: '#3a3d43',
  Gunmetal: '#50555c',
  Gold: '#d2ae62',
  Champagne: '#e2cf9f',
  'Rose Gold': '#e2b1a1',
  Red: '#c4302b',
  'Crimson Red': '#a3202a',
  Cherry: '#8a2622',
  Blue: '#2e6bd1',
  'Midnight Blue': '#1c2848',
  Navy: '#1e2d52',
  'Sky Blue': '#7fb4e6',
  'University Blue': '#7cb0de',
  Green: '#2f9a58',
  'Forest Green': '#2b5a3b',
  Olive: '#6a6f45',
  Sage: '#9aae92',
  Seafoam: '#8fd0bc',
  Teal: '#14908c',
  Purple: '#6c4bc4',
  Lavender: '#b7a4e3',
  Pink: '#e78fb3',
  Coral: '#f07e6e',
  Orange: '#ee8530',
  Yellow: '#f1c84b',
  Volt: '#d8f04a',
  Cream: '#efe5cf',
  Sail: '#ece3cf',
  Beige: '#d9c7a7',
  Tan: '#c49f76',
  Caramel: '#b2733d',
  Brown: '#6f4a2f',
  Mocha: '#7a5a44',
  Burgundy: '#6b1f2b',
  Gray: '#8b8f95',
  Charcoal: '#36383c',
  'Heather Gray': '#a3a6aa',
  Natural: '#caa070',
  Walnut: '#5e3d26',
  Maple: '#d9b27c',
  Sunburst: '#b4561e',
  Copper: '#b8703f',
  Bronze: '#8c6a3c',
  Chrome: '#d7dbe0',
  Steel: '#a9adb3',
  'Two-Tone': '#c7b27a',
  Platinum: '#d9dadc',
  'Yellow Gold': '#d9b45a',
  'White Gold': '#dcdcd6',
  Emerald: '#1f7a55',
  Sapphire: '#23418f',
  Ruby: '#a3172d',
  Clear: '#dfe9ee',
  Smoke: '#55585e',
  Tortoise: '#6b4426',
  Infrared: '#ee3d3f',
  Bred: '#b21e25',
  Panda: '#e9e9e6',
  'Triple Black': '#18191b',
  'Triple White': '#f1f1ee',
  Gum: '#b9824a',
  Camo: '#5f6b46',
  Multicolor: '#8a6fd0',
  'Monogram Canvas': '#7a5236',
  'Black Lambskin': '#151517',
  'Caramel Leather': '#a8693a',
  'Ivory Leather': '#ece2cc',
  'Red Patent': '#a51d2a',
  'Blue Dial': '#22468f',
  'Black Dial': '#16171a',
  'Green Dial': '#1f5c3d',
  'White Dial': '#efefea',
  'Champagne Dial': '#d9c590',
  'Salmon Dial': '#e39a7d',
  'Gloss Black': '#101113',
  'Hyper Silver': '#cfd3d8',
  'Matte Bronze': '#7d6136',
  Galvanized: '#9ea4aa',
  'Safety Yellow': '#f2c230',
  'Hi-Vis Orange': '#f2762e',
  'Tool Teal': '#1b9a92',
  'Racing Red': '#c8232c',
  'Ocean Blue': '#1f6fa6',
  Cobalt: '#2a4fb5',
  Indigo: '#2c4268', // denim indigo (the only use is jeans)
  Mint: '#9fdcc0',
  Peach: '#f3b38d',
  Lilac: '#c4a7d9',
  Brass: '#b99a4f',
  Terracotta: '#c0643f',
  Amber: '#c98a2b',
  Mahogany: '#6e2f1f',
  'Red/Blue': '#d1393f',
  Neon: '#39d98a',
};

export function colorHex(name: string | undefined, fallback = '#888b90'): string {
  if (!name) return fallback;
  if (COLOR_HEX[name]) return COLOR_HEX[name];
  // Try last word match ("Midnight Blue Metallic" → Blue)
  const words = name.split(/[\s/]+/);
  for (let i = words.length - 1; i >= 0; i--) {
    const w = words[i];
    if (COLOR_HEX[w]) return COLOR_HEX[w];
  }
  return fallback;
}

/** Blend two hex colors. */
export function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}

export function luminance(hex: string): number {
  const p = parseInt(hex.slice(1), 16);
  const r = ((p >> 16) & 255) / 255;
  const g = ((p >> 8) & 255) / 255;
  const b = (p & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
