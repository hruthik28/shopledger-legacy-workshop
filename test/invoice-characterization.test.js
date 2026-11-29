'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var pricing = require('../lib/pricing');
var tax = require('../lib/tax');
var invoice = require('../lib/invoice');
var reports = require('../lib/reports');

function orderWith(items, coupon) {
  var totals = pricing.computeTotals(items, coupon || '');
  return {
    id: 7,
    date: '29/11/2026',
    customer: 'Test Customer',
    items: items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('INVOICE BEHAVIOUR: invoice figures match checkout totals for HSN-rated coupon orders', function () {
  var items = [{ id: 8, name: 'Bulk Rice', hsn: '1006', price: 3000, qty: 1 }];
  var checkout = pricing.computeTotals(items, 'SAVE10');
  var figures = invoice.computeInvoiceFigures({ items: items, coupon: 'SAVE10' });

  assert.equal(figures.subtotal, checkout.subtotal);
  assert.equal(figures.discount, checkout.discount);
  assert.equal(figures.tax, checkout.tax);
  assert.equal(figures.cgst, checkout.cgst);
  assert.equal(figures.sgst, checkout.sgst);
  assert.equal(figures.total, checkout.total);
  assert.equal(figures.rows[0].gstPercent, checkout.lines[0].gstPercent);
  assert.equal(figures.rows[0].lineTax, checkout.lines[0].tax);
});

test('INVOICE BEHAVIOUR: HSN slab rates match checkout when order lines omit gstRate', function () {
  var items = [{ id: 1, name: 'Rice', hsn: '1006', price: 100, qty: 1 }];
  var checkout = pricing.computeTotals(items, '');
  var figures = invoice.computeInvoiceFigures({ items: items, coupon: '' });

  assert.equal(tax.getRateForItem(items[0]), 0.05);
  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.tax, checkout.tax);
  assert.equal(figures.total, checkout.total);
});

test('INVOICE BEHAVIOUR: invoice uses checkout tax parsing for fractional gstRate values', function () {
  var items = [{ name: 'Rice', gstRate: 0.05, price: 100, qty: 1 }];
  var checkout = pricing.computeTotals(items, '');
  var figures = invoice.computeInvoiceFigures({ items: items });

  assert.equal(tax.getRateForItem(items[0]), 0.05);
  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.tax, checkout.tax);
  assert.equal(figures.total, checkout.total);
});

test('INVOICE BEHAVIOUR: invoice uses the checkout coupon cap and discounted taxable value', function () {
  var items = [{ id: 2, name: 'Bulk Rice', hsn: '1006', price: 3000, qty: 1 }];
  var checkout = pricing.computeTotals(items, 'SAVE10');
  var figures = invoice.computeInvoiceFigures({ items: items, coupon: 'SAVE10' });

  assert.equal(checkout.discount, 150);
  assert.equal(checkout.taxable, 2850);
  assert.equal(checkout.tax, 142.5);
  assert.equal(checkout.total, 2992.5);
  assert.equal(figures.discount, checkout.discount);
  assert.equal(figures.tax, checkout.tax);
  assert.equal(figures.total, checkout.total);
  assert.equal(figures.rows[0].gstPercent, 5);
});

test('INVOICE BEHAVIOUR: GST reconciliation matches invoice to stored checkout totals', function () {
  var order = orderWith(
    [{ id: 3, name: 'Bulk Rice', hsn: '1006', price: 3000, qty: 1 }],
    'SAVE10'
  );
  var result = reports.getGstReconciliation({ orders: [order] });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.equal(result.rows[0].ledgerDiscount, 150);
  assert.equal(result.rows[0].invoiceDiscount, 150);
  assert.equal(result.rows[0].ledgerTax, 142.5);
  assert.equal(result.rows[0].invoiceTax, 142.5);
  assert.equal(result.rows[0].ledgerTotal, 2992.5);
  assert.equal(result.rows[0].invoiceTotal, 2992.5);
  assert.equal(result.rows[0].matched, true);
});

test('INVOICE BEHAVIOUR: rendered invoice shows billed total without a mismatch notice', function () {
  var order = orderWith(
    [{ id: 4, name: 'Bulk Rice', hsn: '1006', price: 3000, qty: 1 }],
    'SAVE10'
  );
  var html = invoice.render(order);

  assert.match(html, /Invoice Total<\/td><td class="r">₹2992\.50/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});

test('INVOICE BEHAVIOUR: invoice line GST and total tax use rounded checkout line amounts', function () {
  var items = [
    { name: 'A', price: 0.05, qty: 1, gstRate: 10 },
    { name: 'B', price: 0.05, qty: 1, gstRate: 10 }
  ];
  var checkout = pricing.computeTotals(items, '');
  var figures = invoice.computeInvoiceFigures({ items: items });

  assert.equal(figures.tax, checkout.tax);
  assert.deepEqual(figures.rows.map(function (row) { return row.lineTax; }), [0.01, 0.01]);
  assert.equal(figures.tax, 0.02);
  assert.equal(figures.cgst, 0.01);
  assert.equal(figures.sgst, 0.01);
});
