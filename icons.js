// Line icons (24×24, stroked). Drawn for this project.
export const ICONS = {
  food: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 21V3c-2.2 1.3-3 4-3 7 0 1.7 1.3 3 3 3',
  hostel: 'M3 19V8M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6M7 12.5a1.8 1.8 0 1 0 0-.01',
  academic: 'M2.5 9 12 4.5 21.5 9 12 13.5zM6.5 11v4.5c1.6 1.6 3.4 2.3 5.5 2.3s3.9-.7 5.5-2.3V11M21.5 9v5',
  health: 'M9 3.5h6v5.5h5.5v6H15v5.5H9V15H3.5V9H9z',
  pharmacy: 'M8.6 15.4 15.4 8.6M6.2 17.8a4 4 0 0 1 0-5.6l6-6a4 4 0 0 1 5.6 5.6l-6 6a4 4 0 0 1-5.6 0z',
  sports: 'M12 3a9 9 0 1 0 .01 0M12 7.5l3.6 2.6-1.4 4.2H9.8l-1.4-4.2zM12 3v4.5M21 12l-5.4-1.9M17.5 19.5 14.2 14.3M6.5 19.5l3.3-5.2M3 12l5.4-1.9',
  transport: 'M6 4h12a2 2 0 0 1 2 2v10H4V6a2 2 0 0 1 2-2zM4 11h16M7 16v3M17 16v3M7.5 13.5h.01M16.5 13.5h.01',
  atm: 'M3 7h18v10H3zM3 10.5h18M7 14h3',
  market: 'M4 10v10h16V10M3 6.5 5 3h14l2 3.5a2.5 2.5 0 0 1-4.5 1.5 2.5 2.5 0 0 1-4.5 0 2.5 2.5 0 0 1-4.5 0A2.5 2.5 0 0 1 3 6.5M10 20v-5h4v5',
  stationery: 'M15.5 4.5l4 4L9 19H5v-4zM13.5 6.5l4 4',
  sight: 'M3 19 9 9l4 6 3-4 5 8zM15 6.5a1.5 1.5 0 1 0 .01 0',
  temple: 'M12 2.5v2M8 9l4-4.5L16 9M6 9h12M7 9v4M17 9v4M5 13h14M6 13v7h12v-7M10.5 20v-3.5h3V20',
  hotel: 'M4 20V5h10v15M14 9h6v11M7.5 8.5h3M7.5 12h3M7.5 15.5h3M3 20h18',
  cinema: 'M4 9h16v11H4zM4 9l1.5-4.5 14.5 0-1.5 4.5M9 4.5l-1.5 4.5M14.5 4.5 13 9',
  services: 'M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M4 20h11M7 8h5M14 9l3.5 3v5a1.5 1.5 0 0 0 3 0V9l-2.5-2.5',
  admin: 'M3 9.5 12 4l9 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18',
  water: 'M3 9c3-2 6 2 9 0s6 2 9 0M3 14c3-2 6 2 9 0s6 2 9 0',
  bridge: 'M2 15h20M4 15V9M20 15V9M4 10c4 4 12 4 16 0M8 13.5V15M12 14v1M16 13.5V15',
  waterfall: 'M5 4h14M7 4v6c0 4 2 6 2 10M12 4v16M17 4v6c0 4-2 6-2 10',
  trek: 'M3 20 9.5 8l3.5 6 2.5-3.5L21 20zM9.5 8l1.6 3',
  park: 'M12 21v-6M7 15h10l-5-11zM9 11h6',
  mosque: 'M12 3c-2 2-4 3-4 6h8c0-3-2-4-4-6zM6 20v-8h12v8M4 20h16M10 20v-3.5a2 2 0 0 1 4 0V20',
  pin: 'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 7.5a2.5 2.5 0 1 0 .01 0',
  other: 'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 7.5a2.5 2.5 0 1 0 .01 0',
  locate: 'M12 8a4 4 0 1 0 .01 0M12 2v3M12 19v3M2 12h3M19 12h3',
};

export function iconSvg(name, cls = 'i') {
  const d = ICONS[name] || ICONS.other;
  return `<svg viewBox="0 0 24 24" class="${cls}" aria-hidden="true"><path d="${d}"/></svg>`;
}

// Pick a more specific icon for a place from its name.
export function iconFor(cat, name = '') {
  const n = name.toLowerCase();
  if (/temple|mandir|devi|dev |mahadev|shiv|kali/.test(n)) return 'temple';
  if (/masjid|mosque/.test(n)) return 'mosque';
  if (/gurudwara/.test(n)) return 'temple';
  if (/waterfall/.test(n)) return 'waterfall';
  if (/bridge/.test(n)) return 'bridge';
  if (/lake|river/.test(n)) return 'water';
  if (/garden|vatika|park|nursery/.test(n)) return 'park';
  if (/dhar|trek|peak/.test(n)) return 'trek';
  if (/library/.test(n)) return 'academic';
  return ICONS[cat] ? cat : 'other';
}
