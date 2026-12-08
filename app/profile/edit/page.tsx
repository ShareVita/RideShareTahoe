'use client';

import Link from 'next/link';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { useUserProfile } from '@/hooks/useProfile';
import ProfileForm from './ProfileForm';

/**
 * Renders the authenticated user's profile edit form along with helper actions.
 * This is a protected route - unauthenticated users will be redirected to login.
 */
export default function ProfileEditPage() {
  const { user, isLoading: authLoading } = useProtectedRoute();
  const { data: profile, isLoading: profileLoading, error: profileError } = useUserProfile();

  if (authLoading || profileLoading) {
    return (
      <div className="min-h-screen w-full bg-white dark:bg-slate-950 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin h-12 w-12 border-4 border-blue-600 dark:border-blue-400 border-t-transparent rounded-full mx-auto mb-4" />
          <p className="text-gray-600 dark:text-slate-300">Loading profile editor...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return null; // useProtectedRoute handles redirect
  }

  if (profileError) {
    return (
      <div className="min-h-screen w-full bg-white dark:bg-slate-950 flex items-center justify-center">
        <div className="max-w-md rounded-xl bg-white/80 dark:bg-slate-900/90 px-6 py-8 shadow-lg text-center">
          <h2 className="text-2xl font-semibold text-gray-900 dark:text-slate-50">
            Unable to load profile
          </h2>
          <p className="text-gray-600 dark:text-slate-300">
            {profileError.message || 'Please try again later.'}
          </p>
        </div>
      </div>
    );
  }

  // New members arrive here straight from their first sign-in, before any
  // profile exists, so there is nothing to edit or go back to yet.
  const isSetup = !profile?.first_name;

  return (
    <div className="min-h-screen w-full bg-white dark:bg-slate-950">
      <div className="mx-auto max-w-4xl space-y-6 py-10 px-4 sm:px-6 lg:px-8">
        <header className="space-y-2">
          <p className="text-sm font-medium text-blue-600 dark:text-blue-400">Profile</p>
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-3xl font-semibold text-gray-900 dark:text-slate-50">
              {isSetup ? 'Set up your profile' : 'Edit profile'}
            </h1>
            {!isSetup && (
              <Link
                href="/profile"
                className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border border-blue-200 dark:border-blue-700 px-4 text-sm font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800"
              >
                Back to profile
              </Link>
            )}
          </div>
          {isSetup && (
            <p className="text-gray-600 dark:text-slate-300">
              Add your name and ZIP code to start finding rides. Everything else is optional.
            </p>
          )}
        </header>

        <ProfileForm initialData={profile || {}} />
      </div>
    </div>
  );
}
