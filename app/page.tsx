import { getSEOTags } from '@/libs/seo';
import LandingPage from '@/components/landing/LandingPage';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { fetchPublicUpcomingRides, type PublicRide } from '@/libs/rides/publicRides';
import { redirect } from 'next/navigation';

export const metadata = getSEOTags({
  title: 'Carpool to Tahoe | RideShareTahoe',
  description:
    'Find or post a carpool to, from, or around Lake Tahoe. RideShareTahoe connects Bay Area riders headed to Palisades, Northstar, Heavenly, Kirkwood & more—share gas, cut traffic, and meet mountain friends.',
  canonicalUrlRelative: '/',
  openGraph: {
    title: 'Carpool to Tahoe | RideShareTahoe',
    description:
      'Community-run carpools to and from Tahoe. Save money, reduce traffic, and meet mountain friends.',
    image: '/hero-bg.png',
  },
});

/**
 * The landing page of the application.
 * Checks for an authenticated user session.
 * - If authenticated, redirects to /community.
 * - If not, renders the LandingPage component with the next public ride posts.
 */
export default async function Home() {
  const supabase = await createClient();
  const [
    {
      data: { user },
    },
    upcomingRides,
  ] = await Promise.all([supabase.auth.getUser(), loadUpcomingRides()]);

  if (user) {
    redirect('/community');
  }

  return <LandingPage upcomingRides={upcomingRides} />;
}

/** The same public projection Find a Ride shows. If it fails, the home page leaves the section out. */
async function loadUpcomingRides(): Promise<PublicRide[]> {
  try {
    return await fetchPublicUpcomingRides(createAdminClient());
  } catch (error) {
    console.error('Home page could not load upcoming rides:', error);
    return [];
  }
}
