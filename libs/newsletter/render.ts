import { formatDayLabel, formatTimeLabel, TAHOE_TIME_ZONE } from '@/lib/dateFormat';
import type { PublicRide } from '@/libs/rides/publicRides';
import type { RouteStatus } from './roads';
import type { ResortSnow } from './snow';

export interface NewsletterContent {
  /** The Thursday this issue goes out, as a Tahoe date (YYYY-MM-DD). */
  issueDate: string;
  /** When the snow, roads and rides were read. */
  asOf: Date;
  snow: ResortSnow[] | null;
  roads: RouteStatus[] | null;
  /** Driver and flexible posts with open seats in the next 10 days, soonest first. */
  rides: PublicRide[];
  /** Passenger posts in the next 10 days. */
  ridersLooking: number;
}

export interface NewsletterReader {
  firstName: string | null;
  unsubscribeUrl: string;
}

export interface NewsletterPreview {
  approveUrl: string;
  recipientCount: number;
}

export interface RenderedNewsletter {
  subject: string;
  preheader: string;
  html: string;
  text: string;
}

const SHOWN_RIDES = 4;
const ACCENT = '#0369a1';

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!
  );

const and = new Intl.ListFormat('en-US', { type: 'conjunction' });
const or = new Intl.ListFormat('en-US', { type: 'disjunction' });

const plural = (count: number, one: string, many: string) =>
  `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;

/** Escapes text for HTML and keeps highway names such as "SR-28" from breaking across lines. */
const htmlText = (value: string) =>
  escapeHtml(value).replace(
    /\b(I|US|SR)-(\d+)\b/g,
    '<span style="white-space: nowrap">$1-$2</span>'
  );

export function formatInches(inches: number): string {
  if (inches <= 0) return '0"';
  if (inches < 1) return 'under 1"';
  return `${Math.round(inches)}"`;
}

/** "Saturday" for "2026-12-12". */
const weekday = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

const tahoeTimeLabel = (date: Date) =>
  date.toLocaleString('en-US', {
    timeZone: TAHOE_TIME_ZONE,
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

/** "Palisades Tahoe 21", Kirkwood 18" · 2 rides with open seats" */
export function newsletterSubject(content: NewsletterContent): string {
  const snowy = (content.snow ?? []).filter((resort) => resort.inches >= 1).slice(0, 2);
  const snow =
    snowy.length > 0
      ? snowy.map((resort) => `${resort.resort} ${formatInches(resort.inches)}`).join(', ')
      : content.snow
        ? 'A dry week in Tahoe'
        : 'Tahoe this week';
  const rides =
    content.rides.length > 0
      ? `${plural(content.rides.length, 'ride', 'rides')} with open seats`
      : content.ridersLooking > 0
        ? `${plural(content.ridersLooking, 'person needs', 'people need')} a ride`
        : null;
  return rides ? `${snow} · ${rides}` : snow;
}

function introSentences(content: NewsletterContent): string[] {
  const sentences: string[] = [];
  const top = content.snow?.[0];
  if (top && top.inches >= 6 && top.snowiestDay) {
    sentences.push(
      `Snow is on the way: the forecast has ${top.resort} getting about ${formatInches(top.inches)} over the next 7 days, most of it on ${weekday(top.snowiestDay)}.`
    );
  } else if (top && top.inches >= 1 && top.snowiestDay) {
    sentences.push(
      `A little snow is in the forecast: up to ${formatInches(top.inches)} at ${top.resort}, mostly on ${weekday(top.snowiestDay)}.`
    );
  } else if (content.snow) {
    sentences.push('No real snow is in the forecast for the next 7 days.');
  }

  const roads = content.roads ?? [];
  const chained = roads.filter((road) => road.control && road.control !== 'Closed');
  const closed = roads.filter((road) => road.control === 'Closed');
  if (chained.length > 0) {
    sentences.push(
      `As of this afternoon, chain controls are up on ${and.format(chained.map((road) => road.route))}.`
    );
  }
  for (const road of closed) sentences.push(`${road.route} is closed at ${road.where}.`);

  if (content.rides.length > 0) {
    sentences.push(
      `${plural(content.rides.length, 'ride has', 'rides have')} open seats over the next 10 days.`
    );
  } else if (content.ridersLooking > 0) {
    sentences.push(
      `No drivers have posted for the next 10 days yet, and ${plural(content.ridersLooking, 'person is', 'people are')} looking for a ride. If you're driving up, post your seats.`
    );
  } else {
    sentences.push(
      "No rides are posted for the next 10 days yet. If you're driving up, post your seats."
    );
  }
  return sentences;
}

function rideDetails(ride: PublicRide): string {
  const parts = [
    [formatDayLabel(ride.departureDate), formatTimeLabel(ride.departureTime)]
      .filter(Boolean)
      .join(', '),
  ];
  if (ride.postingType === 'flexible') parts.push('can drive or ride');
  if (ride.seatsAvailable) parts.push(`${plural(ride.seatsAvailable, 'seat', 'seats')} left`);
  if (ride.pricePerSeat) parts.push(`$${Math.round(ride.pricePerSeat)}`);
  if (ride.hasAwd) parts.push('AWD/4WD');
  return parts.join(' · ');
}

/** Caltrans's chain control levels, worded as in the welcome-back email. */
const CHAIN_KEY =
  "R-1: chains, unless you have snow tires on the drive wheels. R-2: chains, unless you're in an AWD or 4WD car with snow tires on all four. R-3: chains on every car.";

function roadLines(content: NewsletterContent): string[] {
  const asOf = tahoeTimeLabel(content.asOf);
  if (!content.roads) return ["Caltrans chain controls couldn't be loaded for this email."];
  const affected = content.roads.filter((road) => road.control);
  if (affected.length === 0) {
    return [
      `No chain controls on ${or.format(content.roads.map((road) => road.route))} as of ${asOf}.`,
    ];
  }
  return [
    ...affected.map((road) =>
      road.control === 'Closed'
        ? `${road.route}: closed at ${road.where}.`
        : `${road.route}: ${road.control} chain controls at ${road.where}.`
    ),
    `Other Tahoe routes had no controls as of ${asOf}.`,
    ...(affected.some((road) => road.control !== 'Closed') ? [CHAIN_KEY] : []),
  ];
}

/**
 * Renders one reader's copy of the weekly email. Everything a member or poster
 * typed is escaped; ride places are the public board's canonical names, so a
 * street address in a ride post never reaches the email.
 */
export function renderNewsletter(
  content: NewsletterContent,
  reader: NewsletterReader,
  appUrl: string,
  preview?: NewsletterPreview
): RenderedNewsletter {
  const subject = newsletterSubject(content);
  const intro = introSentences(content);
  const preheader = intro[0];
  const greeting = `Hi ${reader.firstName?.trim() || 'there'},`;
  const shownRides = content.rides.slice(0, SHOWN_RIDES);
  const moreRides = content.rides.length - shownRides.length;
  const sendDay = formatDayLabel(content.issueDate);
  const links = {
    rides: `${appUrl}/rides/find`,
    post: `${appUrl}/rides/post`,
    community: `${appUrl}/community`,
    skiStyle: `${appUrl}/profile/edit?next=${encodeURIComponent('/community?view=buddies')}#ski-style`,
  };
  const snowiest = (content.snow ?? [])[0];
  const showSnowTable = !!snowiest && snowiest.inches >= 1;

  // HTML: a single column of live text in tables, which every mail app renders the same way.
  const row = (html: string, bottom = 16) =>
    `<tr><td style="padding-bottom: ${bottom}px">${html}</td></tr>`;
  const heading = (title: string) =>
    `<tr><td style="padding-bottom: 6px; font-size: 13px; font-weight: 600; color: ${ACCENT}">${title}</td></tr>`;
  const link = (href: string, label: string) =>
    `<a href="${escapeHtml(href)}" style="color: ${ACCENT}">${label}</a>`;

  const html: string[] = [];
  if (preview) {
    html.push(
      row(
        `<div style="background-color: #fef3c7; border-radius: 6px; padding: 14px 16px; font-size: 14px; line-height: 21px; color: #78350f">
          <strong>Preview.</strong> This goes to ${plural(preview.recipientCount, 'member', 'members')} around 3 pm Pacific on ${escapeHtml(sendDay ?? content.issueDate)}, once you approve it. Snow, roads and rides refresh when it sends. If you don't approve it, nothing goes out this week.<br />
          <a href="${escapeHtml(preview.approveUrl)}" style="display: inline-block; margin-top: 10px; background-color: #92400e; color: #ffffff; text-decoration: none; font-weight: 600; padding: 9px 16px; border-radius: 6px">Approve Thursday's email</a>
        </div>`,
        20
      )
    );
  }
  html.push(
    `<tr><td style="padding-bottom: 20px; font-size: 15px; font-weight: 700; color: #0f172a">RideShare<span style="color: ${ACCENT}">Tahoe</span></td></tr>`,
    row(escapeHtml(greeting)),
    row(htmlText(intro.join(' ')), 24)
  );

  html.push(heading('Snow in the next 7 days'));
  if (showSnowTable) {
    const cells = content.snow!.map(
      (resort) => `<tr>
        <td style="padding: 6px 0; border-bottom: 1px solid #f1f5f9">${escapeHtml(resort.resort)}</td>
        <td align="right" style="padding: 6px 0; border-bottom: 1px solid #f1f5f9; font-weight: 600">${escapeHtml(formatInches(resort.inches))}</td>
        <td align="right" style="padding: 6px 0 6px 12px; border-bottom: 1px solid #f1f5f9; color: #6b7280">${resort.snowiestDay && resort.inches >= 1 ? `most on ${escapeHtml(weekday(resort.snowiestDay))}` : ''}</td>
      </tr>`
    );
    html.push(
      row(
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size: 14px; line-height: 20px; color: #1f2937">${cells.join('')}</table>`,
        6
      )
    );
  } else {
    html.push(
      row(
        content.snow
          ? 'No resort has more than an inch in the forecast.'
          : "The National Weather Service forecast couldn't be loaded for this email.",
        6
      )
    );
  }
  html.push(
    row(
      `<span style="font-size: 12px; color: #6b7280">National Weather Service forecast as of ${escapeHtml(tahoeTimeLabel(content.asOf))}.</span>`,
      24
    )
  );

  html.push(heading('Rides with open seats'));
  for (const ride of shownRides) {
    html.push(
      row(
        `<strong>${escapeHtml(ride.from)} &rarr; ${escapeHtml(ride.to)}</strong><br />
        <span style="color: #4b5563">${escapeHtml(rideDetails(ride))}</span><br />
        ${link(links.community, ride.postingType === 'driver' ? 'Request a seat' : 'Message them')}`,
        12
      )
    );
  }
  const rideSummary = [
    shownRides.length === 0 ? 'No drivers have posted for the next 10 days yet.' : null,
    moreRides > 0 ? `${plural(moreRides, 'more ride', 'more rides')} on the board.` : null,
    content.ridersLooking > 0
      ? `${plural(content.ridersLooking, 'person is', 'people are')} looking for a ride.`
      : null,
  ]
    .filter(Boolean)
    .join(' ');
  html.push(
    row(
      `${rideSummary ? `${escapeHtml(rideSummary)} ` : ''}${link(links.rides, 'See all rides')} or ${link(links.post, 'post your seats')}.`,
      24
    )
  );

  html.push(
    heading('Find ski buddies'),
    row(
      `New on RideShareTahoe: add the mountains you ride and the days you go, and see who else does. Say hi starts a message, so the next carpool can start there. ${link(links.skiStyle, 'Add your ski style')}`,
      24
    )
  );

  html.push(heading('Roads'));
  for (const line of roadLines(content)) {
    html.push(
      row(
        line === CHAIN_KEY
          ? `<span style="font-size: 13px; line-height: 19px; color: #6b7280">${htmlText(line)}</span>`
          : htmlText(line),
        8
      )
    );
  }
  html.push(
    row(
      `Check before you leave: ${link('https://quickmap.dot.ca.gov', 'Caltrans QuickMap')} for California, and ${link('https://www.nvroads.com', 'nvroads.com')} for Mt. Rose and Kingsbury.`,
      24
    ),
    row('See you up there,<br />Kaia', 12),
    row('Questions, or a ride you want help filling? Reply to this email. I read every one.', 24),
    `<tr><td style="border-top: 1px solid #e5e7eb; padding-top: 14px; font-size: 12px; line-height: 17px; color: #6b7280">
      You're getting this because you have a RideShareTahoe account.
      <a href="${escapeHtml(reader.unsubscribeUrl)}" style="color: #6b7280">Unsubscribe</a> from updates like this.<br />RideShareTahoe &middot; Market St, San Francisco, CA
    </td></tr>`
  );

  const document = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light only" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin: 0; padding: 0; background-color: #ffffff">
    <div style="display: none; max-height: 0; overflow: hidden; color: #ffffff">${escapeHtml(preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #ffffff">
      <tr>
        <td align="center" style="padding: 24px 16px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 560px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 15px; line-height: 23px; color: #1f2937">
            ${html.join('\n')}
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    ...(preview
      ? [
          `PREVIEW: this goes to ${plural(preview.recipientCount, 'member', 'members')} around 3 pm Pacific on ${sendDay}, once you approve it. Snow, roads and rides refresh when it sends. If you don't approve it, nothing goes out this week.`,
          `Approve Thursday's email: ${preview.approveUrl}`,
          '',
        ]
      : []),
    greeting,
    '',
    intro.join(' '),
    '',
    'SNOW IN THE NEXT 7 DAYS',
    ...(showSnowTable
      ? content.snow!.map(
          (resort) =>
            `${resort.resort}: ${formatInches(resort.inches)}${resort.snowiestDay && resort.inches >= 1 ? `, most on ${weekday(resort.snowiestDay)}` : ''}`
        )
      : [
          content.snow
            ? 'No resort has more than an inch in the forecast.'
            : "The forecast couldn't be loaded.",
        ]),
    `National Weather Service forecast as of ${tahoeTimeLabel(content.asOf)}.`,
    '',
    'RIDES WITH OPEN SEATS',
    ...shownRides.map((ride) => `${ride.from} -> ${ride.to}: ${rideDetails(ride)}`),
    ...(rideSummary ? [rideSummary] : []),
    `See all rides: ${links.rides}`,
    `Post your seats: ${links.post}`,
    '',
    'FIND SKI BUDDIES',
    'New on RideShareTahoe: add the mountains you ride and the days you go, and see who else does.',
    `Add your ski style: ${links.skiStyle}`,
    '',
    'ROADS',
    ...roadLines(content),
    'Check before you leave: Caltrans QuickMap (quickmap.dot.ca.gov) for California, and nvroads.com for Mt. Rose and Kingsbury.',
    '',
    'See you up there,',
    'Kaia',
    '',
    'Questions, or a ride you want help filling? Reply to this email. I read every one.',
    '',
    "You're getting this because you have a RideShareTahoe account.",
    `Unsubscribe: ${reader.unsubscribeUrl}`,
    'RideShareTahoe, Market St, San Francisco, CA',
  ].join('\n');

  return { subject, preheader, html: document, text };
}
