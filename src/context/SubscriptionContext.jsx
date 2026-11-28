import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { fetchSubscriptionStatus, createSubscriptionCheckout, verifySubscriptionPayment } from '../api/pgClient';
import toast from 'react-hot-toast';

const SubscriptionContext = createContext(null);

export const SubscriptionProvider = ({ children }) => {
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [checkoutData, setCheckoutData] = useState(null);
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [isInitiating, setIsInitiating] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const loadStatus = useCallback(async (simulatedDay) => {
    try {
      setLoading(true);
      const data = await fetchSubscriptionStatus(simulatedDay);
      setSubscription(data);

      // Pre-warm payment session in background if reminder or lock is active
      if (data && !data.isPaid) {
        createSubscriptionCheckout(simulatedDay)
          .then((preloaded) => {
            if (preloaded && preloaded.payUrl) {
              setCheckoutData(preloaded);
            }
          })
          .catch(() => {});
      }

      return data;
    } catch (err) {
      console.error('Failed to load subscription status:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
    // Re-check periodically every 5 minutes in background
    const interval = setInterval(() => {
      loadStatus();
    }, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [loadStatus]);

  const openPayModal = async () => {
    // If checkoutData is already available from pre-warm or fast cache, open immediately!
    if (checkoutData && checkoutData.payUrl) {
      setIsPayModalOpen(true);
      return checkoutData;
    }

    try {
      setIsInitiating(true);
      setIsPayModalOpen(true); // Open modal immediately with loading placeholder
      const data = await createSubscriptionCheckout();
      setCheckoutData(data);
      return data;
    } catch (err) {
      console.error('Checkout error:', err);
      toast.error(err.message || 'Could not initiate payment');
      setIsPayModalOpen(false);
      throw err;
    } finally {
      setIsInitiating(false);
    }
  };

  const verifyOrder = async (orderId) => {
    if (!orderId) return;
    try {
      setVerifying(true);
      const result = await verifySubscriptionPayment(orderId);
      if (result.paid) {
        toast.success('Subscription Payment Verified! Admin access unlocked.');
        setIsPayModalOpen(false);
        await loadStatus();
        return true;
      }
      return false;
    } catch (err) {
      console.error('Verification error:', err);
      return false;
    } finally {
      setVerifying(false);
    }
  };

  const closePayModal = () => {
    setIsPayModalOpen(false);
  };

  return (
    <SubscriptionContext.Provider
      value={{
        subscription,
        loading,
        verifying,
        checkoutData,
        isPayModalOpen,
        isInitiating,
        openPayModal,
        closePayModal,
        refreshSubscription: loadStatus,
        verifyOrder,
      }}
    >
      {children}
    </SubscriptionContext.Provider>
  );
};

export const useSubscription = () => {
  const context = useContext(SubscriptionContext);
  if (!context) {
    throw new Error('useSubscription must be used within a SubscriptionProvider');
  }
  return context;
};
