CREATE TABLE IF NOT EXISTS accessories (
    id SERIAL PRIMARY KEY,
    item_code VARCHAR(100),
    particular TEXT NOT NULL,
    cash NUMERIC(10, 2) DEFAULT 0,
    bank NUMERIC(10, 2) DEFAULT 0,
    created_by VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS expenses (
    id SERIAL PRIMARY KEY,
    type VARCHAR(50) NOT NULL CHECK (type IN ('PAYMENT IN', 'PAYMENT OUT')),
    particular TEXT NOT NULL,
    cash NUMERIC(10, 2) DEFAULT 0,
    bank NUMERIC(10, 2) DEFAULT 0,
    created_by VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS software_subscriptions (
    id SERIAL PRIMARY KEY,
    billing_month VARCHAR(7) UNIQUE NOT NULL,
    billing_year INT NOT NULL,
    month_number INT NOT NULL,
    due_date DATE NOT NULL,
    amount_rupees NUMERIC(10, 2) NOT NULL DEFAULT 1000.00,
    status VARCHAR(20) DEFAULT 'UNPAID',
    settler_invoice_id VARCHAR(100),
    cashfree_order_id VARCHAR(100),
    payment_session_id TEXT,
    payment_method VARCHAR(50),
    bank_reference VARCHAR(100),
    receipt_number VARCHAR(100),
    paid_at TIMESTAMP,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sub_month ON software_subscriptions(billing_month);

