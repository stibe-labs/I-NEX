import express from 'express';
import pkg from 'pg';
import cors from 'cors';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pkg;
const app = express();
const port = process.env.PORT || 3060;

app.use(cors());
app.use(express.json());

const pool = new Pool({
  user: process.env.DB_USER || 'inex_user',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'inex_db',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432,
});

// --- Accessories API ---

// Create an accessory entry
app.post('/api/accessories', async (req, res) => {
  const { item_code, particular, cash, bank, created_by } = req.body;
  try {
    const result = await pool.query(
      'INSERT INTO accessories (item_code, particular, cash, bank, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [item_code, particular, cash || 0, bank || 0, created_by || 'Admin']
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error inserting accessory:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Get all accessories
app.get('/api/accessories', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM accessories ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching accessories:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});


// --- Expense & Income API ---

// Create an expense/income entry
app.post('/api/expenses', async (req, res) => {
  const { type, particular, cash, bank, created_by } = req.body;
  try {
    const result = await pool.query(
      'INSERT INTO expenses (type, particular, cash, bank, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [type, particular, cash || 0, bank || 0, created_by || 'Admin']
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error inserting expense/income:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Get all expenses/income
app.get('/api/expenses', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM expenses ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching expenses:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});


// --- Monthly Subscription & Auto-Lock API ---

const SUBSCRIPTION_AMOUNT = parseFloat(process.env.SUBSCRIPTION_AMOUNT || '1000');
const SETTLER_BASE_URL = process.env.SETTLER_BASE_URL || 'https://settler.pydart.com';
const PLATFORM_OVERRIDE_KEY = process.env.PLATFORM_OVERRIDE_KEY || 'stibe_inex_override_2026';
const SUBSCRIPTION_CLIENT_NAME = process.env.SUBSCRIPTION_CLIENT_NAME || 'i-NEX Admin';
const SUBSCRIPTION_CLIENT_PHONE = process.env.SUBSCRIPTION_CLIENT_PHONE || '9993335197';
const START_BILLING_MONTH = process.env.START_BILLING_MONTH || '2026-12';

const getBillingContext = (simulatedDay, simulatedMonth, testLock, testReminder) => {
  const now = new Date();
  const istString = now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
  const istDate = new Date(istString);
  const realYear = istDate.getFullYear();
  const realMonth = istDate.getMonth() + 1; // 1-12
  const realBillingMonth = `${realYear}-${String(realMonth).padStart(2, '0')}`;

  let billingMonth = simulatedMonth || realBillingMonth;
  let day;

  if (testLock === '1' || testLock === 'true' || testLock === true) {
    billingMonth = '2026-12';
    day = 5;
  } else if (testReminder === '1' || testReminder === 'true' || testReminder === true) {
    billingMonth = '2026-12';
    day = 2;
  } else {
    day = simulatedDay !== undefined && simulatedDay !== null && simulatedDay !== '' 
      ? parseInt(simulatedDay, 10) 
      : (simulatedMonth && simulatedMonth !== realBillingMonth ? 1 : istDate.getDate());
  }

  const [yearStr, monthStr] = billingMonth.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const dueDateString = `${year}-${String(month).padStart(2, '0')}-05`;
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthName = monthNames[month - 1];

  const isBeforeStartMonth = billingMonth < START_BILLING_MONTH;

  return { year, month, day, billingMonth, dueDateString, monthName, isBeforeStartMonth };
};

// 1. Get Subscription Status (Starts December 2026: Days 1-4 = Reminder; Day 5+ = Full Admin Portal Block if Unpaid)
app.get('/api/subscription/status', async (req, res) => {
  try {
    const { simulated_day, simulated_month, test_lock, test_reminder } = req.query;
    const { year, month, day, billingMonth, dueDateString, monthName, isBeforeStartMonth } = getBillingContext(
      simulated_day,
      simulated_month,
      test_lock,
      test_reminder
    );

    // If before start month (e.g. November 2026 < 2026-12), billing has not started yet
    if (isBeforeStartMonth) {
      return res.json({
        billingMonth,
        monthName,
        year,
        currentDay: day,
        dueDate: dueDateString,
        dueDateFormatted: `5th ${monthName} ${year}`,
        amount: SUBSCRIPTION_AMOUNT,
        status: 'EXEMPT',
        isPaid: true,
        shouldShowReminder: false,
        isBlocked: false,
        isBeforeStartMonth: true,
        startBillingMonth: START_BILLING_MONTH,
        message: `Subscription billing starts in ${START_BILLING_MONTH}`
      });
    }

    let result = await pool.query('SELECT * FROM software_subscriptions WHERE billing_month = $1', [billingMonth]);
    let sub = result.rows[0];

    if (!sub) {
      const insertRes = await pool.query(
        `INSERT INTO software_subscriptions (billing_month, billing_year, month_number, due_date, amount_rupees, status)
         VALUES ($1, $2, $3, $4, $5, 'UNPAID')
         RETURNING *`,
        [billingMonth, year, month, dueDateString, SUBSCRIPTION_AMOUNT]
      );
      sub = insertRes.rows[0];
    }

    const isPaid = sub.status === 'PAID' || sub.status === 'EXEMPT';
    const shouldShowReminder = !isPaid && (day >= 1 && day < 5);
    const isBlocked = !isPaid && (day >= 5);

    res.json({
      billingMonth,
      monthName,
      year,
      currentDay: day,
      dueDate: dueDateString,
      dueDateFormatted: `5th ${monthName} ${year}`,
      amount: parseFloat(sub.amount_rupees),
      status: sub.status,
      isPaid,
      shouldShowReminder,
      isBlocked,
      receiptNumber: sub.receipt_number,
      paidAt: sub.paid_at,
      settlerInvoiceId: sub.settler_invoice_id,
      cashfreeOrderId: sub.cashfree_order_id,
      startBillingMonth: START_BILLING_MONTH
    });
  } catch (error) {
    console.error('Error in /api/subscription/status:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 2. Create Checkout Session via Settler & Cashfree
app.post('/api/subscription/create-checkout', async (req, res) => {
  try {
    const { simulated_day, simulated_month, test_lock, test_reminder } = req.body || {};
    let { year, month, billingMonth, dueDateString, monthName, isBeforeStartMonth } = getBillingContext(
      simulated_day,
      simulated_month,
      test_lock,
      test_reminder
    );

    // If client initiates checkout before start month, target the start month (December 2026)
    if (isBeforeStartMonth) {
      billingMonth = START_BILLING_MONTH;
      const [sYear, sMonth] = START_BILLING_MONTH.split('-');
      year = parseInt(sYear, 10);
      month = parseInt(sMonth, 10);
      dueDateString = `${year}-${String(month).padStart(2, '0')}-05`;
      const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      monthName = monthNames[month - 1];
    }

    let result = await pool.query('SELECT * FROM software_subscriptions WHERE billing_month = $1', [billingMonth]);
    let sub = result.rows[0];

    if (!sub) {
      const insertRes = await pool.query(
        `INSERT INTO software_subscriptions (billing_month, billing_year, month_number, due_date, amount_rupees, status)
         VALUES ($1, $2, $3, $4, $5, 'UNPAID')
         RETURNING *`,
        [billingMonth, year, month, dueDateString, SUBSCRIPTION_AMOUNT]
      );
      sub = insertRes.rows[0];
    }

    if (sub.status === 'PAID') {
      return res.json({
        success: true,
        alreadyPaid: true,
        message: 'This month is already paid.'
      });
    }

    const amount = parseFloat(sub.amount_rupees);

    // Fast cache: If order session was already generated for this billing month, return instantly!
    if (sub.settler_invoice_id && sub.cashfree_order_id && sub.payment_session_id) {
      return res.json({
        success: true,
        invoiceId: sub.settler_invoice_id,
        cashfreeOrderId: sub.cashfree_order_id,
        paymentSessionId: sub.payment_session_id,
        payUrl: `${SETTLER_BASE_URL}/pay/${sub.settler_invoice_id}`,
        amount,
        billingMonth,
        monthName,
        year,
        cached: true
      });
    }

    // Call Settler Invoice Creation
    const createRes = await fetch(`${SETTLER_BASE_URL}/api/v1/invoices/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenantId: 'tenant_smartup',
        customerName: SUBSCRIPTION_CLIENT_NAME,
        customerPhone: SUBSCRIPTION_CLIENT_PHONE,
        title: `I-NEX ERP Software License - ${monthName} ${year}`,
        amountRupees: amount,
        dueDate: dueDateString
      })
    });

    const createData = await createRes.json();
    if (!createRes.ok || !createData.invoice) {
      console.error('Settler invoice creation failed:', createData);
      return res.status(500).json({ error: createData.error || 'Failed to create invoice on Settler' });
    }

    const invoiceId = createData.invoice.id;

    // Initiate Order via Settler (Creates Cashfree PG Session)
    const orderRes = await fetch(`${SETTLER_BASE_URL}/api/v1/orders/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoiceId })
    });

    const orderData = await orderRes.json();
    if (!orderRes.ok || !orderData.paymentSessionId) {
      console.error('Settler order initiation failed:', orderData);
      return res.status(500).json({ error: orderData.error || 'Failed to initiate order on Settler' });
    }

    // Save references to PostgreSQL
    await pool.query(
      `UPDATE software_subscriptions
       SET settler_invoice_id = $1, cashfree_order_id = $2, payment_session_id = $3, updated_at = CURRENT_TIMESTAMP
       WHERE billing_month = $4`,
      [invoiceId, orderData.cashfreeOrderId, orderData.paymentSessionId, billingMonth]
    );

    res.json({
      success: true,
      invoiceId,
      cashfreeOrderId: orderData.cashfreeOrderId,
      paymentSessionId: orderData.paymentSessionId,
      payUrl: `${SETTLER_BASE_URL}/pay/${invoiceId}`,
      amount,
      billingMonth,
      monthName,
      year
    });
  } catch (error) {
    console.error('Error creating subscription checkout:', error);
    res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
});


// 3. Verify Payment Status & Auto-Unlock
app.post('/api/subscription/verify', async (req, res) => {
  try {
    const { orderId, simulated_day } = req.body;
    if (!orderId) {
      return res.status(400).json({ error: 'orderId is required' });
    }

    const { billingMonth } = getBillingContext(simulated_day);

    const verifyRes = await fetch(`${SETTLER_BASE_URL}/api/v1/orders/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId })
    });

    const verifyData = await verifyRes.json();

    if (verifyData.paid) {
      const updateRes = await pool.query(
        `UPDATE software_subscriptions
         SET status = 'PAID', paid_at = CURRENT_TIMESTAMP,
             bank_reference = $1, receipt_number = $2, payment_method = $3,
             updated_at = CURRENT_TIMESTAMP
         WHERE billing_month = $4
         RETURNING *`,
        [
          verifyData.bankReference || 'ONLINE_UPI',
          verifyData.receiptNumber || `RCP-${Date.now()}`,
          verifyData.paymentMethod || 'UPI',
          billingMonth
        ]
      );

      return res.json({
        success: true,
        paid: true,
        receiptNumber: verifyData.receiptNumber,
        bankReference: verifyData.bankReference,
        subscription: updateRes.rows[0]
      });
    }

    return res.json({
      success: false,
      paid: false,
      status: verifyData.status || 'UNPAID'
    });
  } catch (error) {
    console.error('Error in /api/subscription/verify:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 4. Platform Owner Override Endpoint (Manual unlock / Reset for testing)
app.post('/api/subscription/admin-override', async (req, res) => {
  const overrideKey = req.headers['x-override-key'];
  if (overrideKey !== PLATFORM_OVERRIDE_KEY) {
    return res.status(403).json({ error: 'Unauthorized override key' });
  }

  const { status, billingMonth } = req.body;
  const monthKey = billingMonth || getBillingContext().billingMonth;

  try {
    const result = await pool.query(
      `UPDATE software_subscriptions
       SET status = $1, updated_at = CURRENT_TIMESTAMP
       WHERE billing_month = $2
       RETURNING *`,
      [status || 'PAID', monthKey]
    );

    res.json({
      success: true,
      message: `Subscription for ${monthKey} set to ${status || 'PAID'}`,
      subscription: result.rows[0]
    });
  } catch (error) {
    console.error('Override error:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});



app.listen(port, () => {
  console.log(`I-NEX Backend running on port ${port}`);
});
