import { summarizeSnowfall } from './snow';

// 3 pm Thursday in Tahoe; the 7 Tahoe days are Dec 10 through Dec 16.
const thursday = new Date('2026-12-10T23:00:00Z');

describe('summarizeSnowfall', () => {
  it('counts each period toward the Tahoe date it starts on, not the UTC date', () => {
    const snow = summarizeSnowfall(
      'Kirkwood',
      {
        uom: 'wmoUnit:mm',
        values: [
          // 8 pm Friday in Tahoe, already Saturday in UTC.
          { validTime: '2026-12-12T04:00:00+00:00/PT6H', value: 127 },
          // Saturday afternoon.
          { validTime: '2026-12-12T20:00:00+00:00/PT6H', value: 76.2 },
        ],
      },
      thursday
    );
    expect(snow.snowiestDay).toBe('2026-12-11');
    expect(snow.inches).toBeCloseTo(8);
  });

  it('keeps the last Tahoe day and drops the one after it', () => {
    const snow = summarizeSnowfall(
      'Heavenly',
      {
        uom: 'wmoUnit:mm',
        values: [
          // 11 pm Wednesday Dec 16 in Tahoe: the 7th day.
          { validTime: '2026-12-17T07:00:00+00:00/PT1H', value: 25.4 },
          // Midnight Thursday Dec 17 in Tahoe: outside the week.
          { validTime: '2026-12-17T08:00:00+00:00/PT6H', value: 254 },
        ],
      },
      thursday
    );
    expect(snow).toEqual({ resort: 'Heavenly', inches: 1, snowiestDay: '2026-12-16' });
  });

  it('converts centimeters and reports no snowiest day for a dry week', () => {
    expect(
      summarizeSnowfall(
        'Sugar Bowl',
        {
          uom: 'wmoUnit:cm',
          values: [{ validTime: '2026-12-11T18:00:00+00:00/PT6H', value: 5.08 }],
        },
        thursday
      ).inches
    ).toBeCloseTo(2);
    expect(
      summarizeSnowfall(
        'Mt. Rose',
        { uom: 'wmoUnit:mm', values: [{ validTime: '2026-12-11T18:00:00+00:00/PT6H', value: 0 }] },
        thursday
      )
    ).toEqual({ resort: 'Mt. Rose', inches: 0, snowiestDay: null });
  });

  it('refuses a unit it does not know rather than guessing', () => {
    expect(() =>
      summarizeSnowfall('Northstar', { uom: 'wmoUnit:in', values: [] }, thursday)
    ).toThrow('wmoUnit:in');
  });
});
