import React, { useEffect, useState, useRef } from 'react';
import { useSubscription } from '../context/SubscriptionContext';
import { X, CheckCircle, ShieldCheck, ExternalLink, Loader2, CreditCard } from 'lucide-react';

export default function SubscriptionModal() {
  const { isPayModalOpen, closePayModal, checkoutData, verifyOrder, refreshSubscription, subscription } = useSubscription();
  const [isSuccess, setIsSuccess] = useState(false);
  const [pollCount, setPollCount] = useState(0);
  const pollIntervalRef = useRef(null);

  useEffect(() => {
    if (!isPayModalOpen || !checkoutData?.cashfreeOrderId) return;

    setIsSuccess(false);

    // 1. Listen for postMessage from Settler Gateway iframe
    const handleMessage = async (event) => {
      if (event.data && event.data.type === 'SETTLER_PAYMENT_SUCCESS') {
        const verified = await verifyOrder(checkoutData.cashfreeOrderId);
        if (verified) {
          setIsSuccess(true);
          setTimeout(() => {
            closePayModal();
          }, 2000);
        }
      }
    };
    window.addEventListener('message', handleMessage);

    // 2. Poll verification every 3 seconds
    pollIntervalRef.current = setInterval(async () => {
      setPollCount((prev) => prev + 1);
      const verified = await verifyOrder(checkoutData.cashfreeOrderId);
      if (verified) {
        clearInterval(pollIntervalRef.current);
        setIsSuccess(true);
        setTimeout(() => {
          closePayModal();
        }, 2000);
      }
    }, 3000);

    return () => {
      window.removeEventListener('message', handleMessage);
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, [isPayModalOpen, checkoutData]);

  if (!isPayModalOpen) return null;

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100vw',
      height: '100vh',
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      backdropFilter: 'blur(8px)',
      zIndex: 99999,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1rem',
      animation: 'fadeIn 0.2s ease-out'
    }}>
      <div style={{
        position: 'relative',
        width: '100%',
        maxWidth: '560px',
        height: '92vh',
        maxHeight: '740px',
        backgroundColor: '#ffffff',
        borderRadius: '24px',
        boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.35)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        border: '1px solid rgba(226, 232, 240, 0.8)'
      }}>
        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '1.25rem 1.5rem',
          borderBottom: '1px solid #f1f5f9',
          background: 'linear-gradient(to right, #ffffff, #f8fafc)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)'
            }}>
              <CreditCard size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
                i-NEX ERP Subscription
              </h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                {subscription?.monthName} {subscription?.year} License &bull; Due: {subscription?.dueDateFormatted}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <div style={{
              padding: '0.35rem 0.75rem',
              borderRadius: '9999px',
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              color: '#065f46',
              fontWeight: 700,
              fontSize: '0.9rem'
            }}>
              ₹1,000
            </div>
            <button
              onClick={closePayModal}
              style={{
                background: '#f1f5f9',
                border: 'none',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#64748b'
              }}
              title="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Success Overlay if verified */}
        {isSuccess ? (
          <div style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '2rem',
            textAlign: 'center',
            background: '#ffffff'
          }}>
            <div style={{
              width: '72px',
              height: '72px',
              borderRadius: '50%',
              background: '#dcfce7',
              color: '#16a34a',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '1rem',
              boxShadow: '0 10px 25px -5px rgba(22, 163, 74, 0.3)'
            }}>
              <CheckCircle size={40} />
            </div>
            <h2 style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.5rem' }}>
              Payment Confirmed!
            </h2>
            <p style={{ color: '#64748b', fontSize: '0.95rem', maxWidth: '360px', marginBottom: '1.5rem' }}>
              Thank you! Your subscription for <b>{subscription?.monthName} {subscription?.year}</b> is fully active. Admin dashboard is now unlocked.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#16a34a', fontSize: '0.85rem', fontWeight: 600 }}>
              <Loader2 size={16} className="animate-spin" />
              Restoring admin interface...
            </div>
          </div>
        ) : (
          /* Payment Gateway View */
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', position: 'relative' }}>
            {checkoutData?.payUrl ? (
              <iframe
                src={`${checkoutData.payUrl}?embed=true`}
                title="Settler Payment Gateway"
                style={{
                  width: '100%',
                  height: '100%',
                  border: 'none',
                  flex: 1
                }}
                allow="payment"
              />
            ) : (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '2rem' }}>
                <Loader2 size={40} className="animate-spin" style={{ color: '#2563eb', marginBottom: '1.25rem' }} />
                <h4 style={{ margin: 0, color: '#0f172a', fontWeight: 700, fontSize: '1.15rem' }}>
                  Securing Connection...
                </h4>
                <p style={{ margin: '0.4rem 0 0 0', color: '#64748b', fontSize: '0.88rem' }}>
                  Connecting to Settler Secure Payment Gateway
                </p>
              </div>
            )}

            {/* Bottom Status & Secondary Link */}
            <div style={{
              padding: '0.75rem 1.25rem',
              background: '#f8fafc',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.8rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#64748b' }}>
                <ShieldCheck size={16} color="#10b981" />
                <span>Secured by Settler &bull; Cashfree PG</span>
              </div>
              {checkoutData?.payUrl && (
                <a
                  href={checkoutData.payUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    color: '#2563eb',
                    textDecoration: 'none',
                    fontWeight: 600
                  }}
                >
                  Open in New Tab <ExternalLink size={12} />
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
