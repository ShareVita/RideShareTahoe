import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LocationFilters, readStoredLocationFilters } from './LocationFilters';
import { geocodeLocation } from '@/libs/geocoding';
import { useUserProfile } from '@/hooks/useProfile';

// Mock geocoding
jest.mock('@/hooks/useProfile', () => ({ useUserProfile: jest.fn(() => ({ data: null })) }));
jest.mock('@/libs/geocoding', () => ({
  geocodeLocation: jest.fn(),
}));

describe('LocationFilters', () => {
  const mockOnDepartureFilterChange = jest.fn();
  const mockOnDestinationFilterChange = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
  });

  it('should render inputs', () => {
    render(
      <LocationFilters
        onDepartureFilterChange={mockOnDepartureFilterChange}
        onDestinationFilterChange={mockOnDestinationFilterChange}
        storageKey="test-filters"
      />
    );

    // Using query selectors that match the actual component
    expect(screen.getByLabelText(/departure location/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/destination location/i)).toBeInTheDocument();
  });

  it('should handle departure search success', async () => {
    (geocodeLocation as jest.Mock).mockResolvedValue({ lat: 10, lng: 20 });

    render(
      <LocationFilters
        onDepartureFilterChange={mockOnDepartureFilterChange}
        onDestinationFilterChange={mockOnDestinationFilterChange}
        storageKey="test-filters"
      />
    );

    const input = screen.getByLabelText(/departure location/i);
    fireEvent.change(input, { target: { value: 'Tahoe' } });

    // Find button by role and name
    const submitBtn = screen.getByRole('button', { name: /search departure/i });
    fireEvent.click(submitBtn);

    expect(screen.getByText(/searching/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(mockOnDepartureFilterChange).toHaveBeenCalledWith({
        lat: 10,
        lng: 20,
        radius: 25, // default
      });
    });

    expect(screen.queryByText(/searching/i)).not.toBeInTheDocument();
  });

  it('should handle departure search error (not found)', async () => {
    (geocodeLocation as jest.Mock).mockResolvedValue(null);

    render(
      <LocationFilters
        onDepartureFilterChange={mockOnDepartureFilterChange}
        onDestinationFilterChange={mockOnDestinationFilterChange}
        storageKey="test-filters"
      />
    );

    const input = screen.getByLabelText(/departure location/i);
    fireEvent.change(input, { target: { value: 'Nowhere' } });

    // Find button by role and name
    const submitBtn = screen.getByRole('button', { name: /search departure/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('Location not found. Please try again.')).toBeInTheDocument();
    });

    expect(mockOnDepartureFilterChange).not.toHaveBeenCalled();
  });

  it('should clear departure filter', async () => {
    (geocodeLocation as jest.Mock).mockResolvedValue({ lat: 10, lng: 20 });

    render(
      <LocationFilters
        onDepartureFilterChange={mockOnDepartureFilterChange}
        onDestinationFilterChange={mockOnDestinationFilterChange}
        storageKey="test-filters"
      />
    );

    // Search first to set filter
    const input = screen.getByLabelText(/departure location/i);
    fireEvent.change(input, { target: { value: 'Tahoe' } });
    fireEvent.click(screen.getByRole('button', { name: /search departure/i }));

    await waitFor(() => {
      expect(screen.getByText(/within 25 miles of tahoe/i)).toBeInTheDocument();
    });

    // Validates that clear button appears
    // The clear button has text "Clear"
    const clearBtn = screen.getByRole('button', { name: /clear/i });

    fireEvent.click(clearBtn);

    expect(input).toHaveValue('');
    expect(mockOnDepartureFilterChange).toHaveBeenCalledWith(null);
  });

  it('keeps an applied filter when the list is shown again, as after going Back', async () => {
    (geocodeLocation as jest.Mock).mockResolvedValue({ lat: 39.3, lng: -120.2 });
    const filters = (
      <LocationFilters
        onDepartureFilterChange={mockOnDepartureFilterChange}
        onDestinationFilterChange={mockOnDestinationFilterChange}
        storageKey="drivers"
      />
    );
    const first = render(filters);
    fireEvent.change(screen.getByLabelText(/destination location/i), {
      target: { value: 'Truckee' },
    });
    fireEvent.change(screen.getByLabelText(/radius/i, { selector: '#destination-radius-slider' }), {
      target: { value: '10' },
    });
    fireEvent.click(screen.getByRole('button', { name: /search destination/i }));
    await screen.findByText(/within 10 miles of truckee/i);
    first.unmount();

    // The list reads the same filter to load matching rides before the form renders.
    expect(readStoredLocationFilters('drivers')).toEqual({
      departure: null,
      destination: { lat: 39.3, lng: -120.2, radius: 10, label: 'Truckee' },
    });
    // Another list keeps its own filters.
    expect(readStoredLocationFilters('passengers').destination).toBeNull();

    render(filters);
    expect(screen.getByText(/within 10 miles of truckee/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/destination location/i)).toHaveValue('Truckee');
    expect(screen.getByRole('button', { name: /filter by location/i })).toHaveTextContent('1 on');

    fireEvent.click(screen.getByRole('button', { name: /clear/i }));
    expect(readStoredLocationFilters('drivers').destination).toBeNull();
  });

  it("offers rides leaving near the member's ZIP location, without geocoding it again", () => {
    (useUserProfile as jest.Mock).mockReturnValueOnce({
      data: { display_lat: 37.8, display_lng: -122.27, city: 'Oakland', state: 'CA' },
    });
    render(
      <LocationFilters
        onDepartureFilterChange={mockOnDepartureFilterChange}
        onDestinationFilterChange={mockOnDestinationFilterChange}
        storageKey="drivers"
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /leaving near oakland, ca/i }));

    expect(mockOnDepartureFilterChange).toHaveBeenCalledWith({
      lat: 37.8,
      lng: -122.27,
      radius: 25,
    });
    expect(geocodeLocation).not.toHaveBeenCalled();
    expect(screen.getByText(/within 25 miles of oakland, ca/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /leaving near/i })).not.toBeInTheDocument();
    expect(readStoredLocationFilters('drivers').departure?.label).toBe('Oakland, CA');
  });

  it('offers no shortcut to a member without a saved location', () => {
    render(
      <LocationFilters
        onDepartureFilterChange={mockOnDepartureFilterChange}
        onDestinationFilterChange={mockOnDestinationFilterChange}
        storageKey="drivers"
      />
    );
    expect(screen.queryByRole('button', { name: /leaving near/i })).not.toBeInTheDocument();
  });

  it('folds the filter on phones behind a button that says whether it is open', () => {
    render(
      <LocationFilters
        onDepartureFilterChange={mockOnDepartureFilterChange}
        onDestinationFilterChange={mockOnDestinationFilterChange}
        storageKey="drivers"
      />
    );
    const toggle = screen.getByRole('button', { name: /filter by location/i });
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(panel).toHaveClass('hidden', 'sm:grid');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panel).not.toHaveClass('hidden');
  });
});
