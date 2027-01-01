import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query';
import type { Session, User } from '@supabase/supabase-js';
import React from 'react';
import ProfileEditPage from './page';
import { geocodeZipCode } from '@/libs/geocoding';
import { useUser } from '@/components/providers/SupabaseUserProvider';
import {
  useUpdateProfile,
  useUserProfile,
  useUserConsents,
  type UpdateProfileOptions,
  type UserProfile,
} from '@/hooks/useProfile';

jest.mock('@/components/providers/SupabaseUserProvider', () => ({
  useUser: jest.fn(),
}));

jest.mock('@/hooks/useProfile', () => ({
  useUserProfile: jest.fn(),
  useUpdateProfile: jest.fn(),
  useUserConsents: jest.fn(),
}));
jest.mock('@/libs/geocoding', () => ({ geocodeZipCode: jest.fn() }));

const pushMock = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
    replace: jest.fn(),
    prefetch: jest.fn().mockResolvedValue(undefined),
  }),
}));

const useUserMock = useUser as jest.MockedFunction<typeof useUser>;
const useUserProfileMock = useUserProfile as jest.MockedFunction<typeof useUserProfile>;
const useUpdateProfileMock = useUpdateProfile as jest.MockedFunction<typeof useUpdateProfile>;
const useUserConsentsMock = useUserConsents as jest.MockedFunction<typeof useUserConsents>;
const mutateMock = jest.fn();

const defaultProfile: UserProfile = {
  id: 'user-123',
  first_name: 'Jane',
  last_name: 'Doe',
  email: 'jane@example.com',
  avatar_url: '',
  role: 'driver',
  city: 'Tahoe City',
  state: 'CA',
  bio: 'I love ridesharing together with neighbors.',
  support_story: 'I lost my job and can offer rides.',
  support_preferences: ['elderly_passengers'],
  facebook_url: 'https://facebook.com/jane',
  instagram_url: 'https://instagram.com/jane',
  linkedin_url: 'https://linkedin.com/in/jane',
  airbnb_url: '',
  display_lat: 39.0968,
  display_lng: -120.0324,
  profile_photo_url: '',
  street_address: '123 Main St',
  zip_code: '96145',
};

const mockUser: User = {
  id: 'user-123',
  email: 'jane@example.com',
  aud: 'authenticated',
  app_metadata: {},
  user_metadata: {},
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const defaultSession: Session | null = null;

const createProfileQuery = (
  overrides: Partial<UseQueryResult<UserProfile | null, Error>> = {}
): UseQueryResult<UserProfile | null, Error> =>
  ({
    data: overrides.data ?? defaultProfile,
    error: overrides.error ?? null,
    isLoading: overrides.isLoading ?? false,
    isSuccess: overrides.isSuccess ?? true,
    isError: overrides.isError ?? false,
    status: overrides.status ?? 'success',
    fetchStatus: overrides.fetchStatus ?? 'idle',
    failureCount: overrides.failureCount ?? 0,
    isFetching: overrides.isFetching ?? false,
    isRefetching: overrides.isRefetching ?? false,
    refetch: overrides.refetch ?? jest.fn(),
    dataUpdatedAt: overrides.dataUpdatedAt ?? Date.now(),
    errorUpdatedAt: overrides.errorUpdatedAt ?? Date.now(),
    ...overrides,
  }) as UseQueryResult<UserProfile | null, Error>;

const createMutationResult = (
  overrides: Partial<UseMutationResult<UserProfile, Error, UpdateProfileOptions, unknown>> = {}
): UseMutationResult<UserProfile, Error, UpdateProfileOptions, unknown> =>
  ({
    mutate: mutateMock,
    mutateAsync: jest.fn(),
    reset: jest.fn(),
    isSuccess: overrides.isSuccess ?? false,
    isError: overrides.isError ?? false,
    isIdle: overrides.isIdle ?? true,
    status: overrides.status ?? 'idle',
    failureCount: overrides.failureCount ?? 0,
    variables: overrides.variables,
    data: overrides.data,
    error: overrides.error ?? null,
    context: overrides.context,
    isPaused: overrides.isPaused ?? false,
    ...overrides,
  }) as UseMutationResult<UserProfile, Error, UpdateProfileOptions, unknown>;

const createConsentsQuery = () =>
  ({
    data: [],
    error: null,
    isLoading: false,
    isSuccess: true,
    isError: false,
    status: 'success',
    fetchStatus: 'idle',
    failureCount: 0,
    isFetching: false,
    isRefetching: false,
    refetch: jest.fn(),
    dataUpdatedAt: Date.now(),
    errorUpdatedAt: Date.now(),
  }) as unknown as ReturnType<typeof useUserConsents>;

const setHooksToDefault = () => {
  useUserMock.mockReturnValue({
    user: mockUser,
    session: defaultSession,
    loading: false,
    signOut: jest.fn(),
  });
  useUserProfileMock.mockReturnValue(createProfileQuery());
  useUpdateProfileMock.mockReturnValue(createMutationResult());
  useUserConsentsMock.mockReturnValue(createConsentsQuery());
};

describe('ProfileEditPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mutateMock.mockReset();
    pushMock.mockReset();
    window.history.replaceState({}, '', '/profile/edit');
    globalThis.HTMLElement.prototype.scrollIntoView = jest.fn();
  });

  it.each([
    ['Jane', '/messages?thread=42', '/messages?thread=42'],
    ['', '/messages?thread=42', '/messages?thread=42'],
    ['Jane', '//evil.test', '/profile'],
    ['', '/login', '/onboarding/welcome'],
    ['Jane', '', '/profile'],
    ['', '', '/onboarding/welcome'],
  ])('routes saved profile (%s, %s) to %s', async (firstName, next, destination) => {
    setHooksToDefault();
    useUserProfileMock.mockReturnValue(
      createProfileQuery({ data: { ...defaultProfile, first_name: firstName } })
    );
    window.history.replaceState({}, '', `/profile/edit?next=${encodeURIComponent(next)}`);
    render(<ProfileEditPage />);
    fireEvent.change(screen.getByLabelText(/First name/i), { target: { value: 'Jane' } });
    fireEvent.click(screen.getByLabelText(/I agree to the/i));
    fireEvent.click(screen.getByRole('button', { name: /Save profile/i }));
    expect(mutateMock).toHaveBeenCalled();
    mutateMock.mock.calls[0][1].onSuccess();
    expect(pushMock).toHaveBeenCalledWith(destination);
  });

  it('shows a new member every missing field at once and takes them to the first', () => {
    setHooksToDefault();
    useUserProfileMock.mockReturnValue(
      createProfileQuery({
        data: { ...defaultProfile, first_name: '', last_name: '', zip_code: '' },
      })
    );
    render(<ProfileEditPage />);
    expect(screen.getByRole('heading', { name: 'Set up your profile' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Back to Profile/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Save profile/i }));

    expect(mutateMock).not.toHaveBeenCalled();
    const firstName = screen.getByLabelText(/First name/i);
    expect(firstName).toHaveFocus();
    expect(firstName).toHaveAccessibleDescription('Enter your first name.');
    expect(screen.getByLabelText(/Last name/i)).toHaveAccessibleDescription(
      'Enter your last name.'
    );
    expect(screen.getByRole('status')).toHaveTextContent('Enter a 5-digit US ZIP code.');
    expect(screen.getByLabelText(/I agree to the/i)).toHaveAccessibleDescription(
      'Check the box to agree before saving.'
    );

    // Fixing a field clears its error; the next save goes to what's still missing.
    fireEvent.change(firstName, { target: { value: 'Nora' } });
    fireEvent.change(screen.getByLabelText(/Last name/i), { target: { value: 'Newbie' } });
    expect(screen.queryByText('Enter your first name.')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/ZIP code/i), { target: { value: '94110' } });
    fireEvent.click(screen.getByRole('button', { name: /Save profile/i }));
    expect(screen.getByLabelText(/I agree to the/i)).toHaveFocus();
    expect(mutateMock).not.toHaveBeenCalled();
  });

  it('refuses a name that poses as RideShareTahoe staff and explains why', () => {
    setHooksToDefault();
    render(<ProfileEditPage />);
    const lastName = screen.getByLabelText(/Last name/i);

    // Shown while typing, before Save, so the member knows at once.
    fireEvent.change(lastName, { target: { value: 'Supp0rt' } });
    const staffNameMessage =
      'Names can’t include words like Support, Admin, Official or RideShareTahoe.';
    expect(lastName).toHaveAccessibleDescription(staffNameMessage);
    fireEvent.click(screen.getByLabelText(/I agree to the/i));
    fireEvent.click(screen.getByRole('button', { name: /Save profile/i }));
    expect(mutateMock).not.toHaveBeenCalled();
    expect(lastName).toHaveFocus();

    fireEvent.change(lastName, { target: { value: 'Stafford' } });
    expect(screen.queryByText(staffNameMessage)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Save profile/i }));
    expect(mutateMock).toHaveBeenCalled();
  });

  it('shows loading state when user or profile data is loading', () => {
    useUserMock.mockReturnValue({ user: null, session: null, loading: true, signOut: jest.fn() });
    useUserProfileMock.mockReturnValue(
      createProfileQuery({ data: null, isLoading: false, isSuccess: false })
    );
    useUpdateProfileMock.mockReturnValue(createMutationResult());

    render(<ProfileEditPage />);

    expect(screen.getByText(/Loading profile editor/i)).toBeInTheDocument();
  });

  it('prompts sign-in when no user is available', () => {
    useUserMock.mockReturnValue({ user: null, session: null, loading: false, signOut: jest.fn() });
    useUserProfileMock.mockReturnValue(
      createProfileQuery({ data: null, isLoading: false, isSuccess: false })
    );
    useUpdateProfileMock.mockReturnValue(createMutationResult());

    render(<ProfileEditPage />);

    expect(pushMock).toHaveBeenCalledWith('/login?next=%2Fprofile%2Fedit');
  });

  it('renders the form when profile data is available', async () => {
    setHooksToDefault();

    render(<ProfileEditPage />);

    await waitFor(() => expect(screen.getByDisplayValue('Jane')).toBeInTheDocument());
    expect(screen.getByDisplayValue('Doe')).toBeInTheDocument();
    expect(screen.getByText('Location: Tahoe City, CA')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save profile/i })).toBeInTheDocument();
  });

  it('submits sanitized payload when the form is saved', async () => {
    setHooksToDefault();
    render(<ProfileEditPage />);

    await waitFor(() => expect(screen.getByDisplayValue('Jane')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/First name/i), {
      target: { value: '  Janet ' },
    });

    // Check the terms checkbox (required for new users without existing consent)
    fireEvent.click(screen.getByLabelText(/I agree to the/i));

    fireEvent.click(screen.getByRole('button', { name: /Save profile/i }));

    expect(mutateMock).toHaveBeenCalled();
    const [submittedPayload] = mutateMock.mock.calls[0];
    expect(submittedPayload).toEqual(
      expect.objectContaining({
        profileData: expect.objectContaining({
          first_name: 'Janet',
          city: 'Tahoe City',
          street_address: '123 Main St',
        }),
        recordConsent: true,
      })
    );
  });

  it('saves a ZIP-only location after changing an existing ZIP, never reusing old coordinates', async () => {
    setHooksToDefault();
    useUserProfileMock.mockReturnValue(
      createProfileQuery({ data: { ...defaultProfile, street_address: '' } })
    );
    (geocodeZipCode as jest.Mock).mockResolvedValue({
      city: 'San Francisco',
      state: 'California',
      lat: 37.78,
      lng: -122.42,
    });
    render(<ProfileEditPage />);
    expect(screen.queryByLabelText(/Street Address/i)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/ZIP code/i), { target: { value: '94102' } });
    expect(screen.queryByText('Location: Tahoe City, CA')).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/I agree to the/i));
    fireEvent.click(screen.getByRole('button', { name: /Save profile/i }));
    await waitFor(() => expect(mutateMock).toHaveBeenCalled());
    expect(mutateMock.mock.calls[0][0].profileData).toMatchObject({
      zip_code: '94102',
      city: 'San Francisco',
      state: 'California',
      display_lat: 37.78,
      display_lng: -122.42,
      street_address: null,
    });
  });

  it('uses the same ZIP validation for checking and saving', async () => {
    setHooksToDefault();
    render(<ProfileEditPage />);
    fireEvent.change(screen.getByLabelText(/ZIP code/i), { target: { value: '9410' } });
    fireEvent.click(screen.getByRole('button', { name: /Check ZIP code/i }));
    expect(screen.getByRole('status')).toHaveTextContent('Enter a 5-digit US ZIP code.');
    fireEvent.click(screen.getByLabelText(/I agree to the/i));
    fireEvent.click(screen.getByRole('button', { name: /Save profile/i }));
    expect(mutateMock).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Enter a 5-digit US ZIP code.');
  });

  it('saves the ski style the member picks, and clears a choice tapped twice', async () => {
    setHooksToDefault();
    useUserProfileMock.mockReturnValue(
      createProfileQuery({
        data: { ...defaultProfile, ski_mountains: ['Kirkwood'], ski_pass: 'epic' },
      })
    );
    render(<ProfileEditPage />);
    const style = within(await screen.findByRole('group', { name: 'Mountains' }));
    expect(style.getByRole('button', { name: 'Kirkwood' })).toHaveAttribute('aria-pressed', 'true');

    // Picked out of list order; saved in the list's order.
    fireEvent.click(style.getByRole('button', { name: 'Sugar Bowl' }));
    fireEvent.click(style.getByRole('button', { name: 'Palisades Tahoe' }));
    fireEvent.click(style.getByRole('button', { name: 'Kirkwood' }));
    fireEvent.click(screen.getByRole('button', { name: 'Snowboard' }));
    fireEvent.click(screen.getByRole('button', { name: 'Weekends' }));
    fireEvent.click(screen.getByRole('button', { name: 'Epic' }));
    fireEvent.click(screen.getByRole('switch', { name: /Show me in Find ski buddies/i }));
    fireEvent.click(screen.getByLabelText(/I agree to the/i));
    fireEvent.click(screen.getByRole('button', { name: /Save profile/i }));

    expect(mutateMock.mock.calls[0][0].profileData).toEqual(
      expect.objectContaining({
        ski_sport: 'snowboard',
        ski_level: null,
        ski_mountains: ['Palisades Tahoe', 'Sugar Bowl'],
        ski_pass: null,
        ski_days: 'weekends',
        ski_ride_role: null,
        show_in_buddies: false,
      })
    );
  });

  it('saves a social @handle as a link, and asks again for a value that cannot be one', () => {
    setHooksToDefault();
    useUserProfileMock.mockReturnValue(
      createProfileQuery({ data: { ...defaultProfile, facebook_url: 'Jane Doe' } })
    );
    render(<ProfileEditPage />);
    fireEvent.change(screen.getByLabelText(/^Instagram/), { target: { value: '@jane.skis' } });
    fireEvent.click(screen.getByLabelText(/I agree to the/i));
    fireEvent.click(screen.getByRole('button', { name: /Save profile/i }));

    const facebook = screen.getByLabelText(/^Facebook/);
    expect(mutateMock).not.toHaveBeenCalled();
    expect(facebook).toHaveFocus();
    expect(facebook).toHaveAccessibleDescription(
      'Enter your Facebook @handle or a link, or clear this.'
    );

    fireEvent.change(facebook, { target: { value: 'facebook.com/jane.doe' } });
    fireEvent.click(screen.getByRole('button', { name: /Save profile/i }));
    expect(mutateMock.mock.calls[0][0].profileData).toMatchObject({
      facebook_url: 'https://facebook.com/jane.doe',
      instagram_url: 'https://www.instagram.com/jane.skis',
      linkedin_url: 'https://linkedin.com/in/jane',
      airbnb_url: null,
    });
  });

  it('shows success state once the mutation completes', async () => {
    setHooksToDefault();
    const { rerender } = render(<ProfileEditPage />);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Save profile/i })).toBeInTheDocument()
    );

    useUpdateProfileMock.mockReturnValue(
      createMutationResult({ isSuccess: true, status: 'success' })
    );
    rerender(<ProfileEditPage />);

    expect(screen.getByText(/Profile saved successfully/i)).toBeInTheDocument();
  });

  it('displays error message when profile query fails', () => {
    useUserMock.mockReturnValue({
      user: mockUser,
      session: defaultSession,
      loading: false,
      signOut: jest.fn(),
    });
    useUserProfileMock.mockReturnValue(
      createProfileQuery({
        data: null,
        isLoading: false,
        isSuccess: false,
        isError: true,
        status: 'error',
        error: new Error('Fail'),
      })
    );
    useUpdateProfileMock.mockReturnValue(createMutationResult());

    render(<ProfileEditPage />);

    expect(screen.getByText(/Unable to load profile/i)).toBeInTheDocument();
  });
});
