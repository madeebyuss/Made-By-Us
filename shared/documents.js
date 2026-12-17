const cents = (value) => Math.round((Number(value) || 0) * 100);
const money = (value) => cents(value) / 100;

export const paymentStatus = (grandTotal, paidAmount) => {
  const total = cents(grandTotal);
  const paid = cents(paidAmount);
  if (paid <= 0) return 'Unpaid';
  if (paid >= total) return 'Paid';
  return 'Partially paid';
};

export function validateDocumentInput({ items = [], taxRate = 0, taxMode = 'exclusive', discountType = 'fixed', discountValue = 0 } = {}) {
  if (!['inclusive', 'exclusive'].includes(taxMode)) throw new Error('Choose a valid tax mode.');
  if (!['fixed', 'percentage'].includes(discountType)) throw new Error('Choose a valid discount type.');
  if (!Number.isFinite(Number(taxRate)) || Number(taxRate) < 0 || Number(taxRate) > 100) throw new Error('Tax rate must be between 0 and 100%.');
  if (!Number.isFinite(Number(discountValue)) || Number(discountValue) < 0) throw new Error('Discount cannot be negative.');
  items.forEach((item, index) => {
    if (!Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0) throw new Error(`Line item ${index + 1} quantity must be greater than zero.`);
    if (!Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0) throw new Error(`Line item ${index + 1} unit price cannot be negative.`);
  });
}

export function calculateDocument({
  items = [],
  taxRate = 0,
  taxMode = 'exclusive',
  discountType = 'fixed',
  discountValue = 0,
  paidAmount = 0,
} = {}) {
  const rate = Math.max(0, Number(taxRate) || 0) / 100;
  const normalizedItems = items.map((item, index) => {
    const quantity = Math.max(0, Number(item.quantity) || 0);
    const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
    return {
      ...item,
      position: index + 1,
      quantity,
      unitPrice: money(unitPrice),
      lineTotal: money(quantity * unitPrice),
    };
  });
  const subtotal = money(normalizedItems.reduce((sum, item) => sum + item.lineTotal, 0));
  const requestedDiscount = discountType === 'percentage'
    ? subtotal * (Math.max(0, Number(discountValue) || 0) / 100)
    : Math.max(0, Number(discountValue) || 0);
  const discount = money(Math.min(subtotal, requestedDiscount));
  const net = money(subtotal - discount);
  const taxableAmount = taxMode === 'inclusive' && rate >= 0
    ? money(net / (1 + rate))
    : net;
  const taxAmount = taxMode === 'inclusive'
    ? money(net - taxableAmount)
    : money(taxableAmount * rate);
  const grandTotal = taxMode === 'inclusive'
    ? net
    : money(taxableAmount + taxAmount);
  const paid = Math.min(grandTotal, Math.max(0, Number(paidAmount) || 0));
  const pending = money(grandTotal - paid);
  return {
    items: normalizedItems,
    subtotal,
    discount,
    taxableAmount,
    taxRate: Math.max(0, Number(taxRate) || 0),
    taxMode,
    taxAmount,
    grandTotal,
    paidAmount: money(paid),
    pendingAmount: pending,
    paymentStatus: paymentStatus(grandTotal, paid),
  };
}
