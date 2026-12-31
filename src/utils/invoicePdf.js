import { jsPDF } from 'jspdf';

// Standard Code 128 (Set B) bar width patterns for ASCII 32..126 + Start B (104) + Stop (106)
const CODE128_PATTERNS = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112'
];

const drawCode128Barcode = (doc, text, x, y, targetWidth, height) => {
  const clean = String(text || 'INEX').replace(/[^\x20-\x7E]/g, '') || 'INEX';
  const codes = [104]; // Start B
  let checksum = 104;
  for (let i = 0; i < clean.length; i++) {
    const val = clean.charCodeAt(i) - 32;
    if (val >= 0 && val <= 94) {
      codes.push(val);
      checksum += val * (i + 1);
    }
  }
  codes.push(checksum % 103);
  codes.push(106); // Stop

  const patternStr = codes.map((c) => CODE128_PATTERNS[c]).join('');
  let totalModules = 0;
  for (let i = 0; i < patternStr.length; i++) {
    totalModules += parseInt(patternStr[i], 10);
  }

  const moduleWidth = Math.min(0.42, targetWidth / totalModules);
  const actualWidth = totalModules * moduleWidth;
  let curX = x;

  doc.setFillColor(17, 24, 39);
  for (let i = 0; i < patternStr.length; i++) {
    const w = parseInt(patternStr[i], 10) * moduleWidth;
    if (i % 2 === 0) {
      doc.rect(curX, y, w, height, 'F');
    }
    curX += w;
  }
  return actualWidth;
};

// Crisp vector Indian Rupee symbol (since jsPDF's built-in Helvetica lacks U+20B9)
const drawRupeeGlyph = (doc, x, baselineY, fontSizePt, color = [17, 24, 39]) => {
  const capH = fontSizePt * 0.255;
  const w = capH * 0.68;
  const topY = baselineY - capH;
  const midY = topY + capH * 0.28;
  const loopY = topY + capH * 0.56;

  doc.setDrawColor(color[0], color[1], color[2]);
  doc.setLineWidth(Math.max(0.22, fontSizePt * 0.025));
  doc.setLineCap('round');
  doc.setLineJoin('round');

  // Top & middle horizontal bars
  doc.line(x, topY, x + w, topY);
  doc.line(x, midY, x + w, midY);

  // Curved bowl + bottom diagonal tail
  doc.lines(
    [
      [w * 0.42, 0],
      [w * 0.34, 0, w * 0.34, loopY - topY, 0, loopY - topY],
      [-w * 0.72, 0],
      [w * 0.66, baselineY - loopY]
    ],
    x,
    topY,
    [1, 1],
    'S',
    false
  );
};

const formatDateDMYWord = (rawDate) => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!rawDate) {
    const now = new Date();
    return `${String(now.getDate()).padStart(2, '0')} ${months[now.getMonth()]} ${now.getFullYear()}`;
  }
  const cleanDate = String(rawDate).split('T')[0].split(' ')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    const [y, m, d] = cleanDate.split('-');
    const mIdx = parseInt(m, 10) - 1;
    return `${d.padStart(2, '0')} ${months[mIdx] || m} ${y}`;
  }
  const dateObj = new Date(rawDate);
  if (isNaN(dateObj)) return String(rawDate);
  return `${String(dateObj.getDate()).padStart(2, '0')} ${months[dateObj.getMonth()]} ${dateObj.getFullYear()}`;
};

const formatAmountIN = (val) => {
  const num = parseFloat(String(val ?? 0).replace(/,/g, '')) || 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
};

const sanitizeText = (val, fallback = '-') => {
  const str = String(val ?? '').replace(/[^\x20-\x7E]/g, '').trim();
  return str || fallback;
};

/**
 * Generates and downloads the clean modern iNex Care Tax Invoice PDF.
 * Shared across DayBook, PhonePurchaseSale, and INEXAccessories.
 */
export const downloadInexInvoicePDF = ({
  branch = '',
  date = '',
  customerName = '',
  customerPhone = '-',
  customerAddress = '-',
  warranty = '-',
  paymentType = 'N/A',
  saleInvoiceNo = '-',
  serviceOrder = '-',
  model = '-',
  imei = '-',
  consumption = '-',
  amount = 0,
  gstin = '',
  fileName = 'INEX_Invoice.pdf'
}) => {
  const branchName = String(branch || '').toLowerCase().replace(/\s+/g, '');

  let phoneNoTop = '9993335197';
  let addressLine1 = 'Premium Service Center';
  let addressLine2 = '';
  const email = 'inexkochi@gmail.com';

  if (branchName.includes('thodupuzha')) {
    phoneNoTop = '9633311255';
    addressLine1 = 'Oppo Jyothi Super Bazar, Near Tee Cee Restaurant,';
    addressLine2 = 'Thodupuzha, Kerala - 685588';
  } else if (branchName.includes('kaloor')) {
    phoneNoTop = '9993335197';
    addressLine1 = 'Metro Pillar 585, Near Lenin Center,';
    addressLine2 = 'Kaloor, Kochi, Kerala - 682017';
  } else if (branchName.includes('perumbavoor')) {
    phoneNoTop = '9993335196';
    addressLine1 = 'Oppo Crysta Hyper Market, AM Road,';
    addressLine2 = 'Perumbavoor, Kerala - 683542';
  }

  const dateString = formatDateDMYWord(date);
  const subtotalStr = formatAmountIN(amount);
  const zeroStr = '0.00';

  const doc = new jsPDF();
  const img = new Image();
  img.src = '/INEX final logo-04.png';

  const drawContent = (hasLogo = false) => {
    const leftMargin = 14;
    const rightMargin = 196;
    const pageWidth = rightMargin - leftMargin; // 182mm

    // --- 1. TOP HEADER ---
    if (!hasLogo) {
      doc.setTextColor(17, 24, 39);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(22);
      doc.text('i-NEX', leftMargin, 24);
    }

    // Right side: iNex Care store address & contact
    let rightY = 16;
    doc.setTextColor(17, 24, 39);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('iNex Care', 120, rightY);

    rightY += 4.8;
    doc.setTextColor(75, 85, 99);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.text(addressLine1, 120, rightY);
    if (addressLine2) {
      rightY += 4.1;
      doc.text(addressLine2, 120, rightY);
    }
    rightY += 4.1;
    doc.text(`+91 ${phoneNoTop} | ${email}`, 120, rightY);

    if (gstin) {
      rightY += 4.1;
      doc.text(`GSTIN: ${sanitizeText(gstin, '')}`, 120, rightY);
    }

    const headerLineY = Math.max(37, rightY + 5);
    doc.setDrawColor(107, 114, 128);
    doc.setLineWidth(0.35);
    doc.line(leftMargin, headerLineY, rightMargin, headerLineY);

    // --- 2. INVOICE TITLE & META ---
    const titleY = headerLineY + 12;
    doc.setTextColor(17, 24, 39);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text('Invoice', leftMargin, titleY);

    // Left: Customer Details
    let custY = titleY + 11;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(17, 24, 39);
    doc.text('Customer Details', leftMargin, custY);

    const drawKeyVal = (label, value, xLabel, xColon, xVal, y, maxValW) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      doc.setTextColor(75, 85, 99);
      doc.text(label, xLabel, y);
      doc.text(':', xColon, y);
      doc.setTextColor(17, 24, 39);
      const lines = doc.splitTextToSize(sanitizeText(value), maxValW);
      doc.text(lines, xVal, y);
      return lines.length * 4.4;
    };

    custY += 6;
    custY += drawKeyVal('Name', customerName, leftMargin, 31, 34.5, custY, 80) + 0.8;
    custY += drawKeyVal('Phone', customerPhone, leftMargin, 31, 34.5, custY, 80) + 0.8;
    custY += drawKeyVal('Address', customerAddress, leftMargin, 31, 34.5, custY, 80) + 0.8;

    // Right: Invoice Metadata (starts aligned near Tax Invoice)
    let metaY = titleY - 3;
    const metaRows = [
      ['Invoice No.', saleInvoiceNo || '-'],
      ['Invoice Date', dateString],
      ['Service Order', serviceOrder || '-'],
      ['Payment Mode', paymentType || 'N/A']
    ];
    if (warranty && warranty !== '-') {
      metaRows.push(['Warranty', warranty]);
    }
    for (const [lbl, val] of metaRows) {
      metaY += drawKeyVal(lbl, val, 120, 145.5, 149, metaY, 47) + 1.1;
    }

    // --- 3. ITEMS TABLE ---
    const tableY = Math.max(custY, metaY) + 6;
    const headerH = 9;

    doc.setFillColor(241, 243, 245);
    doc.roundedRect(leftMargin, tableY, pageWidth, headerH, 1.5, 1.5, 'F');

    doc.setTextColor(17, 24, 39);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const colTextY = tableY + 5.8;

    doc.text('Sl. No.', 22, colTextY, { align: 'center' });
    doc.text('Product / Service', 35, colTextY);
    doc.text('Serial / IMEI', 90, colTextY);
    doc.text('Details', 130, colTextY);

    // Draw "Amount (₹)" cleanly right-aligned
    const closeParenW = doc.getTextWidth(')');
    const rupeeW = 1.65;
    const openLabel = 'Amount (';
    const openLabelW = doc.getTextWidth(openLabel);
    const amountHeaderRight = rightMargin - 4;
    doc.text(')', amountHeaderRight, colTextY, { align: 'right' });
    drawRupeeGlyph(doc, amountHeaderRight - closeParenW - rupeeW - 0.15, colTextY, 9, [17, 24, 39]);
    doc.text(openLabel, amountHeaderRight - closeParenW - rupeeW - openLabelW - 0.55, colTextY);

    // Row content
    const rowTopY = tableY + headerH + 5.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(31, 41, 55);

    const modelLines = doc.splitTextToSize(sanitizeText(model), 52);
    const imeiLines = doc.splitTextToSize(sanitizeText(imei), 37);
    const detailLines = doc.splitTextToSize(sanitizeText(consumption), 36);

    doc.text('1', 22, rowTopY, { align: 'center' });
    doc.text(modelLines, 35, rowTopY);
    doc.text(imeiLines, 90, rowTopY);
    doc.text(detailLines, 130, rowTopY);
    doc.text(subtotalStr, amountHeaderRight, rowTopY, { align: 'right' });

    const maxLines = Math.max(modelLines.length, imeiLines.length, detailLines.length, 1);
    const rowBottomY = rowTopY + maxLines * 4.5 + 4;

    doc.setDrawColor(209, 213, 219);
    doc.setLineWidth(0.3);
    doc.line(leftMargin, rowBottomY, rightMargin, rowBottomY);

    // --- 4. SUBTOTAL / TAX / TOTAL PAID ---
    const drawSummaryAmount = (label, amountText, y, isBold = false) => {
      doc.setFont('helvetica', isBold ? 'bold' : 'normal');
      doc.setFontSize(isBold ? 10 : 9.2);
      doc.setTextColor(isBold ? 17 : 75, isBold ? 24 : 85, isBold ? 39 : 99);
      doc.text(label, 123, y);

      doc.setTextColor(17, 24, 39);
      const amtW = doc.getTextWidth(amountText);
      const rSize = isBold ? 10 : 9.2;
      const rWidth = rSize * 0.255 * 0.68;
      doc.text(amountText, amountHeaderRight, y, { align: 'right' });
      drawRupeeGlyph(doc, amountHeaderRight - amtW - rWidth - 1.4, y, rSize, [17, 24, 39]);
    };

    let sumY = rowBottomY + 7;
    drawSummaryAmount('Subtotal', subtotalStr, sumY, false);
    sumY += 6;
    drawSummaryAmount('CGST (9%)', zeroStr, sumY, false);
    sumY += 6;
    drawSummaryAmount('SGST (9%)', zeroStr, sumY, false);
    sumY += 4.5;

    doc.setFillColor(241, 243, 245);
    doc.roundedRect(120, sumY, 76, 8.5, 1.5, 1.5, 'F');
    drawSummaryAmount('Total Paid', subtotalStr, sumY + 5.7, true);

    // --- 5. CUSTOMER TERMS & CONDITIONS ---
    const termsDivY = sumY + 13;
    doc.setDrawColor(229, 231, 235);
    doc.setLineWidth(0.35);
    doc.line(leftMargin, termsDivY, rightMargin, termsDivY);

    let termsY = termsDivY + 7.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(17, 24, 39);
    doc.text('CUSTOMER CARE - TERMS & CONDITIONS', leftMargin, termsY);

    termsY += 6;
    const terms = [
      'We handle every device with professional care. However, repairs may involve technical risks, including data loss or unexpected device issues.',
      'Please back up your important data before handing over your device for service.',
      'Physical damage and water damage are not covered under service warranty.',
      'Service warranty applies only to the specific part repaired or replaced. Please retain your original warranty card for claims.',
      'Kindly collect your device within 30 days of submission. iNex Care cannot take responsibility for devices left uncollected beyond this period, subject to applicable law.'
    ];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(55, 65, 81);

    terms.forEach((line, idx) => {
      const numLabel = `${idx + 1}.`;
      doc.text(numLabel, leftMargin, termsY);
      const wrapped = doc.splitTextToSize(line, pageWidth - 6);
      doc.text(wrapped, leftMargin + 5.5, termsY);
      termsY += wrapped.length * 4.1 + 1.3;
    });

    // --- 6. DIVIDER + BARCODE + THANK YOU FOOTER ---
    const bottomDivY = termsY + 5;
    doc.setDrawColor(107, 114, 128);
    doc.setLineWidth(0.35);
    doc.line(leftMargin, bottomDivY, rightMargin, bottomDivY);

    const barcodeY = bottomDivY + 5;
    const barcodeVal = sanitizeText(saleInvoiceNo, '') !== '-' ? sanitizeText(saleInvoiceNo) : sanitizeText(serviceOrder, 'INEX');
    const barcodeW = drawCode128Barcode(doc, barcodeVal, leftMargin, barcodeY, 58, 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(55, 65, 81);
    doc.text(barcodeVal, leftMargin + barcodeW / 2, barcodeY + 15.5, { align: 'center' });

    const footerY = barcodeY + 21;
    doc.setFillColor(241, 243, 245);
    doc.roundedRect(leftMargin, footerY, pageWidth, 14.5, 2, 2, 'F');

    doc.setFontSize(8.8);
    doc.setTextColor(55, 65, 81);
    const prefixThanks = 'Thank you for choosing';
    doc.setFont('helvetica', 'normal');
    doc.text(prefixThanks, leftMargin + 4, footerY + 5.8);
    const thanksW = doc.getTextWidth(prefixThanks);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(17, 24, 39);
    doc.text('iNex Care.', leftMargin + 4 + thanksW + 1.0, footerY + 5.8);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(55, 65, 81);
    doc.text(
      `If you have any questions about this invoice or your service, please contact us at +91 ${phoneNoTop}.`,
      leftMargin + 4,
      footerY + 11.2
    );

    doc.save(fileName);
  };

  img.onload = () => {
    doc.addImage(img, 'PNG', 14, 15, 48, 13.5, undefined, 'FAST');
    drawContent(true);
  };
  img.onerror = () => {
    drawContent(false);
  };
};
