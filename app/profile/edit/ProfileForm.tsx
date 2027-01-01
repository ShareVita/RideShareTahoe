'use client';

import React, { FormEvent, useEffect, useId, useState, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useUpdateProfile, useUserConsents, type UpdatableProfileData } from '@/hooks/useProfile';
import { geocodeZipCode } from '@/libs/geocoding';
import { trackSignupConversion } from '@/libs/googleAds';
import PhotoUpload from '@/components/ui/PhotoUpload';
import toast from 'react-hot-toast';
import { safeNextPath } from '@/lib/authRedirect';
import { socialHref } from '@/libs/socialLinks';
import { isStaffImpersonatingName } from '@/libs/validation';
import {
  SKI_DAYS,
  SKI_LEVELS,
  SKI_MOUNTAINS,
  SKI_PASSES,
  SKI_RIDE_ROLES,
  SKI_SPORTS,
} from '@/libs/community/skiStyle';

const PRONOUN_OPTIONS = [
  { value: 'he/him', label: 'He/Him' },
  { value: 'she/her', label: 'She/Her' },
  { value: 'they/them', label: 'They/Them' },
  { value: 'prefer not to answer', label: 'Prefer not to answer' },
];

const SOCIAL_FIELDS = [
  { key: 'facebook_url', kind: 'facebook', label: 'Facebook', placeholder: '@handle or link' },
  { key: 'instagram_url', kind: 'instagram', label: 'Instagram', placeholder: '@handle or link' },
  { key: 'linkedin_url', kind: 'linkedin', label: 'LinkedIn', placeholder: '@handle or link' },
  { key: 'airbnb_url', kind: 'airbnb', label: 'Airbnb', placeholder: 'Link to your profile' },
] as const;

interface ProfileFormState {
  first_name: string;
  last_name: string;
  profile_photo_url: string;

  pronouns: string;
  street_address: string;
  city: string;
  state: string;
  zip_code: string;
  display_lat: number | null;
  display_lng: number | null;
  bio: string;

  facebook_url: string;
  instagram_url: string;
  linkedin_url: string;
  airbnb_url: string;

  ski_sport: string;
  ski_level: string;
  ski_mountains: string[];
  ski_pass: string;
  ski_days: string;
  ski_ride_role: string;
  show_in_buddies: boolean;
}

type SkiChoiceKey = 'ski_sport' | 'ski_level' | 'ski_pass' | 'ski_days' | 'ski_ride_role';

interface ChoiceGroupProps {
  label: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  selected: readonly string[];
  // eslint-disable-next-line no-unused-vars
  onToggle: (value: string) => void;
}

/** A row of chips; each is a toggle button, so every choice can also be cleared. */
function ChoiceGroup({ label, options, selected, onToggle }: Readonly<ChoiceGroupProps>) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="space-y-2">
      <p id={labelId} className="text-sm font-semibold text-gray-600 dark:text-slate-400">
        {label}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const on = selected.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(option.value)}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors ${
                on
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-gray-300 bg-white text-gray-800 hover:border-blue-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface ProfileFormProps {
  readonly initialData: Record<string, unknown>;
}

/**
 * Form component for editing user profile information.
 * Handles validation, geocoding, and submission to the API.
 */
export default function ProfileForm({ initialData }: ProfileFormProps) {
  const router = useRouter();
  const updateProfile = useUpdateProfile();
  const { data: consents } = useUserConsents();

  // Check if user has already agreed to all legal documents
  const hasExistingConsent = useMemo(() => {
    if (!consents) return false;
    const documentTypes = ['tos', 'privacy_policy', 'community_guidelines'];
    return documentTypes.every((type) => consents.some((c) => c.document_type === type));
  }, [consents]);

  const [agreedToTerms, setAgreedToTerms] = useState(false);

  // Detect if this is a first-time profile creation
  const isFirstTimeUser = useMemo(
    () => !initialData.first_name || initialData.first_name === '',
    [initialData.first_name]
  );

  // Safely coerce incoming profile values to expected types
  const safeString = (value: unknown, fallback = ''): string =>
    typeof value === 'string' ? value : fallback;

  const [formState, setFormState] = useState<ProfileFormState>({
    first_name: safeString(initialData.first_name),
    last_name: safeString(initialData.last_name),
    profile_photo_url: safeString(initialData.profile_photo_url),

    pronouns: safeString(initialData.pronouns),
    street_address: safeString(initialData.street_address),
    city: safeString(initialData.city),
    state: safeString(initialData.state),
    zip_code: safeString(initialData.zip_code),

    display_lat: typeof initialData.display_lat === 'number' ? initialData.display_lat : null,
    display_lng: typeof initialData.display_lng === 'number' ? initialData.display_lng : null,
    bio: safeString(initialData.bio),

    facebook_url: safeString(initialData.facebook_url),
    instagram_url: safeString(initialData.instagram_url),
    linkedin_url: safeString(initialData.linkedin_url),
    airbnb_url: safeString(initialData.airbnb_url),

    ski_sport: safeString(initialData.ski_sport),
    ski_level: safeString(initialData.ski_level),
    ski_mountains: Array.isArray(initialData.ski_mountains)
      ? SKI_MOUNTAINS.filter((mountain) =>
          (initialData.ski_mountains as unknown[]).includes(mountain)
        )
      : [],
    ski_pass: safeString(initialData.ski_pass),
    ski_days: safeString(initialData.ski_days),
    ski_ride_role: safeString(initialData.ski_ride_role),
    show_in_buddies: initialData.show_in_buddies !== false,
  });
  const currentZip = useRef(formState.zip_code);

  // Links such as "Add your ski style" open the form at that section.
  useEffect(() => {
    if (window.location.hash === '#ski-style') {
      document.getElementById('ski-style')?.scrollIntoView({ block: 'start' });
    }
  }, []);

  // Tapping the selected choice again clears it; every ski style field is optional.
  const toggleSkiChoice = (key: SkiChoiceKey, value: string) =>
    setFormState((prev) => ({ ...prev, [key]: prev[key] === value ? '' : value }));
  const toggleMountain = (mountain: string) =>
    setFormState((prev) => ({
      ...prev,
      ski_mountains: SKI_MOUNTAINS.filter((option) =>
        option === mountain
          ? !prev.ski_mountains.includes(option)
          : prev.ski_mountains.includes(option)
      ),
    }));

  const handleInputChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = event.target;
    if (name === 'zip_code') {
      currentZip.current = value;
      setValidationStatus('idle');
      setValidationMessage('');
    }
    setFormState((prev) => ({
      ...prev,
      [name]: value,
      ...(name === 'zip_code' ? { city: '', state: '', display_lat: null, display_lng: null } : {}),
    }));
  };

  const savePhoto = useUpdateProfile();
  const handlePhotoUpload = (url: string) => {
    setFormState((prev) => ({
      ...prev,
      profile_photo_url: url,
    }));
    // A new or removed photo takes effect right away, as members expect, rather
    // than waiting for Save. New members have no profile yet; theirs saves with the form.
    if (!isFirstTimeUser) {
      savePhoto.mutate(
        { profileData: { profile_photo_url: url || null } },
        {
          onSuccess: () => toast.success(url ? 'Photo saved' : 'Photo removed'),
          onError: (error) => toast.error(`Couldn't save your photo. ${error.message}`),
        }
      );
    }
  };

  const [validationStatus, setValidationStatus] = useState<
    'idle' | 'validating' | 'success' | 'error'
  >('idle');
  const [validationMessage, setValidationMessage] = useState<string>('');
  const [hasSubmitted, setHasSubmitted] = useState(false);
  // A missing name shows after the first Save; a staff name shows at once. Both clear when fixed.
  const nameError = (value: string, missing: string) => {
    if (hasSubmitted && !value.trim()) return missing;
    if (isStaffImpersonatingName(value)) {
      return 'Names can’t include words like Support, Admin, Official or RideShareTahoe.';
    }
    return undefined;
  };
  const firstNameError = nameError(formState.first_name, 'Enter your first name.');
  const lastNameError = nameError(formState.last_name, 'Enter your last name.');
  // A name or an email in a social field can't be linked, so ask for a handle or link.
  const invalidSocials = SOCIAL_FIELDS.filter(
    ({ key, kind }) => formState[key].trim() && !socialHref(kind, formState[key])
  ).map(({ key }) => key);
  const termsMissing = hasSubmitted && !hasExistingConsent && !agreedToTerms;

  const handleValidateLocation = async () => {
    const zip = formState.zip_code.trim();
    if (!/^\d{5}$/.test(zip)) {
      setValidationStatus('error');
      setValidationMessage('Enter a 5-digit US ZIP code.');
      return null;
    }

    setValidationStatus('validating');
    setValidationMessage('Checking location...');

    const coords = await geocodeZipCode(zip);
    if (currentZip.current.trim() !== zip) return null;

    if (coords) {
      setFormState((prev) => ({
        ...prev,
        city: coords.city,
        state: coords.state,
        display_lat: coords.lat,
        display_lng: coords.lng,
      }));
      setValidationStatus('success');
      setValidationMessage(`Location found: ${coords.city}, ${coords.state}.`);
    } else {
      setFormState((prev) => ({
        ...prev,
        display_lat: null,
        display_lng: null,
      }));
      setValidationStatus('error');
      setValidationMessage('Could not find that ZIP code. Check it and try again.');
    }
    return coords;
  };

  const buildPayload = (): UpdatableProfileData => {
    const sanitized: UpdatableProfileData = {
      first_name: formState.first_name.trim() || null,
      last_name: formState.last_name.trim() || null,
      profile_photo_url: formState.profile_photo_url || null,

      pronouns: formState.pronouns || null,
      street_address: formState.street_address.trim() || null,
      city: formState.city.trim() || null,
      state: formState.state.trim() || null,
      zip_code: formState.zip_code.trim() || null,

      display_lat: formState.display_lat,
      display_lng: formState.display_lng,
      bio: formState.bio.trim() || null,

      facebook_url: socialHref('facebook', formState.facebook_url),
      instagram_url: socialHref('instagram', formState.instagram_url),
      linkedin_url: socialHref('linkedin', formState.linkedin_url),
      airbnb_url: socialHref('airbnb', formState.airbnb_url),

      ski_sport: formState.ski_sport || null,
      ski_level: formState.ski_level || null,
      ski_mountains: formState.ski_mountains.length > 0 ? formState.ski_mountains : null,
      ski_pass: formState.ski_pass || null,
      ski_days: formState.ski_days || null,
      ski_ride_role: formState.ski_ride_role || null,
      show_in_buddies: formState.show_in_buddies,
    };

    return sanitized;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setHasSubmitted(true);

    const zipInvalid = !/^\d{5}$/.test(formState.zip_code.trim());
    if (zipInvalid) {
      setValidationStatus('error');
      setValidationMessage('Enter a 5-digit US ZIP code.');
    }
    // Check every field at once and take the member to the first problem, in
    // page order; the form is long, so an error by the Save button goes unseen.
    const firstInvalid = (
      [
        [
          'first_name',
          !formState.first_name.trim() || isStaffImpersonatingName(formState.first_name),
        ],
        ['last_name', !formState.last_name.trim() || isStaffImpersonatingName(formState.last_name)],
        ['zip_code', zipInvalid],
        ...SOCIAL_FIELDS.map(({ key }) => [key, invalidSocials.includes(key)] as const),
        ['terms-agreement', !hasExistingConsent && !agreedToTerms],
      ] as const
    ).find(([, invalid]) => invalid);
    if (firstInvalid) {
      // Centered, so the field and its message sit clear of the header and the Save bar.
      const field = document.getElementById(firstInvalid[0]);
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: 'center' });
      return;
    }
    let location = {
      lat: formState.display_lat,
      lng: formState.display_lng,
      city: formState.city,
      state: formState.state,
    };
    if (location.lat === null || location.lng === null || !location.city || !location.state) {
      const resolved = await handleValidateLocation();
      if (!resolved) return;
      location = resolved;
    }

    updateProfile.mutate(
      {
        profileData: {
          ...buildPayload(),
          city: location.city,
          state: location.state,
          display_lat: location.lat,
          display_lng: location.lng,
        },
        recordConsent: !hasExistingConsent && agreedToTerms,
      },
      {
        onSuccess: () => {
          // The page changes right away, so the inline success text is never seen.
          toast.success('Profile saved');
          // Save sits at the bottom of a long form; without this the next page
          // keeps that scroll position and opens on its footer. Instant, because
          // the site's smooth scrolling would still be moving when it opens.
          window.scrollTo({ top: 0, behavior: 'instant' });
          const next = safeNextPath(new URLSearchParams(window.location.search).get('next'));
          if (isFirstTimeUser) {
            // A completed first profile is the sign-up conversion for Google Ads
            trackSignupConversion();
            // Resume the intended task; discovery is for users without a destination.
            router.push(next || '/onboarding/welcome');
          } else {
            // Back to the profile, where the member can see what changed.
            router.push(next || '/profile');
          }
        },
      }
    );
  };

  const getValidationMessageClass = () => {
    if (validationStatus === 'success') return 'text-green-600 dark:text-green-400';
    if (validationStatus === 'error') return 'text-red-600 dark:text-red-400';
    return 'text-gray-500';
  };

  const getInputClass = (value: string) => {
    const baseClass =
      'w-full rounded-xl border px-4 py-2 focus:outline-none dark:bg-slate-800 dark:text-white';
    if (hasSubmitted && !value.trim()) {
      return `${baseClass} border-red-500 focus:border-red-500 dark:border-red-500`;
    }
    return `${baseClass} border-gray-200 focus:border-blue-500 dark:border-slate-600 dark:focus:border-blue-400`;
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 rounded-3xl bg-white/90 dark:bg-slate-900/90 p-6 shadow-xl shadow-blue-100/70 dark:shadow-slate-950/50"
    >
      <section className="mb-6">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-slate-50 mb-4">
          Profile Photo
        </h2>
        <PhotoUpload
          id="profile-photo-upload"
          initialPhotoUrl={formState.profile_photo_url}
          onPhotoUploaded={handlePhotoUpload}
          bucketName="profile-photos"
        />
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-2">
          <span className="text-sm font-semibold text-gray-600 dark:text-slate-400">
            First name
          </span>
          <input
            id="first_name"
            name="first_name"
            autoComplete="given-name"
            value={formState.first_name}
            onChange={handleInputChange}
            aria-invalid={Boolean(firstNameError)}
            aria-describedby={firstNameError ? 'first_name-error' : undefined}
            className={getInputClass(formState.first_name)}
          />
          {firstNameError && (
            <span id="first_name-error" className="block text-sm text-red-600 dark:text-red-400">
              {firstNameError}
            </span>
          )}
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold text-gray-600 dark:text-slate-400">Last name</span>
          <input
            id="last_name"
            name="last_name"
            autoComplete="family-name"
            value={formState.last_name}
            onChange={handleInputChange}
            aria-invalid={Boolean(lastNameError)}
            aria-describedby={lastNameError ? 'last_name-error' : undefined}
            className={getInputClass(formState.last_name)}
          />
          {lastNameError && (
            <span id="last_name-error" className="block text-sm text-red-600 dark:text-red-400">
              {lastNameError}
            </span>
          )}
        </label>

        <label className="space-y-2">
          <span className="text-sm font-semibold text-gray-600 dark:text-slate-400">
            Pronouns <span className="text-xs font-normal text-gray-500"> (optional)</span>
          </span>
          <select
            name="pronouns"
            value={formState.pronouns}
            onChange={handleInputChange}
            className="w-full min-h-11 rounded-xl border border-gray-200 dark:border-slate-600 dark:bg-slate-800 dark:text-white px-3 py-2 focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none"
          >
            {/* Selectable, so pronouns can be removed once set. */}
            <option value="">None</option>
            {PRONOUN_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-2">
          <span className="text-sm font-semibold text-gray-600 dark:text-slate-400">
            ZIP code (required)
          </span>
          <input
            id="zip_code"
            name="zip_code"
            inputMode="numeric"
            autoComplete="postal-code"
            aria-describedby="zip-help zip-status"
            value={formState.zip_code}
            onChange={handleInputChange}
            className={getInputClass(formState.zip_code)}
          />
        </label>
        <div className="sm:col-span-2 text-sm text-gray-600 dark:text-gray-300">
          <p id="zip-help">
            We use your ZIP code to show rides leaving near you on Community. Only your city and
            approximate location are shared — no street address needed.
          </p>
          {formState.city && formState.state && (
            <p className="mt-2">
              Location: {formState.city}, {formState.state}
            </p>
          )}
        </div>
      </section>

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={handleValidateLocation}
          disabled={validationStatus === 'validating' || updateProfile.isPending}
          className="rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50"
        >
          {validationStatus === 'validating' ? 'Checking...' : 'Check ZIP code'}
        </button>
        <div className="flex flex-col">
          {validationMessage && (
            <span
              id="zip-status"
              role="status"
              className={`text-sm ${getValidationMessageClass()}`}
            >
              {validationMessage}
            </span>
          )}
          {validationStatus === 'error' && (
            <a
              href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(
                formState.zip_code
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline mt-1"
            >
              Search on OpenStreetMap
            </a>
          )}
        </div>
      </div>

      <label className="space-y-2">
        <span className="text-sm font-semibold text-gray-600 dark:text-slate-400">
          Bio <span className="text-xs font-normal text-gray-500"> (optional)</span>
        </span>
        <textarea
          name="bio"
          value={formState.bio}
          onChange={handleInputChange}
          rows={4}
          className="w-full rounded-2xl border border-gray-200 dark:border-slate-600 dark:bg-slate-800 dark:text-white p-4 text-sm focus:border-blue-500 dark:focus:border-blue-400 focus:outline-none"
        />
      </label>

      <section id="ski-style" className="space-y-4 scroll-mt-24">
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-slate-50">
            Ski style <span className="text-sm font-normal text-gray-500"> (optional)</span>
          </h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            Shown on your profile and in Find ski buddies, so people who ride your mountains can
            find you.
          </p>
        </div>
        <ChoiceGroup
          label="Ski or snowboard"
          options={SKI_SPORTS}
          selected={[formState.ski_sport]}
          onToggle={(value) => toggleSkiChoice('ski_sport', value)}
        />
        <ChoiceGroup
          label="Level"
          options={SKI_LEVELS}
          selected={[formState.ski_level]}
          onToggle={(value) => toggleSkiChoice('ski_level', value)}
        />
        <ChoiceGroup
          label="Mountains"
          options={SKI_MOUNTAINS.map((mountain) => ({ value: mountain, label: mountain }))}
          selected={formState.ski_mountains}
          onToggle={toggleMountain}
        />
        <ChoiceGroup
          label="Pass"
          options={SKI_PASSES}
          selected={[formState.ski_pass]}
          onToggle={(value) => toggleSkiChoice('ski_pass', value)}
        />
        <ChoiceGroup
          label="Usually go"
          options={SKI_DAYS}
          selected={[formState.ski_days]}
          onToggle={(value) => toggleSkiChoice('ski_days', value)}
        />
        <ChoiceGroup
          label="Drive or ride"
          options={SKI_RIDE_ROLES}
          selected={[formState.ski_ride_role]}
          onToggle={(value) => toggleSkiChoice('ski_ride_role', value)}
        />
        <label
          htmlFor="show_in_buddies"
          className="flex min-h-11 cursor-pointer items-center justify-between gap-4 border-t border-gray-200 pt-3 text-sm text-gray-800 dark:border-slate-700 dark:text-slate-200"
        >
          Show me in Find ski buddies
          <button
            id="show_in_buddies"
            type="button"
            role="switch"
            aria-checked={formState.show_in_buddies}
            onClick={() =>
              setFormState((prev) => ({ ...prev, show_in_buddies: !prev.show_in_buddies }))
            }
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors ${
              formState.show_in_buddies ? 'bg-green-600' : 'bg-gray-300 dark:bg-slate-600'
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-6 w-6 rounded-full bg-white shadow transition-transform ${
                formState.show_in_buddies ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </label>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-slate-50">
          Social links <span className="text-sm font-normal text-gray-500"> (optional)</span>
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {SOCIAL_FIELDS.map((field) => {
            const invalid = hasSubmitted && invalidSocials.includes(field.key);
            return (
              <label key={field.key} className="space-y-1">
                <span className="text-sm font-semibold text-gray-600 dark:text-slate-400">
                  {field.label}
                </span>
                <input
                  id={field.key}
                  name={field.key}
                  value={formState[field.key]}
                  onChange={handleInputChange}
                  placeholder={field.placeholder}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-invalid={invalid}
                  aria-describedby={invalid ? `${field.key}-error` : undefined}
                  className={`w-full min-h-11 rounded-xl border px-4 py-2 focus:outline-none dark:bg-slate-800 dark:text-white ${
                    invalid
                      ? 'border-red-500 dark:border-red-500'
                      : 'border-gray-200 focus:border-blue-500 dark:border-slate-600 dark:focus:border-blue-400'
                  }`}
                />
                {invalid && (
                  <span
                    id={`${field.key}-error`}
                    className="block text-sm text-red-600 dark:text-red-400"
                  >
                    {field.kind === 'airbnb'
                      ? 'Paste the link to your Airbnb profile, or clear this.'
                      : `Enter your ${field.label} @handle or a link, or clear this.`}
                  </span>
                )}
              </label>
            );
          })}
        </div>
      </section>

      {/* Terms Agreement Checkbox */}
      <div
        className={`flex flex-wrap items-start gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 ${termsMissing ? 'ring-1 ring-red-500' : ''}`}
      >
        <input
          type="checkbox"
          id="terms-agreement"
          checked={hasExistingConsent || agreedToTerms}
          disabled={hasExistingConsent}
          aria-invalid={termsMissing}
          aria-describedby={termsMissing ? 'terms-error' : undefined}
          onChange={(e) => setAgreedToTerms(e.target.checked)}
          className="mt-1 h-4 w-4 rounded border-gray-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 disabled:opacity-60"
        />
        <label
          htmlFor="terms-agreement"
          className={`flex-1 text-sm ${hasExistingConsent ? 'text-gray-500 dark:text-gray-400' : 'text-gray-700 dark:text-gray-300'}`}
        >
          I agree to the{' '}
          <a
            href="/tos"
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 dark:text-blue-400 hover:underline"
          >
            Terms of Service
          </a>
          ,{' '}
          <a
            href="/privacy-policy"
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 dark:text-blue-400 hover:underline"
          >
            Privacy Policy
          </a>
          , and{' '}
          <a
            href="/community-guidelines"
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 dark:text-blue-400 hover:underline"
          >
            Community Guidelines
          </a>
        </label>
        {termsMissing && (
          <p id="terms-error" className="basis-full text-sm text-red-600 dark:text-red-400">
            Check the box to agree before saving.
          </p>
        )}
      </div>

      {/* Stays on screen: the form runs about three phone screens long. */}
      <div className="sticky bottom-0 z-10 -mx-6 -mb-6 flex flex-col gap-3 rounded-b-3xl border-t border-gray-200 bg-white/95 px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
        <button
          type="submit"
          disabled={updateProfile.isPending || validationStatus === 'validating'}
          className="rounded-2xl bg-blue-600 dark:bg-blue-500 px-6 py-3 text-white transition hover:bg-blue-700 dark:hover:bg-blue-600 disabled:cursor-not-allowed disabled:bg-blue-400 dark:disabled:bg-blue-800"
        >
          {updateProfile.isPending ? 'Saving...' : 'Save profile'}
        </button>
        {updateProfile.error && (
          <p className="text-sm text-red-600 dark:text-red-400" role="alert">
            {updateProfile.error.message}
          </p>
        )}
        {updateProfile.isSuccess && (
          <output className="text-sm text-green-700 dark:text-green-400">
            Profile saved successfully.
          </output>
        )}
      </div>
    </form>
  );
}
