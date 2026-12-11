import jsPDF from 'jspdf';

/**
 * Generates and downloads the standard branded i-NEX Invoice PDF.
 * Shared across DayBook (repairs) and PhonePurchaseSale (phone billing).
 */
export const downloadInexInvoicePDF = ({
  branch = '',
  date = '',
  customerName = '',
  customerPhone = '-',
  warranty = '-',
  paymentType = 'N/A',
  saleInvoiceNo = '-',
  model = '-',
  imei = '-',
  consumption = '-',
  amount = 0,
  fileName = 'INEX_Invoice.pdf'
}) => {
  const branchName = String(branch || '').toLowerCase().replace(/\s+/g, '');

  let phoneNoTop = '9993335197';
  let addressTop = 'Premium Service Center';
  let addressBottom = 'Premium Service Center';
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
  }

  let dateString = '';
  if (date) {
    const cleanDate = String(date).split('T')[0].split(' ')[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      const [y, m, d] = cleanDate.split('-');
      dateString = `${d}/${m}/${y}`;
    } else {
      const dateObj = new Date(date);
      dateString = isNaN(dateObj)
        ? ''
        : `${String(dateObj.getDate()).padStart(2, '0')}/${String(dateObj.getMonth() + 1).padStart(2, '0')}/${dateObj.getFullYear()}`;
    }
  }
  if (!dateString) dateString = new Date().toLocaleDateString();

  const doc = new jsPDF();
  const img = new Image();
  img.src = '/INEX final logo-04.png';

  const drawContent = () => {
    // HEADER
    // Mobile No Block (Top Right)
    doc.setFillColor(0, 0, 0);
    doc.rect(130, 10, 70, 25, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('MOBILE NO.', 165, 18, { align: 'center' });
    doc.setFontSize(14);
    doc.text(String(phoneNoTop || ''), 165, 26, { align: 'center' });

    // Address Top
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('P R E M I U M   S E R V I C E   C E N T E R', 14, 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(String(addressTop || ''), 14, 35);

    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.5);
    doc.line(14, 38, 196, 38);

    // INVOICE Header
    doc.setFillColor(29, 62, 137);
    doc.rect(60, 45, 90, 15, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text('INVOICE', 105, 55, { align: 'center' });

    // Customer Info Box
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.3);
    doc.rect(14, 70, 182, 24);
    doc.line(14, 78, 196, 78);
    doc.line(14, 86, 196, 86);
    doc.line(100, 70, 100, 94);

    doc.setTextColor(0, 0, 0);
    doc.setFontSize(9);

    doc.setFont('helvetica', 'bold');
    doc.text('Date :', 18, 75.5);
    doc.setFont('helvetica', 'normal');
    doc.text(String(dateString || ''), 45, 75.5);

    doc.setFont('helvetica', 'bold');
    doc.text('Customer Name :', 104, 75.5);
    doc.setFont('helvetica', 'normal');
    doc.text(String(customerName || ''), 135, 75.5, { maxWidth: 60 });

    doc.setFont('helvetica', 'bold');
    doc.text('Warranty :', 18, 83.5);
    doc.setFont('helvetica', 'normal');
    doc.text(String(warranty || '-'), 45, 83.5);

    doc.setFont('helvetica', 'bold');
    doc.text('Customer Phone :', 104, 83.5);
    doc.setFont('helvetica', 'normal');
    doc.text(String(customerPhone || '-'), 135, 83.5);

    doc.setFont('helvetica', 'bold');
    doc.text('Payment Type :', 18, 91.5);
    doc.setFont('helvetica', 'normal');
    doc.text(String(paymentType || 'N/A'), 45, 91.5);

    const invoiceLabel = 'Sale invoice number :';
    doc.setFont('helvetica', 'bold');
    doc.text(invoiceLabel, 104, 91.5);
    const invoiceValX = 104 + doc.getTextWidth(invoiceLabel) + 2.5;
    doc.setFont('helvetica', 'normal');
    doc.text(String(saleInvoiceNo || '-'), invoiceValX, 91.5, { maxWidth: 194 - invoiceValX });

    // Items Table
    const tableStartY = 103;

    doc.setFillColor(29, 62, 137);
    doc.rect(14, tableStartY, 182, 10, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.text('MODEL', 42, tableStartY + 6.5, { align: 'center' });
    doc.text('IMEI NO', 92, tableStartY + 6.5, { align: 'center' });
    doc.text('CONSUMPTION', 135, tableStartY + 6.5, { align: 'center' });
    doc.text('AMOUNT', 175, tableStartY + 6.5, { align: 'center' });

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'normal');

    const amountStr = String(amount ?? 0);
    const rowHeight = 12;
    for (let i = 0; i < 4; i++) {
      const y = tableStartY + 10 + i * rowHeight;
      doc.setDrawColor(0, 0, 0);
      doc.rect(14, y, 182, rowHeight);
      doc.line(70, y, 70, y + rowHeight);
      doc.line(115, y, 115, y + rowHeight);
      doc.line(155, y, 155, y + rowHeight);

      if (i === 0) {
        doc.text(String(model || '-'), 42, y + 7, { align: 'center', maxWidth: 52 });
        doc.text(String(imei || '-'), 92, y + 7, { align: 'center', maxWidth: 42 });
        doc.text(String(consumption || '-'), 135, y + 7, { align: 'center', maxWidth: 38 });
        doc.text(amountStr, 175, y + 7, { align: 'center' });
      }
    }

    // TOTAL PAID row
    const totalY = tableStartY + 10 + 4 * rowHeight;
    doc.setFillColor(0, 0, 0);
    doc.rect(14, totalY, 141, 12, 'F');
    doc.setFillColor(29, 62, 137);
    doc.rect(155, totalY, 41, 12, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.text('TOTAL PAID', 18, totalY + 8);
    doc.text(amountStr, 175, totalY + 8, { align: 'center' });

    // CUSTOMER DECLARATION
    const decY = totalY + 20;
    doc.setDrawColor(29, 62, 137);
    doc.setLineWidth(0.3);
    doc.rect(14, decY, 182, 45);

    doc.setTextColor(29, 62, 137);
    doc.setFont('helvetica', 'bold');
    doc.text('CUSTOMER DECLARATION', 18, decY + 8);

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);

    doc.setFillColor(0, 0, 0);
    doc.circle(18.5, decY + 12.5, 0.7, 'F');
    doc.circle(18.5, decY + 23.5, 0.7, 'F');
    doc.circle(18.5, decY + 29.5, 0.7, 'F');
    doc.circle(18.5, decY + 37.5, 0.7, 'F');

    const decText1 =
      'Combo (Display, Touch, Screen) replacement, battery replacement, software installation, water damage repair, motherboard repairs,\nand other repair work may sometimes result in issues such as device becoming dead, data loss, camera malfunction, Bluetooth, Wi-Fi,\ncharging, speaker, microphone, etc. not functioning properly due to various technical reasons.';
    doc.text(decText1, 22, decY + 14);

    doc.text('I understand this and am handing over my device for repair at my own responsibility.', 22, decY + 25);

    const decText2 =
      "If, after the repair, the device develops any of the above-mentioned issues within 30 days, I understand that the service center's\nresponsibility is limited only to repairing the reported complaint.";
    doc.text(decText2, 22, decY + 31);

    doc.text('I also agree that if any other faults occur, I will not hold the service center responsible.', 22, decY + 39);

    doc.setDrawColor(29, 62, 137);
    doc.setLineWidth(0.3);
    doc.rect(21.5, decY + 41.5, 3, 3);
    doc.line(22, decY + 43, 22.8, decY + 44);
    doc.line(22.8, decY + 44, 24.5, decY + 41.5);

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.text('I have read and understood the above terms and conditions and agree to them.', 26, decY + 44);

    // Footers
    const footerY = decY + 55;

    doc.setFillColor(0, 0, 0);
    doc.rect(14, footerY, 182, 15, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.3);
    doc.rect(18, footerY + 5.5, 4, 3);
    doc.line(18, footerY + 5.5, 20, footerY + 7);
    doc.line(22, footerY + 5.5, 20, footerY + 7);

    doc.text(email, 24, footerY + 8);
    doc.text(String(addressBottom || ''), 196 - 4, footerY + 8, { align: 'right' });

    doc.setFillColor(29, 62, 137);
    doc.rect(14, footerY + 15, 182, 10, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('iNex - Premium Service Center', 105, footerY + 22, { align: 'center' });

    doc.save(fileName);
  };

  img.onload = () => {
    doc.addImage(img, 'PNG', 14, 10, 45, 15, undefined, 'FAST');
    drawContent();
  };
  img.onerror = () => {
    drawContent();
  };
};
