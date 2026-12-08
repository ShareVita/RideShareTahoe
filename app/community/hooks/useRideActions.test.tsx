import { renderHook, act } from '@testing-library/react';
import { toast } from 'react-hot-toast';
import { useRideActions } from './useRideActions';
import type { RidePostType, CommunityUser } from '../types';

jest.mock('react-hot-toast', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

describe('useRideActions', () => {
  const setMyRides = jest.fn();
  const user = { id: 'user-1' } as unknown as CommunityUser;
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    globalThis.fetch = fetchMock;
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ridersNotified: 0 }) });
    globalThis.confirm = jest.fn(() => true);
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('asks first, and does nothing when the driver says no or nobody is signed in', async () => {
    (globalThis.confirm as jest.Mock).mockReturnValueOnce(false);
    const { result } = renderHook(() => useRideActions(user, setMyRides));
    await act(() => result.current.deletePost('post-1'));

    const signedOut = renderHook(() => useRideActions(null, setMyRides));
    await act(() => signedOut.result.current.deletePost('post-1'));

    expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('get a message'));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('deletes through the server, drops the post from the list, and says how many riders were told', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ridersNotified: 2 }) });
    const { result } = renderHook(() => useRideActions(user, setMyRides));
    await act(() => result.current.deletePost('post-1'));

    expect(fetchMock).toHaveBeenCalledWith('/api/rides/post-1', { method: 'DELETE' });
    const keep = setMyRides.mock.calls[0][0];
    expect(keep([{ id: 'post-1' }, { id: 'post-2' }] as unknown as RidePostType[])).toEqual([
      { id: 'post-2' },
    ]);
    expect(toast.success).toHaveBeenCalledWith(
      "Post deleted. Your 2 riders got a message that it's cancelled."
    );
  });

  it('keeps the post and says so when the server refuses', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    const { result } = renderHook(() => useRideActions(user, setMyRides));
    await act(() => result.current.deletePost('post-1'));

    expect(setMyRides).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Couldn’t delete the post. Please try again.');
  });
});
