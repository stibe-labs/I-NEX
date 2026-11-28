// Base URL for the PostgreSQL Backend Server
// We always point to the remote live server because the Node backend is hosted there
const PG_API_URL = 'https://inex.hnatax.in/pg-api';

const getHeaders = () => {
  return {
    'Content-Type': 'application/json'
  };
};

export const fetchAccessories = async () => {
  try {
    const res = await fetch(`${PG_API_URL}/accessories`, { headers: getHeaders() });
    if (!res.ok) throw new Error('Failed to fetch accessories');
    return await res.json();
  } catch (error) {
    console.error('fetchAccessories error:', error);
    throw error;
  }
};

export const saveAccessory = async (data) => {
  try {
    const res = await fetch(`${PG_API_URL}/accessories`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Failed to save accessory');
    return await res.json();
  } catch (error) {
    console.error('saveAccessory error:', error);
    throw error;
  }
};

export const fetchExpenses = async () => {
  try {
    const res = await fetch(`${PG_API_URL}/expenses`, { headers: getHeaders() });
    if (!res.ok) throw new Error('Failed to fetch expenses');
    return await res.json();
  } catch (error) {
    console.error('fetchExpenses error:', error);
    throw error;
  }
};

export const saveExpense = async (data) => {
  try {
    const res = await fetch(`${PG_API_URL}/expenses`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Failed to save expense');
    return await res.json();
  } catch (error) {
    console.error('saveExpense error:', error);
    throw error;
  }
};

// --- Subscription APIs ---

export const fetchSubscriptionStatus = async (simulatedDay) => {
  try {
    const url = simulatedDay !== undefined && simulatedDay !== null
      ? `${PG_API_URL}/subscription/status?simulated_day=${simulatedDay}`
      : `${PG_API_URL}/subscription/status`;
    const res = await fetch(url, { headers: getHeaders() });
    if (!res.ok) throw new Error('Failed to fetch subscription status');
    return await res.json();
  } catch (error) {
    console.error('fetchSubscriptionStatus error:', error);
    throw error;
  }
};

export const createSubscriptionCheckout = async (simulatedDay) => {
  try {
    const res = await fetch(`${PG_API_URL}/subscription/create-checkout`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ simulated_day: simulatedDay })
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Failed to create subscription checkout');
    }
    return await res.json();
  } catch (error) {
    console.error('createSubscriptionCheckout error:', error);
    throw error;
  }
};

export const verifySubscriptionPayment = async (orderId, simulatedDay) => {
  try {
    const res = await fetch(`${PG_API_URL}/subscription/verify`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ orderId, simulated_day: simulatedDay })
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Failed to verify payment');
    }
    return await res.json();
  } catch (error) {
    console.error('verifySubscriptionPayment error:', error);
    throw error;
  }
};

