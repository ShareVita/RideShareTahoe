# RideShareTahoe Agent Directives

## 1. Project Identity

RideShareTahoe is a community-driven rideshare platform connecting the Bay Area to Lake Tahoe. Ski season is its busiest time.

- Mission: Cost-sharing, community building, and reducing carbon footprint.
- Vibe: Trust, Safety, Community (Green/Blue/White palette).

## 2. Tech Stack & Standards

- Framework: Next.js 16 (App Router) with React 19. Use Server Components by default; add 'use client' only when interaction is required.
- Database: Supabase (PostgreSQL). RLS (Row Level Security) is mandatory on all tables. Signed-out visitors have no table grants; public pages read through server code.
- Client data: React Query (`useQuery`) for lists that refetch on filter or page changes, so an older response can't replace a newer one.
- Styling: Tailwind CSS 4 with daisyUI 5. Mobile-first approach (<div class="block md:flex">).
- Email: Resend, through `libs/email/sendEmail.ts`, which logs every send in `email_events`.
- Language: TypeScript. Strict mode. No any.

## 3. Critical Domain Rules (Non-Negotiable)

### Privacy & Safety

- Location: NEVER expose exact user coordinates or addresses to the frontend.
- Write: Exact address, phone and email live in `user_private_info` (readable only by its owner and admins).
- Read: Profiles carry only `display_lat`/`display_lng`, which a database trigger rounds to 2 decimals (about 1 km).
- Contact Info: Phone numbers and emails are private. Communication happens via in-app conversations.

### Data Model Logic

- Round Trips: A round trip is NOT a single database record. It is TWO records in the rides table (one trip_direction: 'departure', one trip_direction: 'return') linked by a shared round_trip_group_id.

- Posting Types:
  - driver: Has capacity, car details, price.
  - passenger: Has only start/end/time.
  - flexible: Can drive or ride.

- Seats: The database counts them. Available seats are total seats minus invited, confirmed and completed bookings; pending requests reserve nothing. Never write seat counts from the app.
- Times: Ride dates and times are Tahoe time (`TAHOE_TIME_ZONE` in `lib/dateFormat.ts`), whatever the viewer's time zone.

## 4. UI/UX Guidelines

- Mobile First: Most members use phones. Touch targets must be 44px+.
- Trust Signals: Show the member's photo and name, linked to their profile, next to their posts and messages.
- Empty States: Never leave a blank page. Provide a specific CTA (e.g., "No rides yet? Be the first to post one!").

## 5. Testing Instructions

- Unit tests: `npm run test`. Integration tests against local Supabase: `npm run test:integration` (setup in `docs/tests/README.md`).
- Smoke Test: Driver posts -> Passenger requests a seat -> Driver approves in Messages -> both get an email.
- Privacy Check: Inspect network requests to ensure no `user_private_info` fields are returned in public JSON payloads.
