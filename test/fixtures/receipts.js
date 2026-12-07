/*
 * Receipts in the shape AliExpress returns them (queryOrderReceiptInfo). Order numbers, titles and stores are made up.
 * No delivery address, card number masked. Used by the tests and by the invoice.html preview outside the extension.
 */
(function (root) {
  const card = (amount, date) => ({
    cardNo: '************0000',
    methodCode: 'MIXEDCARD',
    methodName: 'Card',
    paymentAmount: amount,
    paymentAmountStr: 'EUR ' + amount,
    paymentDate: date,
  });

  // Payment of €37.70 on 16 Aug 2026: three orders from one checkout.
  const payment3770 = [
    {
      orderId: '1000000000010001',
      orderTime: 'Aug 16, 2026',
      itemsTotal: '€ 8,16',
      shippingFee: '€ 1,99',
      totalDiscountAmount: '€ 1,55',
      allDiscount: '€ 1,55',
      totalReceivableTaxAmount: '€ 3,69',
      includedTaxDisplay: '€ 2,30',
      orderTotal: '€ 12,29',
      paymentInfo: card('12.29', 'Aug 16, 2026'),
      subOrders: [{
        amount: '€ 8,16',
        itemCount: 1,
        itemTitle: 'Screwdriver bit set, 24 pcs, magnetic',
        relateInfo: 'Set A',
        sellerName: 'Example Tools Store',
      }],
    },
    {
      orderId: '1000000000010002',
      orderTime: 'Aug 16, 2026',
      itemsTotal: '€ 8,31',
      shippingFee: '€ 0,78',
      totalDiscountAmount: '€ 1,57',
      allDiscount: '€ 1,57',
      totalReceivableTaxAmount: '€ 3,69',
      includedTaxDisplay: '€ 2,09',
      orderTotal: '€ 11,21',
      paymentInfo: card('11.21', 'Aug 16, 2026'),
      subOrders: [{
        amount: '€ 8,31',
        itemCount: 1,
        itemTitle: 'Water tank float replacement for robot vacuum, 6 pcs',
        relateInfo: 'Transparent White',
        sellerName: 'Example Parts Store',
      }],
    },
    {
      orderId: '1000000000010003',
      orderTime: 'Aug 16, 2026',
      itemsTotal: '€ 10,14',
      shippingFee: '€ 2,45',
      totalDiscountAmount: '€ 2,08',
      allDiscount: '€ 2,08',
      totalReceivableTaxAmount: '€ 3,69',
      includedTaxDisplay: '€ 2,65',
      orderTotal: '€ 14,20',
      paymentInfo: card('14.20', 'Aug 16, 2026'),
      subOrders: [{
        amount: '€ 3,38',
        itemCount: 3,
        itemTitle: 'Nickel strip for 18650 battery welding',
        relateInfo: '18650 0.15x23x18.5mm,2M',
        sellerName: 'Example Battery Store',
      }],
    },
  ];

  // Order with a discount on import charges: the group and its sub-line have the same amount,
  // the sub-line must not be counted a second time.
  const subsidy = {
    orderId: '1000000000020001',
    orderTime: 'Sep 27, 2026',
    itemsTotal: '€ 33,30',
    shippingFee: '€ 0,00',
    totalReceivableTaxAmount: '€ 3,22',
    totalSubsidyTaxAmount: '-€ 1,99',
    mergeTaxDiscountAmount: '-€ 1,99',
    includedTaxDisplay: '€ 6,46',
    orderTotal: '€ 34,53',
    paymentInfo: card('34.53', 'Sep 27, 2026'),
    subOrders: [{
      amount: '€ 16,65',
      itemCount: 2,
      itemTitle: 'Fan module for robot vacuum cleaner',
      relateInfo: 'Type D',
      sellerName: 'Example Home Store',
    }],
  };

  // AliExpress lists €0.01 shipping on the receipt but leaves it out of the order total
  // (18.70 + 0.01 + 3.69 = 22.40, paid by card 22.39).
  const pennyShipping = {
    orderId: 'okt20-a',
    orderTime: 'Oct 20, 2026',
    itemsTotal: '€ 18,70',
    shippingFee: '€ 0,01',
    totalReceivableTaxAmount: '€ 3,69',
    includedTaxDisplay: '€ 4,18',
    orderTotal: '€ 22,39',
    paymentInfo: card('22.39', 'Oct 20, 2026'),
    subOrders: [{ amount: '€ 3,74', itemCount: 5, itemTitle: 'Mini water pump 5V', relateInfo: '1 W', sellerName: 'Example Pump Store' }],
  };

  // Goods from an EU warehouse: no import charges, VAT is included but the receipt gives no VAT amount.
  const euWarehouse = {
    orderId: 'sep27-d',
    orderTime: 'Sep 27, 2026',
    itemsTotal: '€ 59,42',
    shippingFee: '€ 11,64',
    includeTax: 'true',
    orderTotal: '€ 71,06',
    paymentInfo: card('71.06', 'Sep 27, 2026'),
    subOrders: [{ amount: '€ 59,42', itemCount: 1, itemTitle: 'Scooter controller', relateInfo: '', sellerName: 'Example EU Store' }],
  };

  // Order list as the panel reads it from the page (the "Total" amount of each order).
  // The ids are only descriptive.
  const orderList = [
    { id: 'okt20-a', cents: 2239, date: '2026-10-20' },
    { id: 'okt19-a', cents: 2177, date: '2026-10-19' },
    { id: 'okt19-b', cents: 3578, date: '2026-10-19' },
    { id: 'okt19-c', cents: 1225, date: '2026-10-19' },
    { id: 'sep30-a', cents: 4653, date: '2026-09-30' },
    { id: 'sep27-a', cents: 3453, date: '2026-09-27' },
    { id: 'sep27-b', cents: 655, date: '2026-09-27' },
    { id: 'sep27-c', cents: 2735, date: '2026-09-27' },
    { id: 'sep27-d', cents: 7106, date: '2026-09-27' },
    { id: 'sep27-e', cents: 4115, date: '2026-09-27' },
    { id: 'aug16-a', cents: 1229, date: '2026-08-16' },
    { id: 'aug16-b', cents: 1121, date: '2026-08-16' },
    { id: 'aug16-c', cents: 1420, date: '2026-08-16' },
  ];

  // Two more single-order payments of the demo (the "Several payments at once" screenshot): €8.47 and €6.12.
  const garden = {
    orderId: '1000000000030001',
    orderTime: 'Aug 21, 2026',
    itemsTotal: '€ 6,84',
    shippingFee: '€ 0,00',
    totalReceivableTaxAmount: '€ 1,63',
    includedTaxDisplay: '€ 1,58',
    orderTotal: '€ 8,47',
    paymentInfo: card('8.47', 'Aug 21, 2026'),
    subOrders: [{ amount: '€ 6,84', itemCount: 1, itemTitle: 'Hose quick connector set, 1/2 inch', relateInfo: '4PCS', sellerName: 'Example Garden Store' }],
  };
  const light = {
    orderId: '1000000000030002',
    orderTime: 'Aug 9, 2026',
    itemsTotal: '€ 4,59',
    shippingFee: '€ 0,99',
    totalDiscountAmount: '€ 0,99',
    totalReceivableTaxAmount: '€ 1,53',
    includedTaxDisplay: '€ 1,14',
    orderTotal: '€ 6,12',
    paymentInfo: card('6.12', 'Aug 9, 2026'),
    subOrders: [{ amount: '€ 4,59', itemCount: 1, itemTitle: 'LED strip 5V USB, warm white, 2 m', relateInfo: '2M', sellerName: 'Example Light Store' }],
  };

  // Several invoices opened on one page (oldest payment first), as the panel stores them.
  const demoMulti = {
    createdAt: '2026-10-24T10:00:00.000Z',
    invoices: [
      { bankCents: 612, receipts: [light], listTotals: { '1000000000030002': 612 }, listStatus: { '1000000000030002': 'Completed' } },
      {
        bankCents: 3770,
        receipts: payment3770,
        listTotals: { '1000000000010001': 1229, '1000000000010002': 1121, '1000000000010003': 1420 },
        listStatus: { '1000000000010001': 'Completed', '1000000000010002': 'Completed', '1000000000010003': 'Completed' },
      },
      { bankCents: 847, receipts: [garden], listTotals: { '1000000000030001': 847 }, listStatus: { '1000000000030001': 'Awaiting delivery' } },
    ],
  };
  // the same with money back for the LED strip, for credit notes
  const demoMultiRefund = {
    createdAt: demoMulti.createdAt,
    invoices: demoMulti.invoices.map((p, i) => (i === 0
      ? Object.assign({}, p, { receipts: [Object.assign({}, light, { refundInfo: { refundCount: 1, refundAmount: '€ 6,12' } })] })
      : p)),
  };

  // One month of orders (November 2026) for the invoices of a month. The orders of one checkout have numbers in steps
  // of 20000. Payments by card: 3 Nov €66.63 (3 orders), 5 Nov €13.86 (1 order of €14.86, €1.00 of it paid with
  // AliExpress credit), 12 Nov €51.66 (2 orders; the LED strip of €8.16 was refunded and its order closed),
  // 21 Nov €37.70 (2 orders), 30 Nov €120.40 (4 orders) and 30 Nov €9.99 (1 order of another checkout).
  // Not in the month: 28 Oct and 2 Dec; never paid: a closed order of 14 Nov and one awaiting payment on 30 Nov.
  // monthList is the order list of the page, newest first; `skipped` orders are missing from it, as AliExpress
  // sometimes skips an order of a checkout, and `unpaid` ones have no receipt.
  const eur = (c) => (c < 0 ? '-' : '') + '€ ' + (Math.abs(c) / 100).toFixed(2).replace('.', ',');
  const monthOrder = (id, day, cents, seller, title, opts) => {
    const o = opts || {};
    const qty = o.qty || 1;
    const fees = o.fees || 0;
    const paid = cents - (o.bonus || 0);
    const r = {
      orderId: id,
      orderTime: day,
      itemsTotal: eur(cents - fees),
      shippingFee: '€ 0,00',
      orderTotal: eur(cents),
      includedTaxDisplay: eur(Math.round(cents / 6)),
      paymentInfo: card((paid / 100).toFixed(2), day),
      subOrders: [{ amount: eur((cents - fees) / qty), itemCount: qty, itemTitle: title, relateInfo: o.variant || '1PCS', sellerName: seller }],
    };
    if (fees) r.totalReceivableTaxAmount = eur(fees);
    if (o.bonus) Object.assign(r.paymentInfo, { bonusAmount: (o.bonus / 100).toFixed(2), bonusAmountStr: 'EUR ' + (o.bonus / 100).toFixed(2) });
    if (o.refund) r.refundInfo = { refundCount: 1, refundAmount: eur(o.refund) };
    return r;
  };
  const monthReceipts = [
    monthOrder('8000000000020007', 'Oct 28, 2026', 1500, 'Example Garden Store', 'Garden hose holder, wall mounted'),
    monthOrder('8000000000100007', 'Nov 3, 2026', 2490, 'Example Tools Store', 'Precision screwdriver set, 25 in 1', { fees: 369 }),
    monthOrder('8000000000120007', 'Nov 3, 2026', 1844, 'Example Parts Store', 'Side brush for robot vacuum, 4 pcs', { qty: 2 }),
    monthOrder('8000000000140007', 'Nov 3, 2026', 2329, 'Example Battery Store', '18650 battery holder, 4 slots', { fees: 369 }),
    monthOrder('8000000000200007', 'Nov 5, 2026', 1486, 'Example Garden Store', 'Plant labels, 100 pcs', { bonus: 100 }),
    monthOrder('8000000000300007', 'Nov 12, 2026', 816, 'Example Light Store', 'LED strip 5V USB, cold white, 1 m', { refund: 816 }),
    monthOrder('8000000000320007', 'Nov 12, 2026', 4350, 'Example Tools Store', 'Soldering iron kit 80 W', { fees: 369 }),
    monthOrder('8000000000400007', 'Nov 21, 2026', 2000, 'Example Parts Store', 'Main brush for robot vacuum'),
    monthOrder('8000000000420007', 'Nov 21, 2026', 1770, 'Example Garden Store', 'Hose quick connector set, 3/4 inch'),
    monthOrder('8000000000500007', 'Nov 30, 2026', 4510, 'Example Tools Store', 'Digital multimeter', { fees: 369 }),
    monthOrder('8000000000520007', 'Nov 30, 2026', 3030, 'Example Light Store', 'LED panel light 12 W'),
    monthOrder('8000000000540007', 'Nov 30, 2026', 2500, 'Example Garden Store', 'Drip irrigation kit'),
    monthOrder('8000000000560007', 'Nov 30, 2026', 2000, 'Example Parts Store', 'HEPA filter for robot vacuum, 2 pcs'),
    monthOrder('8000000000600007', 'Nov 30, 2026', 999, 'Example Battery Store', 'USB battery charger for 18650'),
    monthOrder('8000000000700007', 'Dec 2, 2026', 1290, 'Example Light Store', 'Motion sensor night light'),
  ];
  const monthStatus = {
    '8000000000300007': 'Closed', '8000000000400007': 'Awaiting delivery', '8000000000420007': 'Awaiting delivery',
    '8000000000500007': 'Awaiting shipment', '8000000000520007': 'Awaiting shipment', '8000000000540007': 'Awaiting shipment',
    '8000000000560007': 'Awaiting shipment', '8000000000600007': 'Awaiting shipment', '8000000000700007': 'Awaiting shipment',
  };
  const monthList = monthReceipts.slice().reverse().map((r) => ({
    id: r.orderId,
    date: r.orderTime,
    status: monthStatus[r.orderId] || 'Completed',
    store: r.subOrders[0].sellerName,
    title: r.subOrders[0].itemTitle,
    total: r.orderTotal,
    skipped: r.orderId === '8000000000120007',
  }));
  // never paid: no receipt (AliExpress answers with an error)
  monthList.splice(monthList.findIndex((o) => o.id === '8000000000600007'), 0,
    { id: '8000000000620007', date: 'Nov 30, 2026', status: 'Awaiting payment', store: 'Example Tools Store', title: 'Cable ties, 200 pcs', total: '€ 3,20', unpaid: true });
  monthList.splice(monthList.findIndex((o) => o.id === '8000000000320007'), 0,
    { id: '8000000000360007', date: 'Nov 14, 2026', status: 'Closed', store: 'Example Parts Store', title: 'Wheel for robot vacuum', total: '€ 5,55', unpaid: true });
  // lines of the bank statement for November: the 12 Nov payment is not there (paid in another currency, say),
  // 30 Nov €120.40 was posted on 1 Dec, and the refund came back on 18 Nov
  const monthStatement = ['66,63 03.11.2026', '13,86 05.11.2026', '8,16 18.11.2026', '37,70 22.11.2026', '9,99 30.11.2026', '120,40 01.12.2026'].join('\n');

  const fixtures = {
    payment3770,
    subsidy,
    pennyShipping,
    euWarehouse,
    garden,
    light,
    orderList,
    demoDraft: {
      createdAt: '2026-10-24T10:00:00.000Z',
      bankCents: 3770,
      receipts: payment3770,
      listTotals: { '1000000000010001': 1229, '1000000000010002': 1121, '1000000000010003': 1420 },
    },
    demoMulti,
    demoMultiRefund,
    monthReceipts,
    monthList,
    monthStatement,
  };

  if (typeof module === 'object' && module.exports) module.exports = fixtures;
  else root.ALIFA_FIXTURES = fixtures;
})(typeof globalThis !== 'undefined' ? globalThis : this);
