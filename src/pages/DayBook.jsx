import React, { useState, useEffect, useRef } from 'react';
import { fetchProjects, createProject, updateProject, deleteProject, ensureCustomer, ensureItem, ensureExactItem, createSalesInvoice, checkSalesInvoiceExists, getLinkedSalesInvoices, cancelSalesInvoice, deleteSalesInvoice, enrichProjectsWithFrappeData, fetchSalesInvoiceDetails, normalizeBranchName } from '../api/frappeClient';
import { Plus, Save, X, MoreVertical, Edit, Download, Trash2, RefreshCw } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import toast from 'react-hot-toast';
import { useAuth } from '../App';

const extractNote = (notes, key) => {
  if (!notes) return '';
  const plainText = notes.replace(/<[^>]*>?/gm, '\n');
  const match = plainText.match(new RegExp(`${key}:[ \\t]*(.*)`));
  return match ? match[1].trim() : '';
};

const DayBook = () => {
  const { user } = useAuth();
  const [projects, setProjects] = useState([]);
  const [enrichedData, setEnrichedData] = useState({});
  const [loading, setLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteModal, setDeleteModal] = useState({ isOpen: false, project: null });
  const [editProjectId, setEditProjectId] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const menuRef = useRef(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const getTodayDate = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Local form state
  const [formData, setFormData] = useState({
    date: getTodayDate(),
    sl_no: '', customer_name: '', job_card: '', model_name: '',
    consumption: '', warranty: '', cash: '', bank: '', credit: '',
    cost: '', profit: '', branch: '', create_additional_invoice: false
  });

  // Search State
  const [searchTerm, setSearchTerm] = useState('');
  const [filterBranch, setFilterBranch] = useState('All');
  const [expandedConsumption, setExpandedConsumption] = useState({});

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await fetchProjects();
      setProjects(data);
      // Enrich with Sales Invoice + Payment Entry data from Frappe
      try {
        const enriched = await enrichProjectsWithFrappeData(data);
        setEnrichedData(enriched);
      } catch (enrichErr) {
        console.error('Failed to enrich with Frappe data:', enrichErr);
        // Non-fatal: the page still works with notes-based data
      }
    } catch (e) {
      console.error(e);
      toast.error("Failed to load projects");
    } finally {
      setLoading(false);
    }
  };

  // Filter projects based on search term and user role and Day Book constraints
  const filteredProjects = projects.filter(p => {
    // Exclude internal shop purchases (TOOLS, DAMAGE, STOCK, etc.)
    const firstWord = (p.project_name || '').toLowerCase().trim().split(/\s+/)[0] || '';
    if (['stock', 'damage', 'tools', 'expense', 'consumable', 'consumables', 'spare', 'spares'].includes(firstWord)) return false;

    // Include if it has actual Day Book data from notes OR enriched Frappe data
    const hasEnriched = enrichedData[p.name]?.hasInvoiceData;
    const hasDayBookData = hasEnriched ||
                           p.total_billed_amount > 0 || 
                           p.total_costing_amount > 0 || 
                           extractNote(p.notes, 'Cash') !== '' || 
                           extractNote(p.notes, 'Bank') !== '' || 
                           extractNote(p.notes, 'Credit') !== '' || 
                           extractNote(p.notes, 'Consumption') !== '' ||
                           extractNote(p.notes, 'Profit') !== '' ||
                           extractNote(p.notes, 'Cost') !== '';
    if (!hasDayBookData) return false;

    // Branch Filter: Branches only see their own records. Admins see all.
    const staffBranch = user?.role === 'admin' ? '' : normalizeBranchName(user?.name || '');
    if (user?.role === 'branch' && normalizeBranchName(p.company) !== staffBranch) return false;
    
    // Admin branch filter dropdown
    if (user?.role === 'admin' && filterBranch !== 'All' && normalizeBranchName(p.company) !== normalizeBranchName(filterBranch)) return false;

    const term = searchTerm.toLowerCase().trim();
    if (!term) return true;
    const nameStr = (p.project_name || '').toLowerCase();
    const modelStr = (p.custom_model_name || '').toLowerCase();
    const technicianStr = (extractNote(p.notes, 'Technician') || '').toLowerCase();
    const receiverStr = (extractNote(p.notes, 'Receiver') || '').toLowerCase();
    return nameStr.includes(term) || modelStr.includes(term) || technicianStr.includes(term) || receiverStr.includes(term);
  });

  // Sort projects: latest entry first (latest entried Day Book record/code first)
  const sortedProjects = [...filteredProjects].sort((a, b) => {
    const timeA = new Date(a.modified || a.creation || 0).getTime();
    const timeB = new Date(b.modified || b.creation || 0).getTime();
    if (timeB !== timeA) return timeB - timeA;
    return (b.name || '').localeCompare(a.name || '');
  });

  useEffect(() => {
    loadData();
  }, []);

  // Background fetch for missing consumption data (Sales Invoice Items)
  useEffect(() => {
    let isMounted = true;
    
    const fetchMissingConsumptions = async () => {
      // Find projects currently rendered that have missing consumption (in order of display)
      const projectsToFetch = sortedProjects.filter(p => {
        const ed = enrichedData[p.name];
        if (!ed || !ed.hasInvoiceData || !ed.invoiceNames || ed.invoiceNames.length === 0) return false;
        
        // Skip if already fetched or if it has consumption in notes
        if (ed.consumption !== undefined) return false;
        const notesConsumption = extractNote(p.notes, 'Consumption');
        return !notesConsumption; // Fetch if notes is empty
      });
      
      if (projectsToFetch.length === 0) return;
      
      // Fetch in small batches so we don't overwhelm Frappe or lock UI
      const batchSize = 3;
      for (let i = 0; i < projectsToFetch.length; i += batchSize) {
        if (!isMounted) break;
        
        const batch = projectsToFetch.slice(i, i + batchSize);
        const updates = {};
        
        await Promise.all(batch.map(async (project) => {
          const ed = enrichedData[project.name];
          let consumptionList = [];
          
          for (const invoiceName of ed.invoiceNames) {
            try {
              const details = await fetchSalesInvoiceDetails(invoiceName);
              if (details && details.items) {
                consumptionList.push(...details.items.map(item => item.item_name));
              }
            } catch (err) {
              console.error(`Failed to fetch details for invoice ${invoiceName}`);
            }
          }
          
          updates[project.name] = {
            ...ed,
            consumption: [...new Set(consumptionList)].join(', ') || '-'
          };
        }));
        
        if (isMounted && Object.keys(updates).length > 0) {
          setEnrichedData(prev => ({
            ...prev,
            ...updates
          }));
        }
        
        // Small delay between batches to let React render
        await new Promise(r => setTimeout(r, 200));
      }
    };
    
    if (filteredProjects.length > 0) {
      fetchMissingConsumptions();
    }
    
    return () => { isMounted = false; };
  }, [filteredProjects, enrichedData]);

  const handleSave = async () => {
    if(!formData.job_card || !formData.customer_name) {
      toast.error("Job Card Code and Customer Name are required");
      return;
    }
    
    setIsSaving(true);
    try {
      let actualEditProjectId = editProjectId;
      const projectName = `${formData.job_card} ${formData.customer_name}`;
      
      if (!actualEditProjectId) {
        // Fallback: If they manually typed an existing name, update it instead of crashing.
        // Use regex to normalize spaces so "1 Nithin " matches "1 Nithin"
        const normalize = (str) => (str || '').trim().replace(/\s+/g, ' ').toLowerCase();
        const match = projects.find(p => normalize(p.project_name) === normalize(projectName));
        if (match) actualEditProjectId = match.name;
      }

      const existingProject = actualEditProjectId ? projects.find(p => p.name === actualEditProjectId) : null;
      const existingNotes = existingProject?.notes || '';
      
      const complaint = extractNote(existingNotes, 'Complaint');
      const passcode = extractNote(existingNotes, 'Passcode');
      const receiver = extractNote(existingNotes, 'Receiver');
      const technician = extractNote(existingNotes, 'Technician');
      const source = extractNote(existingNotes, 'Source') || extractNote(existingNotes, 'Update');
      const delivery = extractNote(existingNotes, 'Delivery');
      
      const dateNote = formData.date ? `Date: ${formData.date}\n` : '';
      const newNotes = `${dateNote}Complaint: ${complaint}\nPasscode: ${passcode}\nReceiver: ${receiver}\nTechnician: ${technician}\nSource: ${source}\nDelivery: ${delivery}\nConsumption: ${formData.consumption}\nWarranty: ${formData.warranty}\nCash: ${formData.cash}\nBank: ${formData.bank}\nCredit: ${formData.credit}\nCost: ${formData.cost}\nProfit: ${formData.profit}`;

      const projectData = {
        project_name: projectName,
        company: normalizeBranchName(user?.role === 'admin' ? (formData.branch || 'INEX') : (user?.name || 'INEX')),
        status: 'Completed', // Once a Day Book sale is added, status is Completed
        expected_start_date: formData.date || undefined,
        custom_model_name: formData.model_name,
        notes: newNotes
      };
      
      let savedProjectId = actualEditProjectId;
      if (actualEditProjectId) {
        await updateProject(actualEditProjectId, projectData);
        toast.success("DayBook Entry Updated!");
      } else {
        const createdProj = await createProject(projectData);
        savedProjectId = createdProj.name;
        toast.success("DayBook Entry Created!");
      }

      // Automatically create a Sales Invoice for this DayBook entry
      try {
        const cashAmt = parseFloat(formData.cash) || 0;
        const bankAmt = parseFloat(formData.bank) || 0;
        const creditAmt = parseFloat(formData.credit) || 0;
        const totalAmount = cashAmt + bankAmt + creditAmt;
        
        // Only create invoice if there is some amount
        if (totalAmount > 0 && formData.customer_name) {
          const custName = await ensureCustomer(formData.customer_name);
          
          const phone = existingProject?.custom_phone || extractNote(existingNotes, 'Phone');
          const imei = existingProject?.custom_imei_number;

          const rawConsumption = formData.consumption && formData.consumption !== '-' ? formData.consumption : 'Service';
          const consumptionParts = rawConsumption.split(/[\+,]+/).map(s => s.trim()).filter(s => s);
          if (consumptionParts.length === 0) consumptionParts.push('Service');
          
          const invoiceItems = [];
          const baseRate = parseFloat((totalAmount / consumptionParts.length).toFixed(2));
          
          for (let i = 0; i < consumptionParts.length; i++) {
              const part = consumptionParts[i];
              const exactItemCode = await ensureExactItem(part);
              
              let currentRate = baseRate;
              if (i === consumptionParts.length - 1) {
                  currentRate = totalAmount - (baseRate * (consumptionParts.length - 1));
                  currentRate = parseFloat(currentRate.toFixed(2));
              }
              
              invoiceItems.push({
                item_code: exactItemCode,
                qty: 1,
                rate: currentRate,
                price_list_rate: currentRate,
                amount: currentRate,
                project: savedProjectId,
                description: `Model: ${formData.model_name || 'N/A'}\nWarranty: ${formData.warranty || 'N/A'}\nCash: ${formData.cash || 0} | Bank: ${formData.bank || 0} | Credit: ${formData.credit || 0}\nCost: ${formData.cost || 0} | Profit: ${formData.profit || 0}`
              });
          }

          const invoicePayload = {
            customer: custName,
            project: savedProjectId,
            company: projectData.company,
            posting_date: formData.date || undefined,
            items: invoiceItems,
            remarks: `Automatically generated from Day Book Entry.\nDate: ${formData.date || 'N/A'}\nCash: ${formData.cash || 0}, Bank: ${formData.bank || 0}, Credit: ${formData.credit || 0}\nCost: ${formData.cost || 0}, Profit: ${formData.profit || 0}\n\nCustomer Details:\nPhone: ${phone || 'N/A'}\nIMEI: ${imei || 'N/A'}\nComplaint: ${complaint || 'N/A'}\nPasscode: ${passcode || 'N/A'}\nTechnician: ${technician || 'N/A'}\nReceiver: ${receiver || 'N/A'}\nSource: ${source || 'N/A'}\nDelivery: ${delivery || 'N/A'}`
          };

          const existingInvoices = await getLinkedSalesInvoices(savedProjectId);
          const hasExisting = existingInvoices.length > 0;

          if (hasExisting && !formData.create_additional_invoice) {
            const draftInvoice = existingInvoices.find(inv => inv.docstatus === 0);
            if (draftInvoice) {
              await deleteSalesInvoice(draftInvoice.name);
              await createSalesInvoice(invoicePayload);
              toast.success("Sales Invoice Updated Automatically!");
            } else {
              console.log("Existing Sales Invoice is not in Draft state. Cannot update automatically.");
              toast.info("Sales Invoice exists but is not a draft. Cannot update.");
            }
          } else {
            await createSalesInvoice(invoicePayload);
            toast.success("Sales Invoice Created Automatically!");
          }
        }
      } catch (invoiceErr) {
        console.error("Sales Invoice Auto-Creation Failed", invoiceErr);
        toast.error("DayBook saved, but " + (invoiceErr.message || "failed to automatically create Sales Invoice."));
      }
      
      await loadData();
      setIsAdding(false);
      setEditProjectId(null);
      setFormData({
        date: getTodayDate(),
        sl_no: '', customer_name: '', job_card: '', model_name: '',
        consumption: '', warranty: '', cash: '', bank: '', credit: '',
        cost: '', profit: '', branch: '', create_additional_invoice: false
      });
    } catch (e) {
      toast.error(e.message || (editProjectId ? "Failed to update in Frappe." : "Failed to save to Frappe."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleEdit = (project) => {
    const nameParts = (project.project_name || '').trim().split(/\s+/);
    const code = nameParts[0] || '';
    const name = nameParts.slice(1).join(' ') || '';
    const rawDate = project.expected_start_date || extractNote(project.notes, 'Date') || (project.creation ? project.creation.split(' ')[0] : getTodayDate());

    setFormData({
      date: rawDate,
      sl_no: project.name || '',
      customer_name: name,
      job_card: code,
      model_name: project.custom_model_name || '',
      consumption: extractNote(project.notes, 'Consumption'),
      warranty: extractNote(project.notes, 'Warranty'),
      cash: extractNote(project.notes, 'Cash'),
      bank: extractNote(project.notes, 'Bank'),
      credit: extractNote(project.notes, 'Credit'),
      cost: extractNote(project.notes, 'Cost') || project.total_costing_amount || '',
      profit: extractNote(project.notes, 'Profit') || project.total_billed_amount || '',
      branch: project.company || '',
      create_additional_invoice: false
    });
    setEditProjectId(project.name);
    setIsAdding(true);
    setOpenMenuId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = (project) => {
    setDeleteModal({ isOpen: true, project });
    setOpenMenuId(null);
  };

  const confirmDelete = async () => {
    const project = deleteModal.project;
    if (!project) return;
    
    setIsDeleting(true);
    try {
      // 1. Find linked Sales Invoices
      const linkedInvoices = await getLinkedSalesInvoices(project.name);
      
      // 2. Cancel and Delete each invoice
      for (const invoice of linkedInvoices) {
        if (invoice.docstatus === 1) { // 1 = Submitted
          await cancelSalesInvoice(invoice.name);
        }
        await deleteSalesInvoice(invoice.name);
      }

      // 3. Clear DayBook specific fields instead of deleting the whole project
      // so the Customer Details are preserved.
      const existingNotes = project.notes || '';
      
      const complaint = extractNote(existingNotes, 'Complaint');
      const passcode = extractNote(existingNotes, 'Passcode');
      const receiver = extractNote(existingNotes, 'Receiver');
      const technician = extractNote(existingNotes, 'Technician');
      const source = extractNote(existingNotes, 'Source') || extractNote(existingNotes, 'Update');
      const delivery = extractNote(existingNotes, 'Delivery');
      const amount = extractNote(existingNotes, 'Amount');
      const dateNote = extractNote(existingNotes, 'Date');
      let newNotes = `${dateNote ? `Date: ${dateNote}\n` : ''}Complaint: ${complaint}\nPasscode: ${passcode}\nReceiver: ${receiver}\nTechnician: ${technician}\nSource: ${source}\nDelivery: ${delivery}\nAmount: ${amount}`;
      if (phone) {
        newNotes += `\nPhone: ${phone}`;
      }

      await updateProject(project.name, { 
        notes: newNotes,
        status: 'Open' // Reset status
      });
      
      toast.success("DayBook entry cleared and linked invoice deleted successfully!");
      setDeleteModal({ isOpen: false, project: null });
      await loadData();
    } catch (error) {
      toast.error(error.message || "Failed to clear entry and linked invoice.");
    } finally {
      setIsDeleting(false);
    }
  };

  const generatePDF = async (project) => {
    const nameParts = (project.project_name || '').trim().split(/\s+/);
    const jobCard = nameParts[0] || '';
    const customerName = nameParts.slice(1).join(' ') || '';
    const branchName = (project.company || '').toLowerCase().replace(/\s+/g, '');
    
    // Resolve Sale Invoice Number (from enriched Frappe data, notes, or live fetch)
    const enrichedInvoices = enrichedData[project.name]?.invoiceNames || [];
    let saleInvoiceNo = enrichedInvoices[0] ||
                        extractNote(project.notes, 'Sale Invoice Number') ||
                        extractNote(project.notes, 'Sale Invoice') ||
                        extractNote(project.notes, 'Sales Invoice') ||
                        extractNote(project.notes, 'Invoice Number') ||
                        extractNote(project.notes, 'Invoice No') ||
                        extractNote(project.notes, 'Invoice') ||
                        project.custom_sales_invoice ||
                        '';

    if (!saleInvoiceNo && project.name) {
      try {
        const linked = await getLinkedSalesInvoices(project.name);
        if (linked && linked.length > 0) {
          saleInvoiceNo = linked[0].name || '';
        }
      } catch (err) {
        console.warn('Could not fetch linked sales invoice for PDF:', err);
      }
    }
    
    let phoneNoTop = '';
    let addressTop = '';
    let addressBottom = '';
    const email = 'inexcarekochi@gmail.com';

    if (branchName.includes('thodupuzha')) {
      phoneNoTop = '9633311255';
      addressTop = 'Oppo Jyothi super bazar, Near tee cee restaurant, Thodupuzha, 685588';
      addressBottom = 'Oppo Jyothi super bazar, Near tee cee restaurant, Thodupuzha, 685588';
    } else if (branchName.includes('kaloor')) {
      phoneNoTop = '9993335197';
      addressTop = 'iNex Metro pillar-585, near Lenin Center, Kaloor, Kochi, Kerala 682017';
      addressBottom = 'Metro Pillar-585, Kaloor, Kochi, Kerala 682017';
    } else if (branchName.includes('perumbavoor')) {
      phoneNoTop = '9993335196';
      addressTop = 'Oppo Crysta Hyper market, Am road, Perumbavoor ,683542';
      addressBottom = 'Oppo crysta Hyper market, Am road, Perumbavoor ,683542';
    } else {
      // Default
      phoneNoTop = '9993335197';
      addressTop = 'Premium Service Center';
      addressBottom = 'Premium Service Center';
    }

    const doc = new jsPDF();
    
    const img = new Image();
    img.src = '/INEX final logo-04.png';
    
    const drawContent = () => {
      // HEADER
      // Mobile No Block (Top Right)
      doc.setFillColor(0, 0, 0);
      doc.rect(130, 10, 70, 25, 'F');
      
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text("MOBILE NO.", 165, 18, { align: 'center' });
      doc.setFontSize(14);
      doc.text(String(phoneNoTop || ''), 165, 26, { align: 'center' });

      // Address Top
      doc.setTextColor(0, 0, 0);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.text("P R E M I U M   S E R V I C E   C E N T E R", 14, 30);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.text(String(addressTop || ''), 14, 35);
      
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.5);
      doc.line(14, 38, 196, 38);

      // INVOICE Header
      doc.setFillColor(29, 62, 137); // Dark Blue
      doc.rect(60, 45, 90, 15, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(18);
      doc.setFont("helvetica", "bold");
      doc.text("INVOICE", 105, 55, { align: 'center' });

      // Get Payment Type
      const cashAmt = parseFloat(extractNote(project.notes, 'Cash')) || 0;
      const bankAmt = parseFloat(extractNote(project.notes, 'Bank')) || 0;
      const creditAmt = parseFloat(extractNote(project.notes, 'Credit')) || 0;
      let paymentTypeArr = [];
      if (cashAmt > 0) paymentTypeArr.push('Cash');
      if (bankAmt > 0) paymentTypeArr.push('Bank');
      if (creditAmt > 0) paymentTypeArr.push('Credit');
      const paymentTypeStr = paymentTypeArr.join(', ') || 'N/A';

      // Customer Info Box
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.3);
      doc.rect(14, 70, 182, 24); // Outer box
      doc.line(14, 78, 196, 78); // Horizontal separator 1
      doc.line(14, 86, 196, 86); // Horizontal separator 2
      doc.line(100, 70, 100, 94); // Vertical separator

      doc.setTextColor(0, 0, 0);
      doc.setFontSize(9);
      const rawDate = project.expected_start_date || extractNote(project.notes, 'Date') || project.creation;
      let dateString = '';
      if (rawDate) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
          const [y, m, d] = rawDate.split('-');
          dateString = `${d}/${m}/${y}`;
        } else {
          const dateObj = new Date(rawDate);
          dateString = isNaN(dateObj) ? '' : `${String(dateObj.getDate()).padStart(2, '0')}/${String(dateObj.getMonth() + 1).padStart(2, '0')}/${dateObj.getFullYear()}`;
        }
      }
      if (!dateString) dateString = new Date().toLocaleDateString();
      const customerPhone = project.custom_phone || extractNote(project.notes, 'Phone') || '-';
      const warranty = extractNote(project.notes, 'Warranty') || '-';
      
      doc.setFont("helvetica", "bold");
      doc.text("Date :", 18, 75.5);
      doc.setFont("helvetica", "normal");
      doc.text(String(dateString || ''), 45, 75.5);

      doc.setFont("helvetica", "bold");
      doc.text("Customer Name :", 104, 75.5);
      doc.setFont("helvetica", "normal");
      doc.text(String(customerName || ''), 135, 75.5);

      doc.setFont("helvetica", "bold");
      doc.text("Warranty :", 18, 83.5);
      doc.setFont("helvetica", "normal");
      doc.text(String(warranty || ''), 45, 83.5);

      doc.setFont("helvetica", "bold");
      doc.text("Customer Phone :", 104, 83.5);
      doc.setFont("helvetica", "normal");
      doc.text(String(customerPhone || ''), 135, 83.5);

      doc.setFont("helvetica", "bold");
      doc.text("Payment Type :", 18, 91.5);
      doc.setFont("helvetica", "normal");
      doc.text(String(paymentTypeStr || ''), 45, 91.5);

      // Sale invoice number under Customer Phone
      const invoiceLabel = "Sale invoice number :";
      doc.setFont("helvetica", "bold");
      doc.text(invoiceLabel, 104, 91.5);
      const invoiceValX = 104 + doc.getTextWidth(invoiceLabel) + 2.5;
      doc.setFont("helvetica", "normal");
      doc.text(String(saleInvoiceNo || '-'), invoiceValX, 91.5, { maxWidth: 194 - invoiceValX });

      // Items Table
      const tableStartY = 103;
      
      doc.setFillColor(29, 62, 137); // Dark Blue Header
      doc.rect(14, tableStartY, 182, 10, 'F');
      
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.text("MODEL", 42, tableStartY + 6.5, { align: 'center' });
      doc.text("IMEI NO", 92, tableStartY + 6.5, { align: 'center' });
      doc.text("CONSUMPTION", 135, tableStartY + 6.5, { align: 'center' });
      doc.text("AMOUNT", 175, tableStartY + 6.5, { align: 'center' });

      doc.setTextColor(0, 0, 0);
      doc.setFont("helvetica", "normal");
      
      const consumption = extractNote(project.notes, 'Consumption') || '-';
      const model = project.custom_model_name || '-';
      const imei = project.custom_imei_number || '-';
      const profitStr = extractNote(project.notes, 'Profit');
      const costStr = extractNote(project.notes, 'Cost');
      let amountNum = 0;
      if (profitStr || costStr) {
        amountNum = (parseFloat(profitStr) || 0) + (parseFloat(costStr) || 0);
      } else {
        amountNum = project.total_billed_amount || 0;
      }
      const amount = String(amountNum);

      const rowHeight = 12;
      for (let i = 0; i < 4; i++) {
        const y = tableStartY + 10 + (i * rowHeight);
        doc.setDrawColor(0, 0, 0);
        doc.rect(14, y, 182, rowHeight);
        // Vertical lines
        doc.line(70, y, 70, y + rowHeight);
        doc.line(115, y, 115, y + rowHeight);
        doc.line(155, y, 155, y + rowHeight);
        
        if (i === 0) {
          doc.text(String(model || ''), 42, y + 7, { align: 'center' });
          doc.text(String(imei || ''), 92, y + 7, { align: 'center' });
          doc.text(String(consumption || '-'), 135, y + 7, { align: 'center' });
          doc.text(String(amount || ''), 175, y + 7, { align: 'center' });
        }
      }

      // TOTAL PAID row
      const totalY = tableStartY + 10 + (4 * rowHeight);
      doc.setFillColor(0, 0, 0);
      doc.rect(14, totalY, 141, 12, 'F');
      doc.setFillColor(29, 62, 137);
      doc.rect(155, totalY, 41, 12, 'F');
      
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.text("TOTAL PAID", 18, totalY + 8);
      
      doc.text(String(amount || ''), 175, totalY + 8, { align: 'center' });

      // CUSTOMER DECLARATION
      const decY = totalY + 20;
      doc.setDrawColor(29, 62, 137);
      doc.setLineWidth(0.3);
      doc.rect(14, decY, 182, 45);

      doc.setTextColor(29, 62, 137);
      doc.setFont("helvetica", "bold");
      doc.text("CUSTOMER DECLARATION", 18, decY + 8);

      doc.setTextColor(0, 0, 0);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);

      // Draw bullets
      doc.setFillColor(0, 0, 0);
      doc.circle(18.5, decY + 12.5, 0.7, 'F');
      doc.circle(18.5, decY + 23.5, 0.7, 'F');
      doc.circle(18.5, decY + 29.5, 0.7, 'F');
      doc.circle(18.5, decY + 37.5, 0.7, 'F');

      const decText1 = "Combo (Display, Touch, Screen) replacement, battery replacement, software installation, water damage repair, motherboard repairs,\nand other repair work may sometimes result in issues such as device becoming dead, data loss, camera malfunction, Bluetooth, Wi-Fi,\ncharging, speaker, microphone, etc. not functioning properly due to various technical reasons.";
      doc.text(decText1, 22, decY + 14);

      doc.text("I understand this and am handing over my device for repair at my own responsibility.", 22, decY + 25);
      
      const decText2 = "If, after the repair, the device develops any of the above-mentioned issues within 30 days, I understand that the service center's\nresponsibility is limited only to repairing the reported complaint.";
      doc.text(decText2, 22, decY + 31);

      doc.text("I also agree that if any other faults occur, I will not hold the service center responsible.", 22, decY + 39);

      // Checkbox
      doc.setDrawColor(29, 62, 137);
      doc.setLineWidth(0.3);
      doc.rect(21.5, decY + 41.5, 3, 3);
      
      // Draw checkmark using lines (handles lack of ✓ in default font)
      doc.line(22, decY + 43, 22.8, decY + 44);
      doc.line(22.8, decY + 44, 24.5, decY + 41.5);
      
      doc.setTextColor(0, 0, 0);
      doc.setFont("helvetica", "bold");
      doc.text("I have read and understood the above terms and conditions and agree to them.", 26, decY + 44);

      // Footers (Under Customer Declaration)
      const footerY = decY + 55;
      
      doc.setFillColor(0, 0, 0);
      doc.rect(14, footerY, 182, 15, 'F');
      
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      // Draw email envelope icon
      doc.setDrawColor(255, 255, 255);
      doc.setLineWidth(0.3);
      doc.rect(18, footerY + 5.5, 4, 3);
      doc.line(18, footerY + 5.5, 20, footerY + 7);
      doc.line(22, footerY + 5.5, 20, footerY + 7);

      // Add email text
      doc.text(email, 24, footerY + 8);
      
      // Right align the address
      doc.text(String(addressBottom || ''), 196 - 4, footerY + 8, { align: 'right' });

      doc.setFillColor(29, 62, 137);
      doc.rect(14, footerY + 15, 182, 10, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("iNex - Premium Service Center", 105, footerY + 22, { align: 'center' });

      doc.save(`INEX_Invoice_${jobCard}.pdf`);
      setOpenMenuId(null);
    };

    img.onload = () => {
      doc.addImage(img, 'PNG', 14, 10, 45, 15, undefined, 'FAST');
      drawContent();
    };
    img.onerror = () => {
      drawContent();
    };
  };


  const handleClear = () => {
    setFormData({
      date: getTodayDate(),
      customer_name: '', job_card: '', model_name: '',
      consumption: '', warranty: '', cash: '', bank: '', credit: '',
      cost: '', profit: '', branch: '', create_additional_invoice: false
    });
    setEditProjectId(null);
  };

  const handleInputChange = (field, value) => {
    setFormData(prev => {
      const nextData = { ...prev, [field]: value };

      if (['cash', 'bank', 'credit', 'cost'].includes(field)) {
        const cash = parseFloat(nextData.cash) || 0;
        const bank = parseFloat(nextData.bank) || 0;
        const credit = parseFloat(nextData.credit) || 0;
        const cost = parseFloat(nextData.cost) || 0;
        
        const total = cash + bank + credit;
        if (total > 0 || cost > 0) {
          nextData.profit = String(total - cost);
        }
      }

      return nextData;
    });
    
    // Auto-fill logic when typing Code
    if (field === 'job_card' && value.trim().length > 0) {
      const match = projects.find(p => {
        const code = (p.project_name || '').trim().split(/\s+/)[0];
        return code.toLowerCase() === value.trim().toLowerCase();
      });

      if (match) {
        const nameParts = (match.project_name || '').trim().split(/\s+/);
        const name = nameParts.slice(1).join(' ') || '';
        
        setFormData(prev => ({
          ...prev,
          customer_name: name || '',
          model_name: match.custom_model_name || ''
        }));
        
        // This makes sure we update the existing job card instead of creating a duplicate!
        setEditProjectId(match.name);
      } else {
        setFormData(prev => ({
          ...prev,
          customer_name: '',
          model_name: ''
        }));
        setEditProjectId(null);
      }
    }
  };

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', flexWrap: 'wrap', gap: '1rem' }}>
        <h1>Day Book</h1>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <button className="btn" style={{ background: 'rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: '0.4rem' }} onClick={loadData}>
            <RefreshCw size={16} /> Refresh
          </button>
          {!isAdding && (
            <button className="btn btn-primary" onClick={() => {
              setFormData({
                date: getTodayDate(),
                customer_name: '', job_card: '', model_name: '',
                consumption: '', warranty: '', cash: '', bank: '', credit: '',
                cost: '', profit: '', branch: user?.role === 'admin' ? '' : (user?.name || ''),
                create_additional_invoice: false
              });
              setEditProjectId(null);
              setIsAdding(true);
            }}>
              <Plus size={18} /> New Entry
            </button>
          )}
        </div>
      </div>

      {isAdding && (
        <div className="glass-card" style={{ marginBottom: '2rem', animation: 'fadeIn 0.3s ease-out' }}>
          <h3 style={{ marginBottom: '1.5rem' }}>{editProjectId ? 'Edit Day Book Entry' : 'New Day Book Entry'}</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
            <div className="input-group">
              <label>Date</label>
              <input 
                type="date" 
                className="input-field" 
                value={formData.date || ''} 
                onChange={e => handleInputChange('date', e.target.value)} 
                required 
              />
            </div>
            {user?.role === 'admin' && (
              <div className="input-group">
                <label>Branch</label>
                <select 
                  className="input-field" 
                  value={formData.branch} 
                  onChange={e => handleInputChange('branch', e.target.value)}
                  required
                >
                  <option value="">Select Branch</option>
                  {Array.from(new Set(['INEX Thodupuzha', 'INEX Kaloor', 'INEX Perumbavoor', ...projects.map(p => p.company)])).filter(Boolean).map((branch, i) => (
                    <option key={i} value={branch}>{branch}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="input-group">
              <label>Job Card</label>
              <input type="text" className="input-field" value={formData.job_card} onChange={e => handleInputChange('job_card', e.target.value)} required />
            </div>
            <div className="input-group">
              <label>Customer Name</label>
              <input type="text" className="input-field" value={formData.customer_name} onChange={e => handleInputChange('customer_name', e.target.value)} required />
            </div>
            <div className="input-group">
              <label>Model Name</label>
              <input type="text" className="input-field" value={formData.model_name} onChange={e => handleInputChange('model_name', e.target.value)} />
            </div>
            <div className="input-group">
              <label>Consumption</label>
              <input type="text" className="input-field" value={formData.consumption} onChange={e => handleInputChange('consumption', e.target.value)} />
            </div>
            <div className="input-group">
              <label>Warranty</label>
              <input type="text" className="input-field" value={formData.warranty} onChange={e => handleInputChange('warranty', e.target.value)} />
            </div>
            <div className="input-group">
              <label>Cash</label>
              <input type="text" className="input-field" value={formData.cash} onChange={e => handleInputChange('cash', e.target.value)} />
            </div>
            <div className="input-group">
              <label>Bank</label>
              <input type="text" className="input-field" value={formData.bank} onChange={e => handleInputChange('bank', e.target.value)} />
            </div>
            <div className="input-group">
              <label>Credit</label>
              <input type="text" className="input-field" value={formData.credit} onChange={e => handleInputChange('credit', e.target.value)} />
            </div>
            <div className="input-group">
              <label>Cost</label>
              <input type="text" className="input-field" value={formData.cost} onChange={e => handleInputChange('cost', e.target.value)} />
            </div>
            <div className="input-group">
              <label>Profit</label>
              <input type="text" className="input-field" value={formData.profit} onChange={e => handleInputChange('profit', e.target.value)} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem', alignItems: 'center' }}>
            <button className="btn btn-primary" onClick={handleSave} disabled={isSaving}>
              <Save size={18} /> {isSaving ? 'Saving...' : (editProjectId ? 'Update Entry' : 'Save to Frappe')}
            </button>
            {editProjectId && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.9rem', color: 'var(--primary-color)', fontWeight: 500 }}>
                <input 
                  type="checkbox" 
                  checked={formData.create_additional_invoice || false}
                  onChange={e => handleInputChange('create_additional_invoice', e.target.checked)}
                  style={{ width: '16px', height: '16px', accentColor: 'var(--primary-color)' }}
                />
                Create Additional Sales Invoice
              </label>
            )}
            <button className="btn" style={{ background: 'rgba(0,0,0,0.05)' }} onClick={() => { setIsAdding(false); setEditProjectId(null); handleClear(); }}>
              <X size={18} /> Cancel
            </button>
            <button className="btn" style={{ background: 'rgba(255, 107, 107, 0.1)', color: '#ff6b6b' }} onClick={handleClear}>
              Clear All
            </button>
          </div>
        </div>
      )}

      <div className="table-container">
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', padding: '1rem', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
          {user?.role === 'admin' && (
            <select 
              className="input-field" 
              style={{ width: 'auto', minWidth: '150px' }}
              value={filterBranch}
              onChange={e => setFilterBranch(e.target.value)}
            >
              <option value="All">All Branches</option>
              {Array.from(new Set(['INEX Thodupuzha', 'INEX Kaloor', 'INEX Perumbavoor', ...projects.map(p => p.company)])).filter(Boolean).map((branch, i) => (
                <option key={i} value={branch}>{branch}</option>
              ))}
            </select>
          )}
          <input 
            type="text" 
            className="input-field" 
            placeholder="Search by Code, Name, Model, Tech, Receiver..." 
            style={{ width: '100%', maxWidth: '380px' }}
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </div>
        {loading ? (
          <div style={{ padding: '2rem', textAlign: 'center' }}>Loading live data from Frappe...</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>DATE</th>
                <th>SL. NO</th>
                <th style={{ minWidth: '150px', maxWidth: '220px', whiteSpace: 'normal' }}>CUSTOMER NAME</th>
                <th>JOB CARD</th>
                <th style={{ minWidth: '120px', maxWidth: '180px', whiteSpace: 'normal' }}>MODEL.NAME</th>
                <th style={{ minWidth: '200px', maxWidth: '280px', whiteSpace: 'normal' }}>CONSUMPTION</th>
                <th>WARRANTY</th>
                <th>CASH</th>
                <th>BANK</th>
                <th>CREDIT</th>
                <th>COST</th>
                <th>PROFIT</th>
                <th style={{ width: '50px', textAlign: 'center' }}>ACT.</th>
              </tr>
            </thead>
            <tbody>
              {sortedProjects.map((p, i) => {
                // Parse project_name (e.g. "104691 Shamzad") into Code and Name
                // using trim and regex to handle accidental double spaces or leading spaces from Frappe
                const nameParts = (p.project_name || '').trim().split(/\s+/);
                const code = nameParts[0] || '';
                const name = nameParts.slice(1).join(' ') || '';
                
                // Format Date from expected_start_date, notes Date, or Frappe creation field
                const rawDate = p.expected_start_date || extractNote(p.notes, 'Date') || p.creation;
                let dateString = '-';
                if (rawDate) {
                  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
                    const [y, m, d] = rawDate.split('-');
                    dateString = `${d}/${m}/${y}`;
                  } else {
                    const dateObj = new Date(rawDate);
                    dateString = isNaN(dateObj) ? '' : `${String(dateObj.getDate()).padStart(2, '0')}/${String(dateObj.getMonth() + 1).padStart(2, '0')}/${dateObj.getFullYear()}`;
                  }
                }
                
                // Get enriched Frappe data (Sales Invoice + Payment Entry)
                const ed = enrichedData[p.name];
                
                // Prefer enriched data, fall back to notes
                // For consumption, show "Loading..." if we are planning to fetch it but haven't yet
                const isMissingConsumption = ed?.hasInvoiceData && ed?.invoiceNames?.length > 0 && ed.consumption === undefined && !extractNote(p.notes, 'Consumption');
                const consumption = ed?.consumption !== undefined ? ed.consumption : (extractNote(p.notes, 'Consumption') || (isMissingConsumption ? 'Loading...' : '-'));
                
                const warranty = extractNote(p.notes, 'Warranty') || '-';
                const cash = ed?.cash ? String(ed.cash) : (extractNote(p.notes, 'Cash') || '-');
                const bank = ed?.bank ? String(ed.bank) : (extractNote(p.notes, 'Bank') || '-');
                const credit = ed?.credit ? String(ed.credit) : (extractNote(p.notes, 'Credit') || '-');
                const cost = extractNote(p.notes, 'Cost') || (p.total_costing_amount ? String(p.total_costing_amount) : '-');
                const profit = ed?.profit ? String(ed.profit) : (extractNote(p.notes, 'Profit') || (p.total_billed_amount ? String(p.total_billed_amount) : '-'));

                return (
                  <tr key={p.name || i}>
                    <td>{dateString}</td>
                    <td style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{p.name || '-'}</td>
                    <td style={{ fontWeight: 600, maxWidth: '220px', whiteSpace: 'normal', wordBreak: 'break-word' }}>{name}</td>
                    <td>{code}</td>
                    <td style={{ maxWidth: '180px', whiteSpace: 'normal', wordBreak: 'break-word' }}>{p.custom_model_name || '-'}</td>
                    <td style={{ 
                      maxWidth: '280px', 
                      minWidth: '200px', 
                      whiteSpace: 'normal', 
                      verticalAlign: 'middle',
                      paddingTop: '0.6rem',
                      paddingBottom: '0.6rem'
                    }}>
                      <div 
                        style={{
                          maxWidth: '280px',
                          whiteSpace: 'normal',
                          wordBreak: 'break-word',
                          lineHeight: '1.35',
                          fontSize: '0.85rem',
                          display: '-webkit-box',
                          WebkitLineClamp: expandedConsumption[p.name] ? 'unset' : 3,
                          WebkitBoxOrient: 'vertical',
                          overflow: expandedConsumption[p.name] ? 'visible' : 'hidden',
                          textOverflow: 'ellipsis',
                          cursor: typeof consumption === 'string' && consumption.length > 40 ? 'pointer' : 'default'
                        }}
                        title={typeof consumption === 'string' ? `${consumption}\n(Click to expand/collapse)` : undefined}
                        onClick={() => {
                          if (typeof consumption === 'string' && consumption.length > 40) {
                            setExpandedConsumption(prev => ({ ...prev, [p.name]: !prev[p.name] }));
                          }
                        }}
                      >
                        {consumption}
                      </div>
                      {typeof consumption === 'string' && consumption.length > 55 && (
                        <div 
                          onClick={() => setExpandedConsumption(prev => ({ ...prev, [p.name]: !prev[p.name] }))}
                          style={{
                            fontSize: '0.72rem',
                            color: 'var(--primary-color)',
                            fontWeight: 600,
                            cursor: 'pointer',
                            marginTop: '2px',
                            userSelect: 'none'
                          }}
                        >
                          {expandedConsumption[p.name] ? '▲ Show less' : '▼ Show more'}
                        </div>
                      )}
                    </td>
                    <td>{warranty}</td>
                    <td>{cash}</td>
                    <td>{bank}</td>
                    <td>{credit}</td>
                    <td>{cost}</td>
                    <td style={{ color: 'var(--primary-color)', fontWeight: 600 }}>{profit}</td>
                    <td style={{ position: 'relative' }}>
                      <button 
                        className="btn-icon" 
                        onClick={() => setOpenMenuId(openMenuId === p.name ? null : p.name)}
                        style={{ padding: '0.25rem', background: 'transparent' }}
                      >
                        <MoreVertical size={16} />
                      </button>
                      {openMenuId === p.name && (
                        <div 
                          ref={menuRef}
                          className="dropdown-menu" 
                          style={{
                            position: 'absolute',
                            right: '30px',
                            top: '10px',
                            background: 'white',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                            borderRadius: '8px',
                            zIndex: 100,
                            minWidth: '140px',
                            overflow: 'hidden'
                          }}
                        >
                          <button 
                            onClick={() => handleEdit(p)}
                            style={{ width: '100%', padding: '0.75rem 1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'transparent', border: 'none', cursor: 'pointer', borderBottom: '1px solid #f1f3f5', fontSize: '0.85rem' }}
                          >
                            <Edit size={14} /> Edit
                          </button>
                          <button 
                            onClick={() => generatePDF(p)}
                            style={{ width: '100%', padding: '0.75rem 1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'transparent', border: 'none', cursor: 'pointer', borderBottom: '1px solid #f1f3f5', fontSize: '0.85rem' }}
                          >
                            <Download size={14} /> Download Invoice
                          </button>
                          <button 
                            onClick={() => handleDelete(p)}
                            style={{ width: '100%', padding: '0.75rem 1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '0.85rem', color: '#ff6b6b' }}
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredProjects.length === 0 && (
                <tr>
                  <td colSpan="11" style={{ textAlign: 'center', padding: '2rem' }}>No records found matching your search.</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
      
      {/* Delete Confirmation Modal */}
      {deleteModal.isOpen && deleteModal.project && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, 
          backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          backdropFilter: 'blur(2px)'
        }}>
          <div className="glass-card" style={{ maxWidth: '400px', width: '90%', animation: 'fadeIn 0.2s ease-out', padding: '1.5rem' }}>
            <h3 style={{ color: '#ff6b6b', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Trash2 size={20} /> Confirm Deletion
            </h3>
            <p style={{ marginBottom: '1rem', color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: '1.4' }}>
              Are you sure you want to permanently delete this entry? This action will also delete the linked Sales Invoice and cannot be undone.
            </p>
            
            {(() => {
              const p = deleteModal.project;
              const nameParts = (p.project_name || '').trim().split(/\s+/);
              const code = nameParts[0] || '';
              const name = nameParts.slice(1).join(' ') || '';
              return (
                <div style={{ background: 'rgba(0,0,0,0.02)', padding: '1rem', borderRadius: '8px', marginBottom: '1.5rem', fontSize: '0.9rem', border: '1px solid rgba(0,0,0,0.05)' }}>
                  <div style={{ marginBottom: '0.5rem' }}><strong>Job Card:</strong> {code}</div>
                  <div style={{ marginBottom: '0.5rem' }}><strong>Customer:</strong> {name}</div>
                  <div><strong>Total Amount:</strong> Rs. {extractNote(p.notes, 'Profit') || p.total_billed_amount || '0'}</div>
                </div>
              )
            })()}

            <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
              <button 
                className="btn" 
                style={{ background: 'rgba(0,0,0,0.05)', color: 'var(--text-color)' }}
                onClick={() => setDeleteModal({ isOpen: false, project: null })}
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button 
                className="btn btn-primary" 
                style={{ background: '#ff6b6b', color: 'white' }}
                onClick={confirmDelete}
                disabled={isDeleting}
              >
                {isDeleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DayBook;
