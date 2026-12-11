// src/api/frappeClient.js
const API_URL = ''; // Relative path, Vite will proxy /api to the Frappe backend
// Using the provided API Key and Secret
const API_KEY = 'd7eebdb398d3ea3';
const API_SECRET = '3d82cdb07e0006e';

const getHeaders = () => ({
  'Content-Type': 'application/json',
  'Accept': 'application/json',
  'Authorization': `token ${API_KEY}:${API_SECRET}`,
});

const extractFrappeError = async (res, defaultMsg) => {
  try {
    const err = await res.json();
    let errorMsg = defaultMsg;
    if (err._server_messages) {
      try {
        const msgs = JSON.parse(err._server_messages);
        const parsedMsgs = msgs.map(msg => {
          const parsed = JSON.parse(msg);
          return parsed.message ? parsed.message.replace(/<[^>]*>?/gm, '') : msg;
        });
        errorMsg = parsedMsgs.join(', ');
      } catch (e) {
        errorMsg = err._server_messages;
      }
    } else if (err.exc_type) {
      errorMsg = err.exc_type;
    } else if (err.exception) {
      errorMsg = err.exception;
    } else if (err.message) {
      errorMsg = err.message;
    }
    return new Error(errorMsg);
  } catch (e) {
    return new Error(defaultMsg);
  }
};

export const normalizeBranchName = (branchName) => {
  if (!branchName) return '';
  const lower = branchName.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (lower.includes('kaloor')) return 'INEX Kaloor';
  if (lower.includes('perumbavoor') || lower.includes('perumbavur')) return 'INEX Perumbavoor';
  if (lower.includes('thodupuzha')) return 'INEX Thodupuzha';
  if (lower === 'inex') return 'INEX';
  return branchName.trim();
};

export const getNextJobCardCode = (branchName, allProjects = []) => {
  if (!branchName) return '';
  
  const canonical = normalizeBranchName(branchName);
  
  // If no projects provided, return empty so UI shows generating state while loading
  if (!allProjects || allProjects.length === 0) {
    return '';
  }

  let maxCode = 0; 
  
  allProjects.forEach(p => {
    const pCompany = normalizeBranchName(p.company);
    if (pCompany === canonical) {
      const match = (p.project_name || '').trim().match(/\b(\d{4,7})\b/);
      if (match) {
        const codeNum = parseInt(match[1], 10);
        if (!isNaN(codeNum) && codeNum > maxCode) {
          maxCode = codeNum;
        }
      }
    }
  });

  return maxCode > 0 ? (maxCode + 1).toString() : '';
};

// Ultra-fast dedicated fetch for the latest Job Card Code for a branch directly from ERPNext
export const fetchLatestJobCardCode = async (branchName, existingProjects = []) => {
  if (!branchName) return '';
  const canonical = normalizeBranchName(branchName);
  
  // Instant calculation if projects are already loaded in memory
  let knownCode = getNextJobCardCode(canonical, existingProjects);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3500);

  try {
    // Ultra-light query: only top 10 projects for this specific branch directly from ERPNext
    const filters = JSON.stringify([["company", "=", canonical]]);
    const fields = JSON.stringify(["name", "project_name", "company", "creation"]);
    const res = await fetch(
      `${API_URL}/api/resource/Project?filters=${encodeURIComponent(filters)}&fields=${encodeURIComponent(fields)}&limit_page_length=10&order_by=creation desc`,
      { headers: getHeaders(), credentials: 'omit', signal: controller.signal }
    );
    if (res.ok) {
      const data = await res.json();
      const latestBranchProjects = data.data || [];
      if (latestBranchProjects.length > 0) {
        const liveCode = getNextJobCardCode(canonical, latestBranchProjects);
        if (liveCode) {
          const numKnown = parseInt(knownCode, 10) || 0;
          const numLive = parseInt(liveCode, 10) || 0;
          return (numLive >= numKnown ? numLive : numKnown).toString();
        }
      }
    }
  } catch (err) {
    console.warn("Could not fast-fetch latest job card code", err);
  } finally {
    clearTimeout(timeoutId);
  }

  // Fallback if network failed or timed out and no projects were loaded
  if (!knownCode) {
    const emergencyBase = {
      'INEX Thodupuzha': 1555,
      'INEX Kaloor': 106315,
      'INEX Perumbavoor': 105299
    };
    knownCode = (emergencyBase[canonical] || '').toString();
  }

  return knownCode;
};

export const fetchProjects = async () => {
  try {
    const fields = JSON.stringify([
      "name", "project_name", "company", "creation", "status", "notes",
      "expected_start_date", "custom_phone", "custom_model_name", "custom_imei_number",
      "total_billed_amount", "total_costing_amount"
    ]);
    const res = await fetch(`${API_URL}/api/resource/Project?fields=${encodeURIComponent(fields)}&limit_page_length=0&order_by=creation desc`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    if (res.ok) {
      const data = await res.json();
      return data.data || [];
    }
    // Fallback in case of unexpected field change
    const fallback = await fetch(`${API_URL}/api/resource/Project?fields=["*"]&limit_page_length=0&order_by=creation desc`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    return fallback.ok ? (await fallback.json()).data || [] : [];
  } catch (error) {
    console.error("Error fetching Projects", error);
    return [];
  }
};

export const fetchEmployees = async () => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Employee?fields=["name","employee_name","cell_number","status"]&limit_page_length=0`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    const data = await res.json();
    return data.data || [];
  } catch (error) {
    console.error("Error fetching Employees", error);
    return [];
  }
};

export const fetchUsers = async () => {
  try {
    // Only fetching Branch Users - maybe filter by a role if possible, or just fetch all and filter in frontend
    const res = await fetch(`${API_URL}/api/resource/User?fields=["name","email","first_name","username","enabled"]&limit_page_length=0`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    const data = await res.json();
    return data.data || [];
  } catch (error) {
    console.error("Error fetching Users", error);
    return [];
  }
};

export const createProject = async (projectData) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Project`, {
      method: 'POST',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify(projectData),
    });
    
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to create project');
    }
    
    const data = await res.json();
    return data.data;
  } catch (error) {
    console.error("Error creating Project", error);
    throw error;
  }
};

export const updateProject = async (projectId, projectData) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Project/${encodeURIComponent(projectId)}`, {
      method: 'PUT',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify(projectData),
    });
    
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to update project');
    }
    
    const data = await res.json();
    return data.data;
  } catch (error) {
    console.error("Error updating Project", error);
    throw error;
  }
};

export const deleteProject = async (projectId) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Project/${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
      headers: getHeaders(),
      credentials: 'omit',
    });
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to delete project');
    }
    return true;
  } catch (error) {
    console.error("Error deleting Project", error);
    throw error;
  }
};

export const addEmployee = async (employeeName, phoneNo) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Employee`, {
      method: 'POST',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify({
        first_name: employeeName,
        status: 'Active',
        gender: 'Male', // defaults since it's usually required
        date_of_birth: '2000-01-01', // Dummy DOB to satisfy ERPNext Mandatory Field
        date_of_joining: new Date().toISOString().split('T')[0],
        cell_number: phoneNo,
        // Frappe might require 'custom_phone' instead depending on setup, but cell_number is standard
      }),
    });
    
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to create employee');
    }
    const data = await res.json();
    return data.data;
  } catch (error) {
    console.error("Error creating Employee", error);
    throw error;
  }
};

export const deleteEmployee = async (employeeId) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Employee/${employeeId}`, {
      method: 'DELETE',
      headers: getHeaders(),
      credentials: 'omit',
    });
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to delete employee');
    }
    return true;
  } catch (error) {
    console.error("Error deleting Employee", error);
    throw error;
  }
};

export const addBranchUser = async (branchName, username, password) => {
  try {
    // 1. Create User
    const emailToUse = username.includes('@') ? username : `${username.replace(/\s+/g, '').toLowerCase()}@inex.local`;
    
    const res = await fetch(`${API_URL}/api/resource/User`, {
      method: 'POST',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify({
        email: emailToUse,
        username: username, // Frappe supports login by username if enabled in settings
        first_name: branchName,
        send_welcome_email: 0,
        new_password: password
      }),
    });
    
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to create branch user');
    }
    const data = await res.json();
    return data.data;
  } catch (error) {
    console.error("Error creating Branch User", error);
    throw error;
  }
};

export const updateBranchUser = async (userId, username, password) => {
  try {
    const payload = {};
    if (username) {
      payload.username = username;
      payload.email = username.includes('@') ? username : `${username.replace(/\s+/g, '').toLowerCase()}@inex.local`;
    }
    if (password) {
      payload.new_password = password;
    }

    const res = await fetch(`${API_URL}/api/resource/User/${encodeURIComponent(userId)}`, {
      method: 'PUT',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify(payload),
    });
    
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to update branch user');
    }
    const data = await res.json();
    return data.data;
  } catch (error) {
    console.error("Error updating Branch User", error);
    throw error;
  }
};

export const verifyLogin = async (username, password) => {
  try {
    let res = await fetch(`${API_URL}/api/method/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({ usr: username, pwd: password })
    });
    
    if (!res.ok && !username.includes('@')) {
       // Try with the generated dummy email we used during creation
       const dummyEmail = `${username.replace(/\s+/g, '').toLowerCase()}@inex.local`;
       res = await fetch(`${API_URL}/api/method/login`, {
         method: 'POST',
         headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      credentials: 'omit',
         body: JSON.stringify({ usr: dummyEmail, pwd: password })
       });
    }

    if(res.ok) {
        const data = await res.json();
        if (data.message === 'Logged In' || data.message === 'No App') {
            return { success: true, user: data.full_name };
        }
    }
    return { success: false };
  } catch(e) {
    console.error("Login verification failed", e);
    return { success: false, error: e };
  }
};

export const ensureCustomer = async (customerName) => {
  try {
    // 1. Try to fetch existing customer
    const fetchRes = await fetch(`${API_URL}/api/resource/Customer?filters=[["customer_name","=","${encodeURIComponent(customerName)}"]]&limit=1`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    const data = await fetchRes.json();
    if (data.data && data.data.length > 0) {
      return data.data[0].name;
    }

    // 2. If not found, create a generic one
    const createRes = await fetch(`${API_URL}/api/resource/Customer`, {
      method: 'POST',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify({
        customer_name: customerName,
        customer_type: 'Company',
      })
    });
    const createData = await createRes.json();
    if (createData.data && createData.data.name) {
      return createData.data.name;
    }
  } catch (error) {
    console.error("Error ensuring Customer:", error);
  }
  // Fallback if all else fails, attempt to use the name directly
  return customerName;
};

export const ensureItem = async (jobCardCode, itemDescription = '') => {
  try {
    const desc = itemDescription ? itemDescription.trim() : 'Service';
    const itemCode = jobCardCode ? `${jobCardCode} ${desc}`.substring(0, 140) : `GENERIC ${desc}`.substring(0, 140);
    
    // Check if itemCode already exists
    const checkRes = await fetch(`${API_URL}/api/resource/Item/${encodeURIComponent(itemCode)}`, {
      headers: getHeaders()
    });
    if (checkRes.ok) {
      return itemCode;
    }

    // Attempt to create
    const res = await fetch(`${API_URL}/api/resource/Item`, {
      method: 'POST',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify({
        item_code: itemCode,
        item_name: itemCode,
        item_group: 'Products', // Default ERPNext group
        is_stock_item: 0
      })
    });
    if (res.ok) {
      const data = await res.json();
      return data.data?.name || data.data?.item_code || itemCode;
    }
    return 'Service';
  } catch (error) {
    console.error("Error ensuring Item:", error);
    return 'Service';
  }
};

export const ensureExactItem = async (itemName) => {
  try {
    const itemCode = itemName ? itemName.trim().substring(0, 140) : 'Service';
    
    // Check if itemCode already exists
    const checkRes = await fetch(`${API_URL}/api/resource/Item/${encodeURIComponent(itemCode)}`, {
      headers: getHeaders()
    });
    if (checkRes.ok) {
      return itemCode;
    }

    const res = await fetch(`${API_URL}/api/resource/Item`, {
      method: 'POST',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify({
        item_code: itemCode,
        item_name: itemCode,
        item_group: 'Products',
        is_stock_item: 0
      })
    });
    if (res.ok) {
      const data = await res.json();
      const createdName = data.data?.name || data.data?.item_code;

      // If Frappe assigned a naming series like STO-ITEM-..., rename it to itemCode so Frappe shows Model+IMEI
      if (createdName && createdName !== itemCode && createdName.startsWith('STO-ITEM-')) {
        try {
          const renameRes = await fetch(`${API_URL}/api/method/frappe.client.rename_doc`, {
            method: 'POST',
            headers: getHeaders(),
            credentials: 'omit',
            body: JSON.stringify({
              doctype: 'Item',
              old_name: createdName,
              new_name: itemCode
            })
          });
          if (renameRes.ok) {
            return itemCode;
          }
        } catch (renameErr) {
          console.warn("Failed to rename item:", renameErr);
        }
      }
      return createdName || itemCode;
    }
    return 'Service';
  } catch (error) {
    console.error("Error ensuring exact Item:", error);
    return 'Service';
  }
};

const ensurePostingDateTime = (data) => {
  if (!data) return data;
  const payload = { ...data };
  if (payload.posting_date) {
    payload.set_posting_time = 1;
    if (!payload.posting_time) {
      payload.posting_time = '12:00:00';
    }
    if (!payload.due_date) {
      payload.due_date = payload.posting_date;
    }
  }
  return payload;
};

export const createSalesInvoice = async (invoiceData) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Sales Invoice`, {
      method: 'POST',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify(ensurePostingDateTime(invoiceData)),
    });
    
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to create Sales Invoice');
    }
    
    const data = await res.json();
    return data.data;
  } catch (error) {
    console.error("Error creating Sales Invoice", error);
    throw error;
  }
};

export const updateSalesInvoice = async (invoiceId, invoiceData) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Sales Invoice/${encodeURIComponent(invoiceId)}`, {
      method: 'PUT',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify(ensurePostingDateTime(invoiceData)),
    });
    
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to update Sales Invoice');
    }
    
    const data = await res.json();
    return data.data;
  } catch (error) {
    console.error("Error updating Sales Invoice", error);
    throw error;
  }
};

export const checkSalesInvoiceExists = async (projectId) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Sales Invoice?filters=[["project","=","${encodeURIComponent(projectId)}"]]&limit=1`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    if (!res.ok) return false;
    const data = await res.json();
    return data.data && data.data.length > 0;
  } catch (e) {
    console.error("Failed to check if invoice exists", e);
    return false;
  }
};

export const getLinkedSalesInvoices = async (projectId) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Sales Invoice?filters=[["project","=","${encodeURIComponent(projectId)}"]]&fields=["name","docstatus"]&limit_page_length=0`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.data || [];
  } catch (e) {
    console.error("Failed to fetch linked sales invoices", e);
    return [];
  }
};

export const cancelSalesInvoice = async (invoiceId) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Sales Invoice/${encodeURIComponent(invoiceId)}`, {
      method: 'PUT',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify({ docstatus: 2 }),
    });
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to cancel Sales Invoice');
    }
    return true;
  } catch (error) {
    console.error("Error canceling Sales Invoice", error);
    throw error;
  }
};

export const deleteSalesInvoice = async (invoiceId) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Sales Invoice/${encodeURIComponent(invoiceId)}`, {
      method: 'DELETE',
      headers: getHeaders(),
      credentials: 'omit',
    });
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to delete Sales Invoice');
    }
    return true;
  } catch (error) {
    console.error("Error deleting Sales Invoice", error);
    throw error;
  }
};

export const ensureSupplier = async (supplierName) => {
  try {
    // 1. Try to fetch existing supplier
    const fetchRes = await fetch(`${API_URL}/api/resource/Supplier?filters=[["supplier_name","=","${encodeURIComponent(supplierName)}"]]&limit=1`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    const data = await fetchRes.json();
    if (data.data && data.data.length > 0) {
      return data.data[0].name;
    }

    // 2. If not found, create a generic one
    const createRes = await fetch(`${API_URL}/api/resource/Supplier`, {
      method: 'POST',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify({
        supplier_name: supplierName,
        supplier_group: 'Local', // Standard default group in ERPNext
        supplier_type: 'Company',
      })
    });
    const createData = await createRes.json();
    if (createData.data && createData.data.name) {
      return createData.data.name;
    }
  } catch (error) {
    console.error("Error ensuring Supplier:", error);
  }
  // Fallback if all else fails
  return supplierName;
};

export const createPurchaseReceipt = async (receiptData) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Purchase Receipt`, {
      method: 'POST',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify(ensurePostingDateTime(receiptData)),
    });
    
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to create Purchase Receipt');
    }
    
    const data = await res.json();
    return data.data;
  } catch (error) {
    console.error("Error creating Purchase Receipt", error);
    throw error;
  }
};

export const checkPurchaseReceiptExists = async (projectId) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Purchase Receipt?filters=[["project","=","${encodeURIComponent(projectId)}"]]&limit=1`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    if (!res.ok) return false;
    const data = await res.json();
    return data.data && data.data.length > 0;
  } catch (e) {
    console.error("Failed to check if purchase receipt exists", e);
    return false;
  }
};

export const updatePurchaseReceipt = async (receiptId, receiptData) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Purchase Receipt/${encodeURIComponent(receiptId)}`, {
      method: 'PUT',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify(ensurePostingDateTime(receiptData)),
    });
    
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to update Purchase Receipt');
    }
    
    const data = await res.json();
    return data.data;
  } catch (error) {
    console.error("Error updating Purchase Receipt", error);
    throw error;
  }
};

export const cancelPurchaseReceipt = async (receiptId) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Purchase Receipt/${encodeURIComponent(receiptId)}`, {
      method: 'PUT',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify({ docstatus: 2 }),
    });
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to cancel Purchase Receipt');
    }
    return true;
  } catch (error) {
    console.error("Error canceling Purchase Receipt", error);
    throw error;
  }
};

export const deletePurchaseReceipt = async (receiptId) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Purchase Receipt/${encodeURIComponent(receiptId)}`, {
      method: 'DELETE',
      headers: getHeaders(),
      credentials: 'omit',
    });
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to delete purchase receipt');
    }
    return true;
  } catch (error) {
    console.error("Error deleting Purchase Receipt", error);
    throw error;
  }
};

export const createPurchaseInvoice = async (invoiceData) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Purchase Invoice`, {
      method: 'POST',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify(ensurePostingDateTime(invoiceData)),
    });
    
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to create Purchase Invoice');
    }
    
    const data = await res.json();
    return data.data;
  } catch (error) {
    console.error("Error creating Purchase Invoice", error);
    throw error;
  }
};

export const updatePurchaseInvoice = async (invoiceId, invoiceData) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Purchase Invoice/${encodeURIComponent(invoiceId)}`, {
      method: 'PUT',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify(ensurePostingDateTime(invoiceData)),
    });
    
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to update Purchase Invoice');
    }
    
    const data = await res.json();
    return data.data;
  } catch (error) {
    console.error("Error updating Purchase Invoice", error);
    throw error;
  }
};

export const cancelPurchaseInvoice = async (invoiceId) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Purchase Invoice/${encodeURIComponent(invoiceId)}`, {
      method: 'PUT',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify({ docstatus: 2 }),
    });
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to cancel Purchase Invoice');
    }
    return true;
  } catch (error) {
    console.error("Error canceling Purchase Invoice", error);
    throw error;
  }
};

export const deletePurchaseInvoice = async (invoiceId) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Purchase Invoice/${encodeURIComponent(invoiceId)}`, {
      method: 'DELETE',
      headers: getHeaders(),
      credentials: 'omit',
    });
    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to delete Purchase Invoice');
    }
    return true;
  } catch (error) {
    console.error("Error deleting Purchase Invoice", error);
    throw error;
  }
};

export const fetchPurchaseInvoices = async () => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Purchase Invoice?fields=["name","project","supplier","posting_date","grand_total","remarks","company","docstatus"]&limit_page_length=0&order_by=creation desc`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    const data = await res.json();
    return data.data || [];
  } catch (error) {
    console.error("Error fetching Purchase Invoices", error);
    return [];
  }
};

export const parsePhoneDetails = (remarks, itemText = '') => {
  let model = '';
  let imei = '';
  let phone = '';
  let warranty = '';
  let paymentType = '';
  let consumption = '';

  if (remarks && remarks !== 'No Remarks') {
    const imeiMatch = remarks.match(/IMEI(?:\s*Number)?:\s*([^\n\r,]+)/i);
    if (imeiMatch) imei = imeiMatch[1].trim();

    const modelMatch = remarks.match(/Model:\s*([^\n\r,]+)/i);
    if (modelMatch) model = modelMatch[1].trim();

    const phoneMatch = remarks.match(/(?:Customer\s*)?Phone:\s*([^\n\r]+)/i);
    if (phoneMatch) phone = phoneMatch[1].trim();

    const warrantyMatch = remarks.match(/Warranty:\s*([^\n\r]+)/i);
    if (warrantyMatch) warranty = warrantyMatch[1].trim();

    const paymentMatch = remarks.match(/Payment\s*Type:\s*([^\n\r]+)/i);
    if (paymentMatch) paymentType = paymentMatch[1].trim();

    const consumptionMatch = remarks.match(/Consumption:\s*([^\n\r]+)/i);
    if (consumptionMatch) consumption = consumptionMatch[1].trim();
  }

  if (itemText) {
    if (!imei) {
      const imeiMatch = itemText.match(/IMEI(?:\s*Number)?:\s*([^\n\r,]+)/i);
      if (imeiMatch) imei = imeiMatch[1].trim();
    }
    if (!model) {
      const modelMatch = itemText.match(/Model:\s*([^,\n\r]+)/i);
      if (modelMatch) {
        model = modelMatch[1].trim();
      } else if (imei) {
        const beforeImei = itemText.split(/IMEI/i)[0].trim();
        if (beforeImei) model = beforeImei.replace(/,\s*$/, '').trim();
      } else {
        model = itemText;
      }
    }
  }

  const cleanVal = (val) => (val && !['nill', 'null', 'n/a', 'na', '-'].includes(val.toLowerCase().trim())) ? val.trim() : '-';

  return {
    model: cleanVal(model),
    imei: cleanVal(imei),
    phone: cleanVal(phone),
    warranty: cleanVal(warranty),
    paymentType: cleanVal(paymentType),
    consumption: cleanVal(consumption)
  };
};

export const fetchPhonePurchases = async () => {
  const phoneProjectNames = ['PROJ-0792', 'PROJ-0793', 'PROJ-0794'];
  try {
    const [piRes, prRes] = await Promise.all([
      fetch(`${API_URL}/api/resource/Purchase Invoice?fields=["name","project","supplier","posting_date","grand_total","remarks","company","docstatus"]&limit_page_length=0&order_by=creation desc`, {
        headers: getHeaders(),
        credentials: 'omit',
      }),
      fetch(`${API_URL}/api/resource/Purchase Receipt?fields=["name","project","supplier","posting_date","grand_total","remarks","company","docstatus"]&limit_page_length=0&order_by=creation desc`, {
        headers: getHeaders(),
        credentials: 'omit',
      })
    ]);

    const piData = (await piRes.json()).data || [];
    const prData = (await prRes.json()).data || [];

    const phonePIs = piData.filter(pi => 
      !pi.remarks?.includes('Automatically generated from Day Book Entry') &&
      (phoneProjectNames.includes(pi.project) || (pi.remarks && /IMEI/i.test(pi.remarks)))
    );

    const phonePRs = prData.filter(pr => 
      !pr.remarks?.includes('Automatically generated from Day Book Entry') &&
      (phoneProjectNames.includes(pr.project) || (pr.remarks && /IMEI/i.test(pr.remarks)))
    );

    const enrichedPIs = await Promise.all(phonePIs.map(async (pi) => {
      let itemText = '';
      let linkedPr = null;

      if (!pi.remarks || pi.remarks === 'No Remarks' || !/Model:/i.test(pi.remarks) || !/IMEI/i.test(pi.remarks)) {
        try {
          const r = await fetch(`${API_URL}/api/resource/Purchase Invoice/${encodeURIComponent(pi.name)}`, {
            headers: getHeaders(),
            credentials: 'omit',
          });
          if (r.ok) {
            const d = await r.json();
            if (d.data?.items?.[0]) {
              const item = d.data.items[0];
              itemText = item.description || item.item_name || item.item_code || '';
              linkedPr = item.purchase_receipt || null;
            }
          }
        } catch (e) {
          console.warn("Error fetching PI details for " + pi.name, e);
        }
      }

      const { model, imei } = parsePhoneDetails(pi.remarks, itemText);
      return {
        ...pi,
        record_type: 'Purchase Invoice',
        model,
        imei,
        linked_pr: linkedPr,
        item_text: itemText
      };
    }));

    const linkedPrNames = new Set(enrichedPIs.map(pi => pi.linked_pr).filter(Boolean));

    const standalonePRs = await Promise.all(
      phonePRs.filter(pr => !linkedPrNames.has(pr.name)).map(async (pr) => {
        let itemText = '';
        if (!pr.remarks || !/Model:/i.test(pr.remarks) || !/IMEI/i.test(pr.remarks)) {
          try {
            const r = await fetch(`${API_URL}/api/resource/Purchase Receipt/${encodeURIComponent(pr.name)}`, {
              headers: getHeaders(),
              credentials: 'omit',
            });
            if (r.ok) {
              const d = await r.json();
              if (d.data?.items?.[0]) {
                const item = d.data.items[0];
                itemText = item.description || item.item_name || item.item_code || '';
              }
            }
          } catch (e) {
            console.warn("Error fetching PR details for " + pr.name, e);
          }
        }
        const { model, imei } = parsePhoneDetails(pr.remarks, itemText);
        return {
          ...pr,
          record_type: 'Purchase Receipt',
          model,
          imei,
          item_text: itemText
        };
      })
    );

    return [...enrichedPIs, ...standalonePRs];
  } catch (error) {
    console.error("Error fetching phone purchases", error);
    return [];
  }
};

export const fetchPurchaseReceipts = async () => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Purchase Receipt?fields=["name","project","supplier","posting_date","grand_total","remarks","company"]&limit_page_length=0&order_by=creation desc`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    const data = await res.json();
    
    // For each receipt, fetch the items to get item description, qty, rate
    const receipts = data.data || [];
    
    // To avoid too many API calls, we might fetch Purchase Receipt Item table
    // But Frappe allows fetching child tables if we request the specific document or use a report.
    // For simplicity, we can parse remarks if we saved details there, or we fetch items individually.
    // Let's just return receipts and fetch details if needed, or we can just fetch all Purchase Receipt Items.
    // Actually, saving all these details in `remarks` makes it easy to extract without N+1 queries.
    return receipts;
  } catch (error) {
    console.error("Error fetching Purchase Receipts", error);
    return [];
  }
};

export const fetchSalesInvoices = async () => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Sales Invoice?fields=["name","project","customer","posting_date","grand_total","remarks","company","docstatus"]&limit_page_length=0&order_by=creation desc`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    const data = await res.json();
    return data.data || [];
  } catch (error) {
    console.error("Error fetching Sales Invoices", error);
    return [];
  }
};

export const fetchPhoneSales = async () => {
  const phoneProjectNames = ['PROJ-0792', 'PROJ-0793', 'PROJ-0794'];
  try {
    const res = await fetch(`${API_URL}/api/resource/Sales Invoice?fields=["name","project","customer","posting_date","grand_total","remarks","company","docstatus"]&limit_page_length=0&order_by=creation desc`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    const data = await res.json();
    const invoices = data.data || [];

    const phoneSIs = invoices.filter(si => 
      !si.remarks?.includes('Automatically generated from Day Book Entry') &&
      (phoneProjectNames.includes(si.project) || (si.remarks && /IMEI/i.test(si.remarks)))
    );

    const enriched = await Promise.all(phoneSIs.map(async (si) => {
      let itemText = '';
      if (!si.remarks || si.remarks === 'No Remarks' || !/Model:/i.test(si.remarks) || !/IMEI/i.test(si.remarks)) {
        try {
          const r = await fetch(`${API_URL}/api/resource/Sales Invoice/${encodeURIComponent(si.name)}`, {
            headers: getHeaders(),
            credentials: 'omit',
          });
          if (r.ok) {
            const d = await r.json();
            if (d.data?.items?.[0]) {
              const item = d.data.items[0];
              itemText = item.description || item.item_name || item.item_code || '';
            }
          }
        } catch (e) {
          console.warn('Error fetching SI details for ' + si.name, e);
        }
      }
      const { model, imei, phone, warranty, paymentType, consumption } = parsePhoneDetails(si.remarks, itemText);
      return { ...si, item_text: itemText, model, imei, phone, warranty, paymentType, consumption };
    }));

    return enriched;
  } catch (error) {
    console.error("Error fetching phone sales", error);
    return [];
  }
};

// Fetch full Sales Invoice details including items (for consumption)
export const fetchSalesInvoiceDetails = async (invoiceName) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Sales Invoice/${encodeURIComponent(invoiceName)}`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.data || null;
  } catch (error) {
    console.error("Error fetching Sales Invoice details", error);
    return null;
  }
};

// Fetch Payment Entries linked to a Sales Invoice
export const fetchPaymentEntriesForInvoice = async (invoiceName) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Payment Entry?filters=[["Payment Entry Reference","reference_name","=","${encodeURIComponent(invoiceName)}"]]&fields=["name","mode_of_payment","paid_amount","posting_date"]&limit_page_length=0`, {
      headers: getHeaders(),
      credentials: 'omit',
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.data || [];
  } catch (error) {
    console.error("Error fetching Payment Entries", error);
    return [];
  }
};

// Batch-enrich projects with Sales Invoice + Payment Entry data for Day Book
export const enrichProjectsWithFrappeData = async (projects) => {
  // Step 1: Fetch ALL Sales Invoices and Payment Entries in bulk (extremely fast)
  const [allSalesInvoices, allPayments] = await Promise.all([
    fetchSalesInvoices(),
    fetch(`${API_URL}/api/resource/Payment Entry?fields=["name","mode_of_payment","paid_amount","project"]&limit_page_length=0`, { headers: getHeaders() }).then(r => r.json()).then(d => d.data || []).catch(() => [])
  ]);
  
  // Group invoices by project
  const invoicesByProject = {};
  for (const si of allSalesInvoices) {
    if (si.project) {
      if (!invoicesByProject[si.project]) invoicesByProject[si.project] = [];
      invoicesByProject[si.project].push(si);
    }
  }

  // Group payments by project
  const paymentsByProject = {};
  for (const pe of allPayments) {
    if (pe.project) {
      if (!paymentsByProject[pe.project]) paymentsByProject[pe.project] = [];
      paymentsByProject[pe.project].push(pe);
    }
  }

  // Step 2: Build enriched data locally in JS without extra API calls
  const enrichedData = {};
  
  for (const project of projects) {
    const invoices = invoicesByProject[project.name] || [];
    const payments = paymentsByProject[project.name] || [];
    
    if (invoices.length > 0 || payments.length > 0) {
      let totalProfit = 0;
      let cashTotal = 0;
      let bankTotal = 0;
      let creditTotal = 0;
      
      for (const si of invoices) {
        totalProfit += si.grand_total || 0;
      }
      
      for (const pe of payments) {
        const mode = (pe.mode_of_payment || '').toLowerCase().trim();
        const amount = pe.paid_amount || 0;
        if (mode === 'cash') {
          cashTotal += amount;
        } else if (mode === 'credit' || mode === 'credit card') {
          creditTotal += amount;
        } else {
          bankTotal += amount;
        }
      }
      
      enrichedData[project.name] = {
        profit: totalProfit,
        cash: cashTotal,
        bank: bankTotal,
        credit: creditTotal,
        invoiceNames: invoices.map(i => i.name),
        hasInvoiceData: true
      };
    }
  }
  
  return enrichedData;
};


// --- INEX Accessories (Item Management) API ---

// Branch config: prefix, correct warehouse, and optional legacyWarehouse mapping.
// Branch config: prefix, correct warehouse, and company mapping
const INEX_BRANCH_CONFIG = {
  'INEX Perumbavoor': { prefix: 'IP', warehouse: 'Stores - IA', company: 'INEX Accessories' },
  'INEX Kaloor':      { prefix: 'IK', warehouse: 'Stores - IA', company: 'INEX Accessories' },
  'INEX Thodupuzha':  { prefix: 'IT', warehouse: 'Stores - IT', company: 'INEX Thodupuzha' },
};

export const getINEXBranchConfig = () => INEX_BRANCH_CONFIG;

// Fetch items for a branch based on:
// 1. Live positive stock levels (from Stock Ledger Entry in that warehouse: Stores - IA or Stores - IT)
// 2. Branch separation rules:
//    - Perumbavoor (IP): Stores - IA + code/name starting with IP or P (e.g. P101, P450, p258, IP1)
//    - Kaloor (IK):      Stores - IA + code/name starting with IK, B, or K (e.g. B213, B220, K101, IK1)
//    - Thodupuzha (IT):  Stores - IT (all active stock, e.g. T092, T123, IT1)
// 3. Plus any newly created catalog items for that branch prefix (IP*, IK*, IT*)
export const fetchINEXItems = async (prefix, warehouse) => {
  try {
    const targetWh = warehouse || (prefix === 'IT' ? 'Stores - IT' : 'Stores - IA');

    // Run parallel requests: Item catalog + Stock Ledger Entries for target warehouse + Item Prices
    const [itemRes, sleRes, priceRes] = await Promise.all([
      fetch(
        `${API_URL}/api/resource/Item?fields=["name","item_code","item_name","item_group","stock_uom","disabled","custom_unit_qty","custom_supplier_name","custom_payment","custom_courier_charge","custom_tax","creation","modified","standard_rate","valuation_rate","last_purchase_rate"]&limit_page_length=0&order_by=creation desc`,
        { headers: getHeaders(), credentials: 'omit' }
      ).then(async r => {
        if (r.ok) return r.json();
        const fallback = await fetch(
          `${API_URL}/api/resource/Item?fields=["name","item_code","item_name","item_group","stock_uom","disabled","custom_unit_qty","custom_supplier_name","creation","modified","standard_rate","valuation_rate","last_purchase_rate"]&limit_page_length=0&order_by=creation desc`,
          { headers: getHeaders(), credentials: 'omit' }
        );
        return fallback.ok ? fallback.json() : { data: [] };
      }).then(d => d.data || []).catch(() => []),

      fetch(
        `${API_URL}/api/resource/Stock Ledger Entry?filters=[["warehouse","=","${encodeURIComponent(targetWh)}"],["is_cancelled","=",0]]&fields=["item_code","actual_qty"]&limit_page_length=0`,
        { headers: getHeaders(), credentials: 'omit' }
      ).then(r => r.ok ? r.json() : { data: [] }).then(d => d.data || []).catch(() => []),

      fetch(
        `${API_URL}/api/resource/Item Price?limit_page_length=0&fields=["name","item_code","price_list","price_list_rate","buying","selling"]`,
        { headers: getHeaders(), credentials: 'omit' }
      ).then(r => r.ok ? r.json() : { data: [] }).then(d => d.data || []).catch(() => [])
    ]);

    // Build Item lookup map
    const itemMap = new Map();
    for (const it of itemRes) {
      if (it.item_code) itemMap.set(it.item_code.toLowerCase(), it);
      if (it.name) itemMap.set(it.name.toLowerCase(), it);
    }

    // Build Item Price lookup maps
    const buyingPriceMap = new Map();
    const sellingPriceMap = new Map();
    for (const p of priceRes) {
      if (!p.item_code) continue;
      const key = p.item_code.toLowerCase().trim();
      const rate = parseFloat(p.price_list_rate) || 0;
      if (p.price_list === 'Standard Buying' || p.buying === 1) {
        buyingPriceMap.set(key, rate);
      }
      if (p.price_list === 'Standard Selling' || p.selling === 1) {
        sellingPriceMap.set(key, rate);
      }
    }

    // Compute active stock balance per item in target warehouse
    const stockMap = {};
    for (const sle of sleRes) {
      if (sle.item_code) {
        const codeKey = sle.item_code.toLowerCase();
        stockMap[codeKey] = (stockMap[codeKey] || 0) + (sle.actual_qty || 0);
      }
    }

    const seen = new Set();
    const result = [];

    const formatItem = (item, liveQty) => {
      const it = { ...item };
      // If we have live stock balance > 0, reflect it in custom_unit_qty (Unit column)
      if (liveQty !== undefined && liveQty > 0) {
        it.custom_unit_qty = liveQty.toString();
      }
      const codeKey = (it.item_code || it.name || '').toLowerCase().trim();
      it.purchase_price = buyingPriceMap.has(codeKey)
        ? buyingPriceMap.get(codeKey)
        : (parseFloat(it.last_purchase_rate) || parseFloat(it.valuation_rate) || 0);
      it.selling_price = sellingPriceMap.has(codeKey)
        ? sellingPriceMap.get(codeKey)
        : (parseFloat(it.standard_rate) || 0);
      return it;
    };

    if (prefix === 'IP') {
      // 1. Positive stock in Stores - IA matching IP or P
      for (const [codeKey, qty] of Object.entries(stockMap)) {
        if (qty <= 0) continue;
        const it = itemMap.get(codeKey) || { item_code: codeKey, item_name: codeKey, item_group: 'Products' };
        const code = it.item_code || '';
        const name = it.item_name || '';
        const isMatch = /^(IP|P)\s*\d+/i.test(code) || /^(IP|P)\s*\d+/i.test(name) || /^IP/i.test(code);
        if (isMatch && !seen.has(codeKey)) {
          seen.add(codeKey);
          result.push(formatItem(it, qty));
        }
      }
      // 2. Newly created IP items
      for (const it of itemRes) {
        const code = it.item_code || '';
        const codeKey = code.toLowerCase();
        if (/^IP/i.test(code) && !seen.has(codeKey)) {
          seen.add(codeKey);
          result.push(formatItem(it, stockMap[codeKey]));
        }
      }
    } else if (prefix === 'IK') {
      // 1. Positive stock in Stores - IA matching IK, B, or K
      for (const [codeKey, qty] of Object.entries(stockMap)) {
        if (qty <= 0) continue;
        const it = itemMap.get(codeKey) || { item_code: codeKey, item_name: codeKey, item_group: 'Products' };
        const code = it.item_code || '';
        const name = it.item_name || '';
        const isMatch = /^(IK|B|K)\s*\d+/i.test(code) || /^(IK|B|K)\s*\d+/i.test(name) || /^IK/i.test(code);
        if (isMatch && !seen.has(codeKey)) {
          seen.add(codeKey);
          result.push(formatItem(it, qty));
        }
      }
      // 2. Newly created IK items
      for (const it of itemRes) {
        const code = it.item_code || '';
        const codeKey = code.toLowerCase();
        if (/^IK/i.test(code) && !seen.has(codeKey)) {
          seen.add(codeKey);
          result.push(formatItem(it, stockMap[codeKey]));
        }
      }
    } else if (prefix === 'IT') {
      // 1. Positive stock in Stores - IT (all Thodupuzha items, including T...)
      for (const [codeKey, qty] of Object.entries(stockMap)) {
        if (qty <= 0) continue;
        const it = itemMap.get(codeKey) || { item_code: codeKey, item_name: codeKey, item_group: 'Products' };
        if (!seen.has(codeKey)) {
          seen.add(codeKey);
          result.push(formatItem(it, qty));
        }
      }
      // 2. Newly created IT items
      for (const it of itemRes) {
        const code = it.item_code || '';
        const codeKey = code.toLowerCase();
        if (/^IT/i.test(code) && !seen.has(codeKey)) {
          seen.add(codeKey);
          result.push(formatItem(it, stockMap[codeKey]));
        }
      }
    }
    // Sort latest entry first (newest created in Frappe at the top)
    result.sort((a, b) => {
      const timeA = a.creation ? new Date(a.creation).getTime() : 0;
      const timeB = b.creation ? new Date(b.creation).getTime() : 0;
      if (timeB !== timeA) return timeB - timeA;
      return (b.item_code || '').localeCompare(a.item_code || '');
    });

    return result;
  } catch (error) {
    console.error("Error fetching INEX items", error);
    return [];
  }
};

export const getNextINEXItemId = async (prefix) => {
  try {
    // Use prefix-only fetch for ID generation (we only want to count prefixed items)
    const items = await fetchINEXItems(prefix);
    let maxNum = 0;
    // Matches prefix followed by optional whitespace and digits (e.g. IP1, IP 17 COVER, IK1, IT1)
    const regex = new RegExp(`^${prefix}\\s*(\\d+)`, 'i');
    items.forEach(item => {
      const code = (item.item_code || '').trim();
      const match = code.match(regex);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    });
    return `${prefix}${maxNum + 1}`;
  } catch (error) {
    console.error("Error getting next INEX item ID", error);
    return `${prefix}1`;
  }
};

export const setItemPrice = async ({ itemCode, priceList, rate }) => {
  const numRate = parseFloat(rate);
  if (isNaN(numRate)) return null;

  try {
    const isBuying = priceList.toLowerCase().includes('buying');
    const checkRes = await fetch(
      `${API_URL}/api/resource/Item Price?filters=[["item_code","=","${encodeURIComponent(itemCode)}"],["price_list","=","${encodeURIComponent(priceList)}"]]&fields=["name","price_list_rate"]`,
      { headers: getHeaders(), credentials: 'omit' }
    );
    const existing = checkRes.ok ? await checkRes.json() : { data: [] };

    if (existing.data && existing.data.length > 0) {
      const docName = existing.data[0].name;
      const updateRes = await fetch(`${API_URL}/api/resource/Item Price/${encodeURIComponent(docName)}`, {
        method: 'PUT',
        headers: getHeaders(),
        credentials: 'omit',
        body: JSON.stringify({ price_list_rate: numRate })
      });
      return updateRes.ok ? await updateRes.json() : null;
    } else {
      const createRes = await fetch(`${API_URL}/api/resource/Item Price`, {
        method: 'POST',
        headers: getHeaders(),
        credentials: 'omit',
        body: JSON.stringify({
          item_code: itemCode,
          price_list: priceList,
          price_list_rate: numRate,
          buying: isBuying ? 1 : 0,
          selling: isBuying ? 0 : 1,
          currency: 'INR'
        })
      });
      return createRes.ok ? await createRes.json() : null;
    }
  } catch (err) {
    console.warn(`Could not set ${priceList} for ${itemCode}`, err);
    return null;
  }
};

export const createINEXItem = async ({ itemCode, itemName, uom, warehouse, quantity, company, purchasePrice, sellingPrice, supplierName, payment, courierCharge, tax }) => {
  try {
    const itemCompany = company || (warehouse === 'Stores - IT' ? 'INEX Thodupuzha' : 'INEX Accessories');
    const numPurchase = parseFloat(purchasePrice) || 0;
    const numSelling = parseFloat(sellingPrice) || 0;

    const payload = {
      item_code: itemCode,
      item_name: itemName,
      item_group: 'Products',
      stock_uom: uom || 'Nos',
      is_stock_item: 1,
      standard_rate: numSelling,
      valuation_rate: numPurchase,
      item_defaults: [
        {
          company: itemCompany,
          default_warehouse: warehouse
        }
      ]
    };

    // Save quantity to custom_unit_qty (avoids ERPNext opening_stock ledger locks so items can be deleted freely)
    if (quantity !== undefined && quantity !== null && quantity !== '') {
      payload.custom_unit_qty = quantity.toString();
    }

    // Save supplier name to custom_supplier_name
    if (supplierName !== undefined && supplierName !== null && supplierName !== '') {
      payload.custom_supplier_name = supplierName.toString().trim();
    }

    // Save payment status to custom_payment
    if (payment !== undefined && payment !== null && payment !== '') {
      payload.custom_payment = payment.toString().trim();
    }

    // Save courier charge to custom_courier_charge
    if (courierCharge !== undefined && courierCharge !== null && courierCharge !== '') {
      payload.custom_courier_charge = courierCharge.toString().trim();
    }

    // Save tax to custom_tax
    if (tax !== undefined && tax !== null && tax !== '') {
      payload.custom_tax = tax.toString().trim();
    }

    const res = await fetch(`${API_URL}/api/resource/Item`, {
      method: 'POST',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to create INEX item');
    }

    const data = await res.json();
    const created = data.data;

    // ERPNext may name the item using naming series (e.g. STO-ITEM-YYYY-#####) instead of custom itemCode.
    // If name differs from requested itemCode, rename it so it matches requested ID and shows in listing.
    if (created && created.name && itemCode && created.name !== itemCode.trim()) {
      try {
        const renameRes = await fetch(`${API_URL}/api/method/frappe.client.rename_doc`, {
          method: 'POST',
          headers: getHeaders(),
          credentials: 'omit',
          body: JSON.stringify({
            doctype: 'Item',
            old_name: created.name,
            new_name: itemCode.trim()
          })
        });
        if (renameRes.ok) {
          created.name = itemCode.trim();
          created.item_code = itemCode.trim();
        }
      } catch (renameErr) {
        console.warn("Could not rename item to " + itemCode, renameErr);
      }
    }

    const finalCode = created.item_code || created.name || itemCode.trim();

    // Set prices in Item Price
    if (purchasePrice !== undefined && purchasePrice !== null && purchasePrice !== '') {
      await setItemPrice({
        itemCode: finalCode,
        priceList: 'Standard Buying',
        rate: purchasePrice
      });
    }

    if (sellingPrice !== undefined && sellingPrice !== null && sellingPrice !== '') {
      await setItemPrice({
        itemCode: finalCode,
        priceList: 'Standard Selling',
        rate: sellingPrice
      });
    }

    // Automatically generate Purchase Receipt if quantity > 0
    // so it shows in Buying > Purchase Receipt and updates Stock Ledger Entry under the warehouse immediately
    if (quantity && parseFloat(quantity) > 0) {
      try {
        await createPurchaseReceiptForINEXItem({
          itemCode: finalCode,
          qty: quantity,
          warehouse,
          company: itemCompany,
          rate: numPurchase,
          supplierName: supplierName
        });
      } catch (prErr) {
        console.warn("Auto purchase receipt warning:", prErr);
      }
    }

    return created;
  } catch (error) {
    console.error("Error creating INEX item", error);
    throw error;
  }
};

export const createPurchaseReceiptForINEXItem = async ({ itemCode, qty, warehouse, company, rate, supplierName }) => {
  try {
    const numQty = parseFloat(qty);
    if (!numQty || numQty <= 0) return null;
    const numRate = parseFloat(rate) || 0;

    // Resolve supplier (ensure Supplier exists in Frappe or fallback to 'INEX Supplier')
    let validSupplier = 'INEX Supplier';
    if (supplierName && supplierName.toString().trim()) {
      try {
        const resolved = await ensureSupplier(supplierName.toString().trim());
        if (resolved) validSupplier = resolved;
      } catch (sErr) {
        console.warn("Could not ensure supplier, falling back to INEX Supplier:", sErr);
      }
    }

    const itemCompany = company || (warehouse === 'Stores - IT' ? 'INEX Thodupuzha' : 'INEX Accessories');
    const today = new Date().toISOString().split('T')[0];

    const payload = {
      doctype: 'Purchase Receipt',
      supplier: validSupplier,
      company: itemCompany,
      set_warehouse: warehouse,
      posting_date: today,
      items: [
        {
          item_code: itemCode,
          qty: numQty,
          rate: numRate,
          warehouse: warehouse
        }
      ]
    };

    const res = await fetch(`${API_URL}/api/resource/Purchase Receipt`, {
      method: 'POST',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      console.warn("Purchase Receipt draft creation failed", await res.text());
      return null;
    }

    const data = await res.json();
    const receiptName = data.data?.name;
    if (receiptName) {
      // Submit the Purchase Receipt so it records immediately in Stock Ledger Entry & Buying > Purchase Receipt
      const submitRes = await fetch(`${API_URL}/api/resource/Purchase Receipt/${encodeURIComponent(receiptName)}`, {
        method: 'PUT',
        headers: getHeaders(),
        credentials: 'omit',
        body: JSON.stringify({ docstatus: 1 })
      });
      if (!submitRes.ok) {
        console.warn("Purchase Receipt submit warning:", await submitRes.text());
      }
    }
    return data.data;
  } catch (err) {
    console.warn("Could not create Purchase Receipt for item " + itemCode, err);
    return null;
  }
};

export const createStockReceiptForINEXItem = async ({ itemCode, qty, warehouse, company, rate }) => {
  try {
    const numQty = parseFloat(qty);
    if (!numQty || numQty <= 0) return null;
    const numRate = parseFloat(rate) || 0;

    const payload = {
      doctype: 'Stock Entry',
      stock_entry_type: 'Material Receipt',
      purpose: 'Material Receipt',
      company: company || (warehouse === 'Stores - IT' ? 'INEX Thodupuzha' : 'INEX Accessories'),
      to_warehouse: warehouse,
      items: [
        {
          item_code: itemCode,
          qty: numQty,
          t_warehouse: warehouse,
          basic_rate: numRate,
          allow_zero_valuation_rate: numRate === 0 ? 1 : 0
        }
      ]
    };

    const res = await fetch(`${API_URL}/api/resource/Stock Entry`, {
      method: 'POST',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      console.warn("Stock Entry draft creation failed", await res.text());
      return null;
    }

    const data = await res.json();
    const entryName = data.data?.name;
    if (entryName) {
      // Submit the Stock Entry so it records immediately in Stock Ledger Entry
      await fetch(`${API_URL}/api/resource/Stock Entry/${encodeURIComponent(entryName)}`, {
        method: 'PUT',
        headers: getHeaders(),
        credentials: 'omit',
        body: JSON.stringify({ docstatus: 1 })
      });
    }
    return data.data;
  } catch (err) {
    console.warn("Could not create stock entry for item " + itemCode, err);
    return null;
  }
};

export const updateINEXItem = async (itemCode, updateData) => {
  try {
    const itemPayload = {};
    if (updateData.item_name !== undefined) itemPayload.item_name = updateData.item_name;
    if (updateData.custom_unit_qty !== undefined) itemPayload.custom_unit_qty = updateData.custom_unit_qty;
    if (updateData.disabled !== undefined) itemPayload.disabled = updateData.disabled;
    if (updateData.selling_price !== undefined && updateData.selling_price !== '') {
      itemPayload.standard_rate = parseFloat(updateData.selling_price) || 0;
    }
    if (updateData.purchase_price !== undefined && updateData.purchase_price !== '') {
      itemPayload.valuation_rate = parseFloat(updateData.purchase_price) || 0;
    }
    if (updateData.supplier_name !== undefined) {
      itemPayload.custom_supplier_name = updateData.supplier_name !== null ? updateData.supplier_name.toString().trim() : '';
    }
    if (updateData.payment !== undefined) {
      itemPayload.custom_payment = updateData.payment !== null ? updateData.payment.toString().trim() : '';
    }
    if (updateData.courier_charge !== undefined) {
      itemPayload.custom_courier_charge = updateData.courier_charge !== null ? updateData.courier_charge.toString().trim() : '';
    }
    if (updateData.tax !== undefined) {
      itemPayload.custom_tax = updateData.tax !== null ? updateData.tax.toString().trim() : '';
    }

    const res = await fetch(`${API_URL}/api/resource/Item/${encodeURIComponent(itemCode)}`, {
      method: 'PUT',
      headers: getHeaders(),
      credentials: 'omit',
      body: JSON.stringify(itemPayload),
    });

    if (!res.ok) {
      throw await extractFrappeError(res, 'Failed to update INEX item');
    }

    if (updateData.purchase_price !== undefined && updateData.purchase_price !== '') {
      await setItemPrice({
        itemCode,
        priceList: 'Standard Buying',
        rate: updateData.purchase_price
      });
    }

    if (updateData.selling_price !== undefined && updateData.selling_price !== '') {
      await setItemPrice({
        itemCode,
        priceList: 'Standard Selling',
        rate: updateData.selling_price
      });
    }

    const data = await res.json();
    return data.data;
  } catch (error) {
    console.error("Error updating INEX item", error);
    throw error;
  }
};

export const deleteINEXItem = async (itemCode) => {
  try {
    const res = await fetch(`${API_URL}/api/resource/Item/${encodeURIComponent(itemCode)}`, {
      method: 'DELETE',
      headers: getHeaders(),
      credentials: 'omit',
    });

    if (!res.ok) {
      const err = await extractFrappeError(res, 'Failed to delete INEX item');
      const errStr = (err.message || '').toLowerCase();
      // If ERPNext blocks deletion due to stock ledger entries or links, disable it instead
      if (errStr.includes('stock ledger entry') || errStr.includes('linked with') || errStr.includes('disable this item')) {
        await updateINEXItem(itemCode, { disabled: 1 });
        return { success: true, disabled: true };
      }
      throw err;
    }

    return { success: true, deleted: true };
  } catch (error) {
    console.error("Error deleting INEX item", error);
    throw error;
  }
};

export const toggleINEXItemStatus = async (itemCode, currentDisabled) => {
  const newDisabled = currentDisabled ? 0 : 1;
  await updateINEXItem(itemCode, { disabled: newDisabled });
  return newDisabled;
};
