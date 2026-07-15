import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

interface PDFInvoiceData {
  invoiceNumber: string;
  date: string;
  salespersonName: string;
  brand: string;
  sku: string;
  quantity: number;
  price: number;
  amount: number;
  type: string;
}

export class PDFService {
  static async generateInvoice(data: PDFInvoiceData): Promise<string> {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([600, 750]);
    const { width, height } = page.getSize();

    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    // Color Palette
    const primaryColor = rgb(0.12, 0.23, 0.35); // Sleek dark blue
    const textColor = rgb(0.2, 0.2, 0.2);
    const lightGray = rgb(0.95, 0.95, 0.95);
    const borderGray = rgb(0.8, 0.8, 0.8);

    // Header Title
    page.drawText('PROFORMA INVOICE', {
      x: 50,
      y: height - 80,
      size: 24,
      font: fontBold,
      color: primaryColor,
    });

    // Subheader details
    page.drawText(`Invoice No: ${data.invoiceNumber}`, { x: 50, y: height - 120, size: 10, font, color: textColor });
    page.drawText(`Date: ${data.date}`, { x: 50, y: height - 135, size: 10, font, color: textColor });
    page.drawText(`Sales Representative: ${data.salespersonName}`, { x: 50, y: height - 150, size: 10, font, color: textColor });

    // Table Header Background
    page.drawRectangle({
      x: 50,
      y: height - 210,
      width: width - 100,
      height: 25,
      color: primaryColor,
    });

    // Table Headers
    const tableY = height - 195;
    page.drawText('Brand', { x: 60, y: tableY - 2, size: 10, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('SKU', { x: 180, y: tableY - 2, size: 10, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('Type', { x: 300, y: tableY - 2, size: 10, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('Qty', { x: 380, y: tableY - 2, size: 10, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('Price', { x: 440, y: tableY - 2, size: 10, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText('Total', { x: 500, y: tableY - 2, size: 10, font: fontBold, color: rgb(1, 1, 1) });

    // Table Content
    const rowY = height - 235;
    page.drawRectangle({
      x: 50,
      y: rowY - 5,
      width: width - 100,
      height: 20,
      color: lightGray,
    });

    page.drawText(data.brand, { x: 60, y: rowY, size: 10, font, color: textColor });
    page.drawText(data.sku, { x: 180, y: rowY, size: 10, font, color: textColor });
    page.drawText(data.type, { x: 300, y: rowY, size: 10, font, color: textColor });
    page.drawText(data.quantity.toString(), { x: 380, y: rowY, size: 10, font, color: textColor });
    page.drawText(`$${data.price.toFixed(2)}`, { x: 440, y: rowY, size: 10, font, color: textColor });
    page.drawText(`$${data.amount.toFixed(2)}`, { x: 500, y: rowY, size: 10, font: fontBold, color: textColor });

    // Subtotal & Total
    const totalY = height - 300;
    page.drawLine({
      start: { x: 350, y: totalY + 15 },
      end: { x: 550, y: totalY + 15 },
      thickness: 1,
      color: borderGray,
    });

    page.drawText('Subtotal:', { x: 380, y: totalY, size: 10, font, color: textColor });
    page.drawText(`$${data.amount.toFixed(2)}`, { x: 500, y: totalY, size: 10, font, color: textColor });

    page.drawText('Total Amount:', { x: 380, y: totalY - 20, size: 12, font: fontBold, color: primaryColor });
    page.drawText(`$${data.amount.toFixed(2)}`, { x: 500, y: totalY - 20, size: 12, font: fontBold, color: primaryColor });

    // Footer terms
    page.drawText('Terms & Conditions:', { x: 50, y: 150, size: 10, font: fontBold, color: textColor });
    page.drawText('1. This is an auto-generated performance invoice on approval of the transaction.', { x: 50, y: 135, size: 8, font, color: textColor });
    page.drawText('2. Subject to auditing by accounts department prior to payroll aggregation.', { x: 50, y: 120, size: 8, font, color: textColor });

    // Signature Area
    page.drawLine({
      start: { x: 400, y: 80 },
      end: { x: 550, y: 80 },
      thickness: 1,
      color: borderGray,
    });
    page.drawText('Authorized Signature', { x: 420, y: 65, size: 9, font, color: textColor });

    // Save File
    const pdfBytes = await pdfDoc.save();
    
    // Ensure upload directory exists
    const uploadDir = path.join(__dirname, '../../uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const filename = `invoice_${data.invoiceNumber}.pdf`;
    const filePath = path.join(uploadDir, filename);
    await fs.promises.writeFile(filePath, pdfBytes);

    // Return relative URL path
    return `/uploads/${filename}`;
  }
}
