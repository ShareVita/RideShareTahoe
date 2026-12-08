import { useCallback, useState } from 'react';
import type { MessageModalState, ProfileType, RidePostType } from '../types';

export const useMessageModal = () => {
  const [messageModal, setMessageModal] = useState<MessageModalState>({
    isOpen: false,
    recipient: null,
    ridePost: null,
  });

  const openMessageModal = useCallback(
    (
      recipient: Pick<ProfileType, 'id' | 'first_name'>,
      ridePost: RidePostType | null,
      initialMessage?: string
    ) => {
      setMessageModal({ isOpen: true, recipient, ridePost, initialMessage });
    },
    []
  );

  const closeMessageModal = useCallback(() => {
    setMessageModal({ isOpen: false, recipient: null, ridePost: null });
  }, []);

  return {
    messageModal,
    openMessageModal,
    closeMessageModal,
  };
};
