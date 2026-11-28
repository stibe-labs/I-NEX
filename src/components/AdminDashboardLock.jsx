import React from 'react';
import { useAuth } from '../App';
import { useSubscription } from '../context/SubscriptionContext';
import { Lock, ShieldAlert, CreditCard, CheckCircle2, PhoneCall, ExternalLink } from 'lucide-react';

export default function AdminDashboardLock({ children }) {
  const { user } = useAuth();
  const { subscription, loading, openPayModal } = useSubscription();

  // If not admin, do not block (as explicitly requested: "only block admin dashboard")
  if (!user || user.role !== 'admin') {
    return children;
  }

  // If subscription data is loading or not blocked, allow normal view
  if (loading || !subscription || !subscription.isBlocked) {
    return children;
  }

  // When blocked (day >= 5 and unpaid):
  return (
    <div style={{ position: 'relative', width: '100%', minHeight: '80vh' }}>
      {/* Blurred background preview of the dashboard for aesthetic depth */}
      <div style={{ filter: 'blur(10px)', pointerEvents: 'none', userSelect: 'none', opacity: 0.25 }}>
        {children}
      </div>

      {/* Modern Lockdown Overlay Card */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '2rem 1rem',
          zIndex: 50
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '540px',
            backgroundColor: '#ffffff',
            borderRadius: '24px',
            boxShadow: '0 25px 60px -15px rgba(220, 38, 38, 0.2), 0 0 0 1px rgba(239, 68, 68, 0.15)',
            border: '1px solid #fee2e2',
            padding: '2.5rem 2rem',
            textAlign: 'center',
            position: 'relative',
            overflow: 'hidden'
          }}
        >
          {/* Top Red Glow Accent */}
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

          {/* Animated Lock Icon */}
          <div
            style={{
              width: '80px',
              height: '80px',
              borderRadius: '24px',
              background: 'linear-gradient(135deg, #fef2f2, #fee2e2)',
              color: '#dc2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.5rem auto',
              boxShadow: '0 12px 24px -6px rgba(220, 38, 38, 0.25)',
              border: '1px solid #fecaca'
            }}
          >
            <Lock size={40} />
          </div>

          {/* Status Badge */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 14px',
              borderRadius: '9999px',
              background: '#fef2f2',
              color: '#991b1b',
              fontSize: '0.78rem',
              fontWeight: 800,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              marginBottom: '1rem',
              border: '1px solid #fecaca'
            }}
          >
            <ShieldAlert size={14} />
            <span>Admin Portal Suspended</span>
          </div>

          <h2
            style={{
              fontSize: '1.65rem',
              fontWeight: 800,
              color: '#0f172a',
              margin: '0 0 0.5rem 0',
              letterSpacing: '-0.02em'
            }}
          >
            Monthly Payment Overdue
          </h2>

          <p
            style={{
              fontSize: '0.92rem',
              color: '#64748b',
              lineHeight: 1.55,
              margin: '0 0 1.5rem 0',
              padding: '0 1rem'
            }}
          >
            Your I-NEX ERP subscription for <b>{subscription.monthName} {subscription.year}</b> was due on{' '}
            <b style={{ color: '#dc2626' }}>{subscription.dueDateFormatted}</b> and remains unpaid. Access to the Admin
            Dashboard is temporarily on hold.
          </p>

          {/* Bill Summary Box */}
          <div
            style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '16px',
              padding: '1.25rem',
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
                {subscription.monthName} {subscription.year}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>Cutoff Deadline:</span>
              <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#dc2626' }}>
                {subscription.dueDateFormatted} (Expired)
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                paddingTop: '8px',
                borderTop: '1px dashed #cbd5e1',
                marginTop: '8px'
              }}
            >
              <span style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>Amount Payable:</span>
              <span style={{ fontSize: '1.25rem', fontWeight: 900, color: '#dc2626' }}>
                ₹1,000
              </span>
            </div>
          </div>

          {/* Primary Unlock CTA */}
          <button
            onClick={openPayModal}
            style={{
              width: '100%',
              background: 'linear-gradient(135deg, #dc2626 0%, #b91c1c 100%)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '14px',
              padding: '14px 20px',
              fontSize: '1rem',
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              cursor: 'pointer',
              boxShadow: '0 8px 20px -4px rgba(220, 38, 38, 0.45)',
              transition: 'all 0.15s ease',
              marginBottom: '1rem'
            }}
            onMouseOver={(e) => (e.currentTarget.style.transform = 'translateY(-2px)')}
            onMouseOut={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
          >
            <CreditCard size={18} />
            <span>Pay ₹1,000 & Reactivate Now</span>
          </button>

          {/* Operational Assurance Note */}
          <div
            style={{
              fontSize: '0.78rem',
              color: '#16a34a',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              marginBottom: '1.25rem'
            }}
          >
            <CheckCircle2 size={14} />
            <span>Branch counters remain active for customer repair logging.</span>
          </div>

          {/* Contact Support */}
          <div
            style={{
              borderTop: '1px solid #f1f5f9',
              paddingTop: '1rem',
              fontSize: '0.78rem',
              color: '#64748b'
            }}
          >
            Paid via Direct Bank NEFT / RTGS? Contact support at{' '}
            <a
              href="tel:9993335197"
              style={{ color: '#2563eb', fontWeight: 600, textDecoration: 'none' }}
            >
              +91 9993335197
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
