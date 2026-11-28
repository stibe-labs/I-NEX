import React, { useState } from 'react';
import { useAuth } from '../App';
import { useSubscription } from '../context/SubscriptionContext';
import { Lock, ShieldAlert, CreditCard, CheckCircle2, LogOut, Loader2 } from 'lucide-react';
import SubscriptionModal from './SubscriptionModal';

export default function AdminDashboardLock({ onLogout }) {
  const { user, logout } = useAuth();
  const { subscription, loading, openPayModal } = useSubscription();
  const [btnLoading, setBtnLoading] = useState(false);

  const handleLogout = onLogout || logout;

  const handlePayClick = async () => {
    if (btnLoading) return;
    setBtnLoading(true);
    try {
      await openPayModal();
    } finally {
      setBtnLoading(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        backgroundColor: '#0f172a',
        backgroundImage: 'radial-gradient(circle at 50% 20%, rgba(220, 38, 38, 0.15) 0%, rgba(15, 23, 42, 1) 70%)',
        zIndex: 99998,
        display: 'flex',
        flexDirection: 'column',
        overflowY: 'auto'
      }}
    >
      {/* Top Header Bar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '1.25rem 2rem',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          backgroundColor: 'rgba(15, 23, 42, 0.8)',
          backdropFilter: 'blur(10px)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <img
            src="/INEX final logo-04.png"
            alt="I-NEX Logo"
            style={{ height: '32px', objectFit: 'contain', filter: 'brightness(0) invert(1)' }}
          />
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              padding: '3px 10px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(239, 68, 68, 0.2)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#fca5a5',
              letterSpacing: '0.05em',
              textTransform: 'uppercase'
            }}
          >
            Admin Portal Locked
          </span>
        </div>

        <button
          onClick={handleLogout}
          style={{
            background: 'rgba(255, 255, 255, 0.08)',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            color: '#f1f5f9',
            padding: '8px 18px',
            borderRadius: '10px',
            fontSize: '0.85rem',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            transition: 'background 0.2s'
          }}
          onMouseOver={(e) => (e.currentTarget.style.background = 'rgba(255, 255, 255, 0.15)')}
          onMouseOut={(e) => (e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)')}
        >
          <LogOut size={16} />
          <span>Logout</span>
        </button>
      </header>

      {/* Main Lockout Container */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '2rem 1rem'
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '560px',
            backgroundColor: '#ffffff',
            borderRadius: '28px',
            boxShadow: '0 30px 70px -15px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(239, 68, 68, 0.2)',
            border: '1px solid #fee2e2',
            padding: '2.75rem 2.25rem',
            textAlign: 'center',
            position: 'relative',
            overflow: 'hidden'
          }}
        >
          {/* Top Amber-Red Gradient Stripe */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: '6px',
              background: 'linear-gradient(90deg, #dc2626, #ef4444, #f97316)'
            }}
          />

          {/* Animated Lock Emblem */}
          <div
            style={{
              width: '84px',
              height: '84px',
              borderRadius: '26px',
              background: 'linear-gradient(135deg, #fef2f2, #fee2e2)',
              color: '#dc2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.5rem auto',
              boxShadow: '0 14px 28px -6px rgba(220, 38, 38, 0.25)',
              border: '1px solid #fecaca'
            }}
          >
            <Lock size={44} />
          </div>

          {/* Pill Badge */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '5px 16px',
              borderRadius: '9999px',
              background: '#fef2f2',
              color: '#991b1b',
              fontSize: '0.8rem',
              fontWeight: 800,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              marginBottom: '1rem',
              border: '1px solid #fecaca'
            }}
          >
            <ShieldAlert size={15} />
            <span>Admin Portal Suspended</span>
          </div>

          <h1
            style={{
              fontSize: '1.75rem',
              fontWeight: 800,
              color: '#0f172a',
              margin: '0 0 0.5rem 0',
              letterSpacing: '-0.02em'
            }}
          >
            Monthly Payment Overdue
          </h1>

          <p
            style={{
              fontSize: '0.94rem',
              color: '#64748b',
              lineHeight: 1.6,
              margin: '0 0 1.5rem 0',
              padding: '0 0.5rem'
            }}
          >
            The software subscription for{' '}
            <b>{subscription?.monthName || 'December'} {subscription?.year || '2026'}</b> was due on{' '}
            <b style={{ color: '#dc2626' }}>{subscription?.dueDateFormatted || '5th of the month'}</b> and remains unpaid.
            All Admin Portal management, customer lists, daybook, and reporting tools are temporarily locked until renewal.
          </p>

          {/* Breakdown Box */}
          <div
            style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '18px',
              padding: '1.25rem 1.5rem',
              marginBottom: '1.75rem',
              textAlign: 'left'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>Software License:</span>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0f172a' }}>
                I-NEX ERP Multi-Branch
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>Billing Cycle:</span>
              <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#0f172a' }}>
                {subscription?.monthName || 'December'} {subscription?.year || '2026'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>Cutoff Deadline:</span>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#dc2626' }}>
                {subscription?.dueDateFormatted || '5th of month'} (Expired)
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                paddingTop: '10px',
                borderTop: '1px dashed #cbd5e1',
                marginTop: '10px',
                alignItems: 'baseline'
              }}
            >
              <span style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>Amount Payable:</span>
              <span style={{ fontSize: '1.4rem', fontWeight: 900, color: '#dc2626' }}>
                ₹1,000
              </span>
            </div>
          </div>

          {/* Pay Button */}
          <button
            onClick={handlePayClick}
            disabled={btnLoading}
            style={{
              width: '100%',
              background: 'linear-gradient(135deg, #dc2626 0%, #b91c1c 100%)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '14px',
              padding: '15px 20px',
              fontSize: '1.05rem',
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              cursor: btnLoading ? 'not-allowed' : 'pointer',
              opacity: btnLoading ? 0.9 : 1,
              boxShadow: '0 8px 24px -4px rgba(220, 38, 38, 0.45)',
              transition: 'all 0.15s ease',
              marginBottom: '1rem'
            }}
            onMouseOver={(e) => !btnLoading && (e.currentTarget.style.transform = 'translateY(-2px)')}
            onMouseOut={(e) => !btnLoading && (e.currentTarget.style.transform = 'translateY(0)')}
          >
            {btnLoading ? (
              <>
                <Loader2 size={20} className="animate-spin" />
                <span>Connecting Gateway...</span>
              </>
            ) : (
              <>
                <CreditCard size={20} />
                <span>Pay ₹1,000 Online & Reactivate Now</span>
              </>
            )}
          </button>

          {/* Branch Counters Protection Note */}
          <div
            style={{
              fontSize: '0.8rem',
              color: '#16a34a',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              marginBottom: '1.25rem',
              fontWeight: 600
            }}
          >
            <CheckCircle2 size={15} />
            <span>Branch counters remain operational for customer repair job cards.</span>
          </div>

          {/* Contact Support */}
          <div
            style={{
              borderTop: '1px solid #f1f5f9',
              paddingTop: '1.1rem',
              fontSize: '0.8rem',
              color: '#64748b'
            }}
          >
            Paid via Direct Bank NEFT / RTGS? Contact Support at{' '}
            <a
              href="tel:+917356765036"
              style={{ color: '#2563eb', fontWeight: 700, textDecoration: 'none' }}
            >
              +91 73567 65036
            </a>
          </div>
        </div>
      </div>

      <SubscriptionModal />
    </div>
  );
}
