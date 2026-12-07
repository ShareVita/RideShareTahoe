'use client';

import { useId, useState, FormEvent, ChangeEvent } from 'react';
import { geocodeLocation } from '@/libs/geocoding';
import { useUserProfile } from '@/hooks/useProfile';
import type { LocationFilterType } from '../types';

interface LocationFiltersProps {
  // eslint-disable-next-line no-unused-vars
  onDepartureFilterChange: (filter: LocationFilterType | null) => void;
  // eslint-disable-next-line no-unused-vars
  onDestinationFilterChange: (filter: LocationFilterType | null) => void;
  /** Optional status text that describes how many rides match the current filters. */
  ridesFoundLabel?: string;
  /** Session storage key that keeps the applied filters for this list during the visit. */
  storageKey: string;
}

/** An applied filter plus the place name the member searched for. */
type StoredLocationFilter = LocationFilterType & { label: string };

interface StoredLocationFilters {
  departure: StoredLocationFilter | null;
  destination: StoredLocationFilter | null;
}

/**
 * Reads the filters a member applied to a list earlier in this visit, so going Back from a
 * profile doesn't clear them. Lists use it to start with the same filters as LocationFilters.
 */
export function readStoredLocationFilters(storageKey: string): StoredLocationFilters {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
    return { departure: saved?.departure ?? null, destination: saved?.destination ?? null };
  } catch {
    // No sessionStorage (server render, private mode) or unreadable data: start unfiltered.
    return { departure: null, destination: null };
  }
}

/**
 * LocationFilters component provides two independent location search bars
 * for filtering rides or passengers by departure and destination locations.
 *
 * @param props - Handlers for updating filters and optional ride summary text.
 */
export function LocationFilters({
  onDepartureFilterChange,
  onDestinationFilterChange,
  ridesFoundLabel,
  storageKey,
}: Readonly<LocationFiltersProps>) {
  const [{ departure: storedDeparture, destination: storedDestination }] = useState(() =>
    readStoredLocationFilters(storageKey)
  );

  const remember = (side: keyof StoredLocationFilters, filter: StoredLocationFilter | null) => {
    try {
      const saved = { ...readStoredLocationFilters(storageKey), [side]: filter };
      sessionStorage.setItem(storageKey, JSON.stringify(saved));
    } catch {
      // Filters still work on this page; they just won't survive Back.
    }
  };

  // The approximate location saved from the member's ZIP code, offered as a one-tap filter.
  const { data: profile } = useUserProfile();
  const home =
    profile?.display_lat != null && profile?.display_lng != null
      ? {
          lat: profile.display_lat,
          lng: profile.display_lng,
          label:
            profile.city && profile.state ? `${profile.city}, ${profile.state}` : 'your ZIP code',
        }
      : null;

  // On phones the filter starts folded so the first rides show without scrolling.
  const [isOpenOnPhone, setIsOpenOnPhone] = useState(false);
  const panelId = useId();

  // Departure filter state
  const [departureInput, setDepartureInput] = useState<string>(storedDeparture?.label ?? '');
  const [departureFilter, setDepartureFilter] = useState<LocationFilterType | null>(
    storedDeparture
  );
  const [departureRadius, setDepartureRadius] = useState<number>(storedDeparture?.radius ?? 25);
  const [departureLoading, setDepartureLoading] = useState<boolean>(false);
  const [departureError, setDepartureError] = useState<string | null>(null);

  // Destination filter state
  const [destinationInput, setDestinationInput] = useState<string>(storedDestination?.label ?? '');
  const [destinationFilter, setDestinationFilter] = useState<LocationFilterType | null>(
    storedDestination
  );
  const [destinationRadius, setDestinationRadius] = useState<number>(
    storedDestination?.radius ?? 25
  );
  const [destinationLoading, setDestinationLoading] = useState<boolean>(false);
  const [destinationError, setDestinationError] = useState<string | null>(null);

  // Departure handlers
  const handleDepartureSubmit = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    const trimmedQuery = departureInput.trim();

    if (!trimmedQuery) {
      setDepartureError('Please enter a departure location');
      return;
    }

    setDepartureLoading(true);
    setDepartureError(null);

    try {
      const coords = await geocodeLocation(trimmedQuery);

      if (!coords) {
        setDepartureError('Location not found. Please try again.');
        setDepartureLoading(false);
        return;
      }

      const filter: LocationFilterType = {
        lat: coords.lat,
        lng: coords.lng,
        radius: departureRadius,
      };
      setDepartureFilter(filter);
      onDepartureFilterChange(filter);
      remember('departure', { ...filter, label: trimmedQuery });
      setDepartureLoading(false);
    } catch (err: unknown) {
      console.error('Geocoding error:', err);
      setDepartureError('Failed to geocode location. Please try again.');
      setDepartureLoading(false);
    }
  };

  const handleLeavingNearHome = (): void => {
    if (!home) return;
    const filter: LocationFilterType = { lat: home.lat, lng: home.lng, radius: departureRadius };
    setDepartureInput(home.label);
    setDepartureError(null);
    setDepartureFilter(filter);
    onDepartureFilterChange(filter);
    remember('departure', { ...filter, label: home.label });
  };

  const handleClearDeparture = (): void => {
    setDepartureInput('');
    setDepartureFilter(null);
    setDepartureError(null);
    onDepartureFilterChange(null);
    remember('departure', null);
  };

  const handleDepartureInputChange = (e: ChangeEvent<HTMLInputElement>): void => {
    setDepartureInput(e.target.value);
    if (departureError) {
      setDepartureError(null);
    }
  };

  const handleDepartureRadiusChange = (e: ChangeEvent<HTMLInputElement>): void => {
    const newRadius = Number.parseInt(e.target.value, 10);
    setDepartureRadius(newRadius);

    // Update filter if one is active
    if (departureFilter) {
      const updatedFilter: LocationFilterType = {
        ...departureFilter,
        radius: newRadius,
      };
      setDepartureFilter(updatedFilter);
      onDepartureFilterChange(updatedFilter);
      remember('departure', { ...updatedFilter, label: departureInput.trim() });
    }
  };

  const activeFilterCount = Number(!!departureFilter) + Number(!!destinationFilter);

  // Destination handlers
  const handleDestinationSubmit = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    const trimmedQuery = destinationInput.trim();

    if (!trimmedQuery) {
      setDestinationError('Please enter a destination location');
      return;
    }

    setDestinationLoading(true);
    setDestinationError(null);

    try {
      const coords = await geocodeLocation(trimmedQuery);

      if (!coords) {
        setDestinationError('Location not found. Please try again.');
        setDestinationLoading(false);
        return;
      }

      const filter: LocationFilterType = {
        lat: coords.lat,
        lng: coords.lng,
        radius: destinationRadius,
      };
      setDestinationFilter(filter);
      onDestinationFilterChange(filter);
      remember('destination', { ...filter, label: trimmedQuery });
      setDestinationLoading(false);
    } catch (err: unknown) {
      console.error('Geocoding error:', err);
      setDestinationError('Failed to geocode location. Please try again.');
      setDestinationLoading(false);
    }
  };

  const handleClearDestination = (): void => {
    setDestinationInput('');
    setDestinationFilter(null);
    setDestinationError(null);
    onDestinationFilterChange(null);
    remember('destination', null);
  };

  const handleDestinationInputChange = (e: ChangeEvent<HTMLInputElement>): void => {
    setDestinationInput(e.target.value);
    if (destinationError) {
      setDestinationError(null);
    }
  };

  const handleDestinationRadiusChange = (e: ChangeEvent<HTMLInputElement>): void => {
    const newRadius = Number.parseInt(e.target.value, 10);
    setDestinationRadius(newRadius);

    // Update filter if one is active
    if (destinationFilter) {
      const updatedFilter: LocationFilterType = {
        ...destinationFilter,
        radius: newRadius,
      };
      setDestinationFilter(updatedFilter);
      onDestinationFilterChange(updatedFilter);
      remember('destination', { ...updatedFilter, label: destinationInput.trim() });
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl p-4 sm:p-6 shadow-md border border-gray-200 dark:border-slate-700 mb-6">
      <div
        className={`flex flex-col sm:flex-row items-start justify-between gap-1 sm:gap-4 sm:mb-4 ${
          isOpenOnPhone ? 'mb-4' : ''
        }`}
      >
        <h3 className="hidden sm:block text-lg font-semibold text-gray-900 dark:text-slate-50">
          Filter by Location
        </h3>
        <button
          type="button"
          onClick={() => setIsOpenOnPhone((open) => !open)}
          aria-expanded={isOpenOnPhone}
          aria-controls={panelId}
          className="sm:hidden -my-2 flex min-h-11 w-full items-center justify-between text-base font-semibold text-gray-900 dark:text-slate-50"
        >
          <span>
            Filter by location
            {activeFilterCount > 0 && (
              <span className="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-900 dark:text-blue-200">
                {activeFilterCount} on
              </span>
            )}
          </span>
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className={`h-5 w-5 text-gray-500 transition-transform ${isOpenOnPhone ? 'rotate-180' : ''}`}
          >
            <path
              fillRule="evenodd"
              d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
              clipRule="evenodd"
            />
          </svg>
        </button>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {ridesFoundLabel && (
            <p role="status" className="text-sm text-gray-600 dark:text-slate-400">
              {ridesFoundLabel}
            </p>
          )}
          {/* Outside the folded panel, so it's one tap on phones too. */}
          {home && !departureFilter && (
            <button
              type="button"
              onClick={handleLeavingNearHome}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full border border-green-300 bg-green-50 px-3 text-sm font-medium text-green-800 hover:bg-green-100 dark:border-green-700 dark:bg-green-900/20 dark:text-green-200 dark:hover:bg-green-900/40"
            >
              <span aria-hidden="true">📍</span>
              Leaving near {home.label}
            </button>
          )}
        </div>
      </div>

      <div
        id={panelId}
        className={`${isOpenOnPhone ? 'grid' : 'hidden'} sm:grid grid-cols-1 lg:grid-cols-2 gap-6`}
      >
        {/* Departure Filter */}
        <div className="space-y-3">
          <label
            htmlFor="departure-location-input"
            className="block text-sm font-medium text-gray-700 dark:text-slate-300"
          >
            Departure Location
          </label>

          {departureFilter && (
            <div className="flex items-center justify-between mb-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">
                📍 Within {departureRadius} miles of {departureInput}
              </span>
              <button
                onClick={handleClearDeparture}
                className="text-xs text-gray-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400"
              >
                ✕ Clear
              </button>
            </div>
          )}

          {departureError && (
            <div className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 px-3 py-2 rounded-md">
              {departureError}
            </div>
          )}

          <form onSubmit={handleDepartureSubmit} className="space-y-3">
            <input
              id="departure-location-input"
              type="text"
              value={departureInput}
              onChange={handleDepartureInputChange}
              placeholder="e.g., San Francisco, CA or 94102"
              className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-50 text-sm"
              disabled={departureLoading}
            />

            <div className="flex items-center space-x-3">
              <label
                htmlFor="departure-radius-slider"
                className="text-sm text-gray-600 dark:text-slate-400"
              >
                Radius:
              </label>
              <input
                id="departure-radius-slider"
                type="range"
                min="5"
                max="100"
                value={departureRadius}
                onChange={handleDepartureRadiusChange}
                className="flex-1"
              />
              <span className="text-sm font-medium text-gray-900 dark:text-slate-50 w-16">
                {departureRadius} mi
              </span>
            </div>

            <button
              type="submit"
              disabled={departureLoading || !departureInput.trim()}
              className="w-full bg-green-600 dark:bg-green-500 text-white px-4 py-2 rounded-lg hover:bg-green-700 dark:hover:bg-green-600 transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {departureLoading ? (
                <>
                  <span className="animate-spin">⟳</span>
                  <span>Searching...</span>
                </>
              ) : (
                <>
                  <span>🔍</span>
                  <span>Search Departure</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Destination Filter */}
        <div className="space-y-3">
          <label
            htmlFor="destination-location-input"
            className="block text-sm font-medium text-gray-700 dark:text-slate-300"
          >
            Destination Location
          </label>

          {destinationFilter && (
            <div className="flex items-center justify-between mb-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200">
                📍 Within {destinationRadius} miles of {destinationInput}
              </span>
              <button
                onClick={handleClearDestination}
                className="text-xs text-gray-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400"
              >
                ✕ Clear
              </button>
            </div>
          )}

          {destinationError && (
            <div className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 px-3 py-2 rounded-md">
              {destinationError}
            </div>
          )}

          <form onSubmit={handleDestinationSubmit} className="space-y-3">
            <input
              id="destination-location-input"
              type="text"
              value={destinationInput}
              onChange={handleDestinationInputChange}
              placeholder="e.g., South Lake Tahoe, CA or 96150"
              className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-50 text-sm"
              disabled={destinationLoading}
            />

            <div className="flex items-center space-x-3">
              <label
                htmlFor="destination-radius-slider"
                className="text-sm text-gray-600 dark:text-slate-400"
              >
                Radius:
              </label>
              <input
                id="destination-radius-slider"
                type="range"
                min="5"
                max="100"
                value={destinationRadius}
                onChange={handleDestinationRadiusChange}
                className="flex-1"
              />
              <span className="text-sm font-medium text-gray-900 dark:text-slate-50 w-16">
                {destinationRadius} mi
              </span>
            </div>

            <button
              type="submit"
              disabled={destinationLoading || !destinationInput.trim()}
              className="w-full bg-blue-600 dark:bg-blue-500 text-white px-4 py-2 rounded-lg hover:bg-blue-700 dark:hover:bg-blue-600 transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {destinationLoading ? (
                <>
                  <span className="animate-spin">⟳</span>
                  <span>Searching...</span>
                </>
              ) : (
                <>
                  <span>🔍</span>
                  <span>Search Destination</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
