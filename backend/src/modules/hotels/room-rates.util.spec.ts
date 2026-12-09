import { isChildrenNotAllowed, parseMaxGuestsValue, parseRoomRates } from './room-rates.util';

describe('room-rates.util', () => {
  it('parses standard hotel roomRates strings accurately', () => {
    const rooms = parseRoomRates(
      'Deluxe Room: ₹2500 / 2 guests / 3 rooms; Family Suite: ₹4800 / 4 guests / 1 rooms',
    );
    expect(rooms).toEqual([
      { name: 'Deluxe Room', price: 2500, occupancy: 2, total: 3 },
      { name: 'Family Suite', price: 4800, occupancy: 4, total: 1 },
    ]);
  });

  it('tolerates homestay units and duplicate guests word', () => {
    const rooms = parseRoomRates('Cottage Studio: ₹3200 / 3 guests guests / 2 units');
    expect(rooms).toEqual([{ name: 'Cottage Studio', price: 3200, occupancy: 3, total: 2 }]);
  });

  it('extracts positive integer occupancy values and falls back cleanly', () => {
    expect(parseMaxGuestsValue('4 guests', 2)).toBe(4);
    expect(parseMaxGuestsValue('0', 2)).toBe(2);
    expect(parseMaxGuestsValue(undefined, 2)).toBe(2);
  });

  it('detects Children Not Allowed policies', () => {
    expect(isChildrenNotAllowed('Children Not Allowed')).toBe(true);
    expect(isChildrenNotAllowed('No children allowed')).toBe(true);
    expect(isChildrenNotAllowed('Children Stay Free (under 6)')).toBe(false);
  });
});
