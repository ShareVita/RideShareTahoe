import type { PublicRide } from '@/libs/rides/publicRides';
import { renderNewsletter, type NewsletterContent } from './render';

const app = 'https://www.ridesharetahoe.com';
const reader = { firstName: 'Alex', unsubscribeUrl: `${app}/unsubscribe?token=member-token` };

const ride = (overrides: Partial<PublicRide> = {}): PublicRide => ({
  id: 'r1',
  postingType: 'driver',
  from: 'San Francisco',
  to: 'Palisades Tahoe',
  departureDate: '2026-12-12',
  departureTime: '06:30:00',
  isRoundTrip: false,
  returnDate: null,
  seatsAvailable: 3,
  pricePerSeat: 35,
  carType: null,
  hasAwd: true,
  posterLabel: 'Sam',
  ...overrides,
});

const roads = (overrides: Partial<Record<string, string>> = {}): NewsletterContent['roads'] =>
  (['I-80', 'US-50', 'SR-89', 'SR-88', 'SR-28', 'SR-267'] as const).map((route) => ({
    route,
    control: overrides[route] ?? null,
    where: overrides[route] ? 'Kingvale to Truckee' : null,
  }));

const content = (overrides: Partial<NewsletterContent> = {}): NewsletterContent => ({
  issueDate: '2026-12-10',
  asOf: new Date('2026-12-10T23:00:00Z'),
  snow: [
    { resort: 'Kirkwood', inches: 26.4, snowiestDay: '2026-12-12' },
    { resort: 'Palisades Tahoe', inches: 21.2, snowiestDay: '2026-12-12' },
    { resort: 'Mt. Rose', inches: 0.4, snowiestDay: '2026-12-12' },
  ],
  roads: roads(),
  rides: [ride()],
  ridersLooking: 0,
  ...overrides,
});

describe('renderNewsletter', () => {
  it('builds the subject from the two snowiest resorts and the open rides', () => {
    expect(renderNewsletter(content(), reader, app).subject).toBe(
      'Kirkwood 26", Palisades Tahoe 21" · 1 ride with open seats'
    );
    expect(
      renderNewsletter(
        content({
          snow: [{ resort: 'Kirkwood', inches: 0.3, snowiestDay: '2026-12-12' }],
          rides: [],
          ridersLooking: 3,
        }),
        reader,
        app
      ).subject
    ).toBe('A dry week in Tahoe · 3 people need a ride');
  });

  it('escapes what members typed and carries the reader’s unsubscribe link in both versions', () => {
    const email = renderNewsletter(
      content(),
      { ...reader, firstName: '<img src=x onerror=alert(1)>' },
      app
    );
    expect(email.html).not.toContain('<img src=x');
    expect(email.html).toContain('Hi &lt;img src=x onerror=alert(1)&gt;,');
    expect(email.html).toContain(`href="${app}/unsubscribe?token=member-token"`);
    expect(email.text).toContain(`Unsubscribe: ${app}/unsubscribe?token=member-token`);
    expect(email.html).toContain('Market St, San Francisco, CA');
  });

  it('separates chain controls from closures and explains the levels only when controls are up', () => {
    const chained = renderNewsletter(
      content({ roads: roads({ 'I-80': 'R-2', 'SR-89': 'Closed' }) }),
      reader,
      app
    );
    expect(chained.text).toContain('As of this afternoon, chain controls are up on I-80.');
    expect(chained.text).toContain('SR-89 is closed at Kingvale to Truckee.');
    expect(chained.text).toContain('R-2: chains, unless');

    const closedOnly = renderNewsletter(
      content({ roads: roads({ 'SR-89': 'Closed' }) }),
      reader,
      app
    );
    expect(closedOnly.text).not.toContain('chain controls are up');
    expect(closedOnly.text).not.toContain('R-2: chains, unless');

    const unknown = renderNewsletter(content({ roads: null, snow: null }), reader, app);
    expect(unknown.text).toContain("Caltrans chain controls couldn't be loaded");
    expect(unknown.subject).toBe('Tahoe this week · 1 ride with open seats');
  });

  it('shows four rides and counts the rest', () => {
    const rides = Array.from({ length: 6 }, (_, index) =>
      ride({ id: `r${index}`, from: index === 5 ? 'Davis' : 'Oakland' })
    );
    const email = renderNewsletter(content({ rides, ridersLooking: 1 }), reader, app);
    expect(email.text.match(/Oakland -> Palisades Tahoe/g)).toHaveLength(4);
    expect(email.text).not.toContain('Davis');
    expect(email.text).toContain('2 more rides on the board. 1 person is looking for a ride.');
  });

  it('adds the approval banner only to Kaia’s preview', () => {
    const approveUrl = `${app}/newsletter/approve?issue=2026-12-10&token=abc`;
    const preview = renderNewsletter(content(), reader, app, { approveUrl, recipientCount: 1093 });
    expect(preview.html).toContain(`href="${approveUrl.replaceAll('&', '&amp;')}"`);
    expect(preview.text).toContain('this goes to 1,093 members around 3 pm Pacific on Thu, Dec 10');
    expect(renderNewsletter(content(), reader, app).html).not.toContain('Approve');
  });
});
