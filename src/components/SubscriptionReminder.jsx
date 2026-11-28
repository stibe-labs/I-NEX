import React, { useState } from 'react';
import { useAuth } from '../App';
import { useSubscription } from '../context/SubscriptionContext';
import { Bell, CreditCard, ChevronRight, X, AlertTriangle, Sparkles, Loader2 } from 'lucide-react';

export default function SubscriptionReminder() {
  const { user } = useAuth();
  const { subscription, openPayModal } = useSubscription();
  const [isMinimized, setIsMinimized] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [btnLoading, setBtnLoading] = useState(false);

  const handlePayClick = async () => {
    if (btnLoading) return;
    setBtnLoading(true);
    try {
      await openPayModal();
    } finally {
      setBtnLoading(false);
    }
  };

  // Strictly check rules:
  // 1. Only show for Admin role
  // 2. Only show if unpaid
  // 3. Only show if day >= 1 and day < 5 (shouldShowReminder)
  if (!user || user.role !== 'admin') return null;
  if (!subscription || subscription.isPaid) return null;
  if (!subscription.shouldShowReminder) return null;
  if (isDismissed) return null;

  if (isMinimized) {
    return (
      <div
        onClick={() => setIsMinimized(false)}
        style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          zIndex: 9999,
          backgroundColor: '#ffffff',
          borderRadius: '50px',
          padding: '8px 16px',
          boxShadow: '0 10px 25px -5px rgba(234, 88, 12, 0.3), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
          border: '1px solid #fed7aa',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          cursor: 'pointer',
          animation: 'bounce 2s infinite',
        }}
        title="Click to view subscription reminder"
      >
        <span style={{ position: 'relative', display: 'flex', height: '10px', width: '10px' }}>
          <span style={{
            position: 'absolute',
            display: 'inline-flex',
            height: '100%',
            width: '100%',
            borderRadius: '50%',
            backgroundColor: '#f97316',
            opacity: 0.75,
            animation: 'ping 1s cubic-bezier(0, 0, 0.2, 1) infinite'
          }}></span>
          <span style={{
            position: 'relative',
            display: 'inline-flex',
            borderRadius: '50%',
            height: '10px',
            width: '10px',
            backgroundColor: '#ea580c'
          }}></span>
        </span>
        <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#c2410c' }}>
          Renew by 5th &bull; ₹1,000
        </span>
      </div>
    );
  }

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '24px',
        right: '24px',
        zIndex: 9999,
        width: '320px',
        backgroundColor: '#ffffff',
        borderRadius: '16px',
        boxShadow: '0 20px 30px -10px rgba(0, 0, 0, 0.15), 0 0 0 1px rgba(249, 115, 22, 0.15)',
        overflow: 'hidden',
        border: '1px solid #ffedd5',
        animation: 'slideInRight 0.3s ease-out'
      }}
    >
      {/* Top Banner Stripe */}
      <div style={{
        background: 'linear-gradient(90deg, #ea580c, #f97316)',
        color: '#ffffff',
        padding: '6px 14px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        fontSize: '0.75rem',
        fontWeight: 600,
        letterSpacing: '0.02em'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <AlertTriangle size={14} />
          <span>Payment Reminder</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            onClick={() => setIsMinimized(true)}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#ffffff',
              fontSize: '0.7rem',
              cursor: 'pointer',
              opacity: 0.85,
              padding: '2px 4px'
            }}
            title="Minimize"
          >
            &minus;
          </button>
          <button
            onClick={() => setIsDismissed(true)}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#ffffff',
              cursor: 'pointer',
              opacity: 0.85,
              display: 'flex',
              alignItems: 'center',
              padding: '2px'
            }}
            title="Dismiss for this session"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Body */}
      <div style={{ padding: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '8px' }}>
          <div>
            <h4 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 700, color: '#0f172a' }}>
              {subscription.monthName} ERP Renewal
            </h4>
            <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: '#64748b' }}>
              Final due date: <b style={{ color: '#ea580c' }}>5th {subscription.monthName}</b>
            </p>
          </div>
          <span style={{
            fontSize: '0.95rem',
            fontWeight: 800,
            color: '#ea580c',
            backgroundColor: '#fff7ed',
            padding: '2px 8px',
            borderRadius: '6px',
            border: '1px solid #ffedd5'
          }}>
            ₹1,000
          </span>
        </div>

        <p style={{
          margin: '0 0 12px 0',
          fontSize: '0.75rem',
          lineHeight: 1.4,
          color: '#475569'
        }}>
          Please complete your monthly renewal before the 5th to prevent temporary suspension of the Admin Dashboard.
        </p>

        {/* Action Button */}
        <button
          onClick={handlePayClick}
          disabled={btnLoading}
          style={{
            width: '100%',
            background: 'linear-gradient(135deg, #ea580c 0%, #c2410c 100%)',
            color: '#ffffff',
            border: 'none',
            borderRadius: '10px',
            padding: '10px 14px',
            fontSize: '0.82rem',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            cursor: btnLoading ? 'not-allowed' : 'pointer',
            opacity: btnLoading ? 0.9 : 1,
            boxShadow: '0 4px 12px rgba(234, 88, 12, 0.3)',
            transition: 'all 0.15s ease'
          }}
          onMouseOver={(e) => !btnLoading && (e.currentTarget.style.transform = 'translateY(-1px)')}
          onMouseOut={(e) => !btnLoading && (e.currentTarget.style.transform = 'translateY(0)')}
        >
          {btnLoading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              <span>Connecting Gateway...</span>
            </>
          ) : (
            <>
              <CreditCard size={15} />
              <span>Pay ₹1,000 Online</span>
              <ChevronRight size={15} />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
