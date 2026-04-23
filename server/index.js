const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ─── In-memory data store ────────────────────────────────────────────
const transactions = [];
const wallets = {
  'wallet-alice': { id: 'wallet-alice', name: 'Alice\'s Wallet', balance: 5000.00, currency: 'USD' },
  'wallet-bob':   { id: 'wallet-bob',   name: 'Bob\'s Wallet',   balance: 2500.00, currency: 'USD' },
};
const bankAccounts = {
  'bank-checking': { id: 'bank-checking', name: 'Main Checking', balance: 15000.00, routingNumber: '021000021', accountNumber: '****4532' },
  'bank-savings':  { id: 'bank-savings',  name: 'Savings Account', balance: 42000.00, routingNumber: '021000021', accountNumber: '****7891' },
};

// Test card numbers and their behaviors
const CARD_BEHAVIORS = {
  '4242424242424242': { brand: 'visa',       status: 'completed',  message: 'Payment successful' },
  '4000000000000002': { brand: 'visa',       status: 'declined',   message: 'Card declined' },
  '4000000000009995': { brand: 'visa',       status: 'declined',   message: 'Insufficient funds' },
  '4000000000000069': { brand: 'visa',       status: 'declined',   message: 'Expired card' },
  '4000000000000127': { brand: 'visa',       status: 'declined',   message: 'Incorrect CVC' },
  '4000000000000119': { brand: 'visa',       status: 'error',      message: 'Processing error' },
  '4000000000003220': { brand: 'visa',       status: 'requires_auth', message: '3D Secure required' },
  '5555555555554444': { brand: 'mastercard', status: 'completed',  message: 'Payment successful' },
  '5105105105105100': { brand: 'mastercard', status: 'declined',   message: 'Card declined' },
  '378282246310005':  { brand: 'amex',       status: 'completed',  message: 'Payment successful' },
  '6011111111111117': { brand: 'discover',   status: 'completed',  message: 'Payment successful' },
};

// ─── Helpers ─────────────────────────────────────────────────────────
function uuid() {
  return crypto.randomUUID();
}

function jsonResponse(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try { resolve(JSON.parse(body)); }
      catch { resolve({}); }
    });
    req.on('error', reject);
  });
}

function detectCardBrand(number) {
  if (/^4/.test(number)) return 'visa';
  if (/^5[1-5]/.test(number)) return 'mastercard';
  if (/^3[47]/.test(number)) return 'amex';
  if (/^6(?:011|5)/.test(number)) return 'discover';
  return 'unknown';
}

function simulateLatency() {
  return new Promise(resolve => setTimeout(resolve, 300 + Math.random() * 700));
}

// ─── Payment processing logic ────────────────────────────────────────
async function processCardPayment(body) {
  await simulateLatency();
  const { cardNumber, amount, currency = 'USD', description = '' } = body;
  const cleanNumber = (cardNumber || '').replace(/\s/g, '');
  const behavior = CARD_BEHAVIORS[cleanNumber];

  const txn = {
    id: `txn_${uuid().slice(0,12)}`,
    type: 'card_payment',
    method: 'card',
    amount: parseFloat(amount),
    currency,
    description,
    cardBrand: behavior ? behavior.brand : detectCardBrand(cleanNumber),
    cardLast4: cleanNumber.slice(-4),
    status: behavior ? behavior.status : 'completed',
    message: behavior ? behavior.message : 'Payment successful',
    createdAt: new Date().toISOString(),
    timeline: [],
  };

  // Build timeline
  txn.timeline.push({ status: 'created', timestamp: txn.createdAt, detail: 'Transaction initiated' });
  txn.timeline.push({ status: 'processing', timestamp: new Date().toISOString(), detail: 'Sent to card network' });

  if (txn.status === 'requires_auth') {
    txn.timeline.push({ status: 'requires_auth', timestamp: new Date().toISOString(), detail: '3D Secure authentication required' });
  } else if (txn.status === 'completed') {
    txn.timeline.push({ status: 'completed', timestamp: new Date().toISOString(), detail: 'Payment authorized and captured' });
  } else {
    txn.timeline.push({ status: txn.status, timestamp: new Date().toISOString(), detail: txn.message });
  }

  transactions.unshift(txn);
  return txn;
}

async function processWalletPayment(body) {
  await simulateLatency();
  const { walletId, amount, currency = 'USD', description = '' } = body;
  const wallet = wallets[walletId];

  const txn = {
    id: `txn_${uuid().slice(0,12)}`,
    type: 'wallet_payment',
    method: 'wallet',
    amount: parseFloat(amount),
    currency,
    description,
    walletId,
    walletName: wallet ? wallet.name : 'Unknown Wallet',
    status: 'pending',
    message: '',
    createdAt: new Date().toISOString(),
    timeline: [],
  };

  txn.timeline.push({ status: 'created', timestamp: txn.createdAt, detail: 'Transaction initiated' });

  if (!wallet) {
    txn.status = 'error';
    txn.message = 'Wallet not found';
    txn.timeline.push({ status: 'error', timestamp: new Date().toISOString(), detail: 'Wallet not found' });
  } else if (wallet.balance < txn.amount) {
    txn.status = 'declined';
    txn.message = 'Insufficient wallet balance';
    txn.timeline.push({ status: 'declined', timestamp: new Date().toISOString(), detail: `Balance $${wallet.balance.toFixed(2)} < $${txn.amount.toFixed(2)}` });
  } else {
    wallet.balance -= txn.amount;
    txn.status = 'completed';
    txn.message = 'Payment successful';
    txn.timeline.push({ status: 'processing', timestamp: new Date().toISOString(), detail: 'Debiting wallet' });
    txn.timeline.push({ status: 'completed', timestamp: new Date().toISOString(), detail: `New balance: $${wallet.balance.toFixed(2)}` });
  }

  transactions.unshift(txn);
  return txn;
}

async function processBankTransfer(body) {
  await simulateLatency();
  const { accountId, amount, currency = 'USD', description = '' } = body;
  const account = bankAccounts[accountId];

  const txn = {
    id: `txn_${uuid().slice(0,12)}`,
    type: 'bank_transfer',
    method: 'bank',
    amount: parseFloat(amount),
    currency,
    description,
    accountId,
    accountName: account ? account.name : 'Unknown Account',
    status: 'pending',
    message: '',
    createdAt: new Date().toISOString(),
    timeline: [],
  };

  txn.timeline.push({ status: 'created', timestamp: txn.createdAt, detail: 'Transfer initiated' });

  if (!account) {
    txn.status = 'error';
    txn.message = 'Account not found';
    txn.timeline.push({ status: 'error', timestamp: new Date().toISOString(), detail: 'Account not found' });
  } else if (account.balance < txn.amount) {
    txn.status = 'declined';
    txn.message = 'Insufficient funds';
    txn.timeline.push({ status: 'declined', timestamp: new Date().toISOString(), detail: 'NSF — insufficient funds in account' });
  } else {
    account.balance -= txn.amount;
    // Bank transfers are initially pending (ACH-like behavior)
    txn.status = 'pending';
    txn.message = 'Transfer pending — typically settles in 1-3 business days';
    txn.timeline.push({ status: 'processing', timestamp: new Date().toISOString(), detail: 'Submitted to ACH network' });
    txn.timeline.push({ status: 'pending', timestamp: new Date().toISOString(), detail: 'Awaiting settlement (1-3 business days)' });
  }

  transactions.unshift(txn);
  return txn;
}

async function settleTransaction(txnId) {
  await simulateLatency();
  const txn = transactions.find(t => t.id === txnId);
  if (!txn) return { error: 'Transaction not found' };
  if (txn.status !== 'pending') return { error: `Cannot settle — status is "${txn.status}"` };

  txn.status = 'completed';
  txn.message = 'Transfer settled';
  txn.timeline.push({ status: 'completed', timestamp: new Date().toISOString(), detail: 'Funds settled successfully' });
  return txn;
}

async function authenticateTransaction(txnId) {
  await simulateLatency();
  const txn = transactions.find(t => t.id === txnId);
  if (!txn) return { error: 'Transaction not found' };
  if (txn.status !== 'requires_auth') return { error: `Cannot authenticate — status is "${txn.status}"` };

  txn.status = 'completed';
  txn.message = '3D Secure passed — Payment successful';
  txn.timeline.push({ status: 'completed', timestamp: new Date().toISOString(), detail: '3D Secure authentication successful, payment captured' });
  return txn;
}

async function processRefund(body) {
  await simulateLatency();
  const { transactionId, amount, reason = '' } = body;
  const original = transactions.find(t => t.id === transactionId);

  if (!original) return { error: 'Original transaction not found' };
  if (original.status !== 'completed') return { error: 'Can only refund completed transactions' };

  const refundAmount = amount ? parseFloat(amount) : original.amount;
  if (refundAmount > original.amount) return { error: 'Refund amount exceeds original transaction' };

  // Restore balances
  if (original.method === 'wallet' && wallets[original.walletId]) {
    wallets[original.walletId].balance += refundAmount;
  }
  if (original.method === 'bank' && bankAccounts[original.accountId]) {
    bankAccounts[original.accountId].balance += refundAmount;
  }

  const isPartial = refundAmount < original.amount;
  original.status = isPartial ? 'partially_refunded' : 'refunded';
  original.timeline.push({ status: original.status, timestamp: new Date().toISOString(), detail: `${isPartial ? 'Partial refund' : 'Full refund'}: $${refundAmount.toFixed(2)}` });

  const refundTxn = {
    id: `ref_${uuid().slice(0,12)}`,
    type: 'refund',
    method: original.method,
    amount: refundAmount,
    currency: original.currency,
    description: reason || `Refund for ${original.id}`,
    originalTransactionId: original.id,
    status: 'completed',
    message: `${isPartial ? 'Partial' : 'Full'} refund processed`,
    createdAt: new Date().toISOString(),
    timeline: [
      { status: 'created', timestamp: new Date().toISOString(), detail: 'Refund initiated' },
      { status: 'completed', timestamp: new Date().toISOString(), detail: `$${refundAmount.toFixed(2)} returned to customer` },
    ],
  };

  transactions.unshift(refundTxn);
  return refundTxn;
}

async function processChargeback(body) {
  await simulateLatency();
  const { transactionId, reason = 'Fraudulent charge' } = body;
  const original = transactions.find(t => t.id === transactionId);

  if (!original) return { error: 'Original transaction not found' };
  if (!['completed', 'partially_refunded'].includes(original.status)) return { error: 'Can only dispute completed transactions' };

  // Restore balances
  if (original.method === 'wallet' && wallets[original.walletId]) {
    wallets[original.walletId].balance += original.amount;
  }
  if (original.method === 'bank' && bankAccounts[original.accountId]) {
    bankAccounts[original.accountId].balance += original.amount;
  }

  original.status = 'disputed';
  original.timeline.push({ status: 'disputed', timestamp: new Date().toISOString(), detail: `Chargeback filed: ${reason}` });

  const chargebackTxn = {
    id: `cbk_${uuid().slice(0,12)}`,
    type: 'chargeback',
    method: original.method,
    amount: original.amount,
    currency: original.currency,
    description: reason,
    originalTransactionId: original.id,
    status: 'open',
    message: 'Chargeback dispute opened — merchant has 30 days to respond',
    createdAt: new Date().toISOString(),
    timeline: [
      { status: 'created', timestamp: new Date().toISOString(), detail: 'Chargeback filed by cardholder' },
      { status: 'open', timestamp: new Date().toISOString(), detail: 'Dispute under review' },
    ],
  };

  transactions.unshift(chargebackTxn);
  return chargebackTxn;
}

// ─── Route handling ──────────────────────────────────────────────────
async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  // CORS preflight
  if (req.method === 'OPTIONS') {
    return jsonResponse(res, 200, {});
  }

  // API routes
  if (pathname.startsWith('/api/')) {
    // GET endpoints
    if (req.method === 'GET') {
      if (pathname === '/api/transactions') {
        return jsonResponse(res, 200, { transactions });
      }
      if (pathname === '/api/wallets') {
        return jsonResponse(res, 200, { wallets: Object.values(wallets) });
      }
      if (pathname === '/api/bank-accounts') {
        return jsonResponse(res, 200, { accounts: Object.values(bankAccounts) });
      }
      if (pathname === '/api/test-cards') {
        return jsonResponse(res, 200, {
          cards: Object.entries(CARD_BEHAVIORS).map(([number, info]) => ({
            number, ...info
          }))
        });
      }
      const txnMatch = pathname.match(/^\/api\/transactions\/(.+)$/);
      if (txnMatch) {
        const txn = transactions.find(t => t.id === txnMatch[1]);
        return txn ? jsonResponse(res, 200, txn) : jsonResponse(res, 404, { error: 'Not found' });
      }
    }

    // POST endpoints
    if (req.method === 'POST') {
      const body = await parseBody(req);

      if (pathname === '/api/pay/card') {
        const result = await processCardPayment(body);
        return jsonResponse(res, result.error ? 400 : 201, result);
      }
      if (pathname === '/api/pay/wallet') {
        const result = await processWalletPayment(body);
        return jsonResponse(res, result.error ? 400 : 201, result);
      }
      if (pathname === '/api/pay/bank') {
        const result = await processBankTransfer(body);
        return jsonResponse(res, result.error ? 400 : 201, result);
      }
      if (pathname === '/api/refund') {
        const result = await processRefund(body);
        return jsonResponse(res, result.error ? 400 : 201, result);
      }
      if (pathname === '/api/chargeback') {
        const result = await processChargeback(body);
        return jsonResponse(res, result.error ? 400 : 201, result);
      }
      if (pathname === '/api/settle') {
        const result = await settleTransaction(body.transactionId);
        return jsonResponse(res, result.error ? 400 : 200, result);
      }
      if (pathname === '/api/authenticate') {
        const result = await authenticateTransaction(body.transactionId);
        return jsonResponse(res, result.error ? 400 : 200, result);
      }
      if (pathname === '/api/reset') {
        transactions.length = 0;
        // Reset wallets and accounts
        wallets['wallet-alice'].balance = 5000;
        wallets['wallet-bob'].balance = 2500;
        bankAccounts['bank-checking'].balance = 15000;
        bankAccounts['bank-savings'].balance = 42000;
        return jsonResponse(res, 200, { message: 'All data reset' });
      }
    }

    return jsonResponse(res, 404, { error: 'API route not found' });
  }

  // Serve static files from /public
  let filePath;
  if (pathname === '/' || pathname === '/index.html') {
    filePath = path.join(__dirname, '..', 'public', 'index.html');
  } else {
    filePath = path.join(__dirname, '..', 'public', pathname);
  }

  const ext = path.extname(filePath);
  const mimeTypes = {
    '.html': 'text/html',
    '.js':   'application/javascript',
    '.css':  'text/css',
    '.json': 'application/json',
    '.png':  'image/png',
    '.svg':  'image/svg+xml',
    '.ico':  'image/x-icon',
  };

  try {
    const content = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'text/plain' });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
}

// ─── Start server ────────────────────────────────────────────────────
const PORT = process.env.PORT || 4000;
const server = http.createServer(handleRequest);
server.listen(PORT, () => {
  console.log(`\n  🚀 Payment Simulator running at http://localhost:${PORT}\n`);
  console.log('  Test card numbers:');
  console.log('    4242 4242 4242 4242  →  Success');
  console.log('    4000 0000 0000 0002  →  Declined');
  console.log('    4000 0000 0000 9995  →  Insufficient funds');
  console.log('    4000 0000 0000 3220  →  3D Secure required');
  console.log('    4000 0000 0000 0119  →  Processing error');
  console.log('');
});
