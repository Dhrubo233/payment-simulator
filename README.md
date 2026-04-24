# ⚡ Payment Simulator

An interactive payment gateway simulator built with Node.js and React. Test card payments, wallet transfers, bank transfers, refunds, and chargebacks — all in your browser with zero external dependencies.

## Tech Stack

- **Node.js** — Backend server using the built-in `http` module (zero npm dependencies)
- **React 18** — Frontend UI loaded via CDN
- **Babel** — In-browser JSX compilation via CDN
- **Vanilla CSS** — Custom styling with Apple-inspired design
- **Google Fonts (Inter)** — Typography

## Features

- **Card Payments** — 8 test card numbers simulating success, decline, insufficient funds, expired card, bad CVC, processing errors, and 3D Secure
- **Wallet Payments** — Simulated digital wallets with real-time balance tracking
- **Bank Transfers** — ACH-style transfers with pending → settlement flow
- **Refunds** — Full or partial refunds with balance restoration
- **Chargebacks** — File disputes with multiple reason codes
- **3D Secure** — Simulated authentication flow
- **Step-by-Step Checkout** — Apple-style checkout flow with progress indicator
- **Transaction Timeline** — Visual step-by-step history for every transaction
- **Order Summary** — Live sidebar with subtotal, fees, and total
- **Toast Notifications** — Real-time feedback on every action

## Quick Start

```bash
node server/index.js
```

Open **http://localhost:4000** in your browser. No `npm install` needed.

## Test Cards

| Card Number            | Result              |
|------------------------|---------------------|
| `4242 4242 4242 4242`  | Success (Visa)      |
| `5555 5555 5555 4444`  | Success (Mastercard)|
| `3782 8224 6310 005`   | Success (Amex)      |
| `4000 0000 0000 0002`  | Declined            |
| `4000 0000 0000 9995`  | Insufficient funds  |
| `4000 0000 0000 0069`  | Expired card        |
| `4000 0000 0000 0127`  | Incorrect CVC       |
| `4000 0000 0000 3220`  | 3D Secure required  |
| `4000 0000 0000 0119`  | Processing error    |

## API Endpoints

| Method | Endpoint             | Description                  |
|--------|----------------------|------------------------------|
| POST   | `/api/pay/card`      | Process a card payment       |
| POST   | `/api/pay/wallet`    | Process a wallet payment     |
| POST   | `/api/pay/bank`      | Process a bank transfer      |
| POST   | `/api/refund`        | Refund a transaction         |
| POST   | `/api/chargeback`    | File a chargeback            |
| POST   | `/api/settle`        | Settle a pending transfer    |
| POST   | `/api/authenticate`  | Complete 3D Secure auth      |
| GET    | `/api/transactions`  | List all transactions        |
| GET    | `/api/wallets`       | List wallets and balances    |
| GET    | `/api/bank-accounts` | List bank accounts           |
| GET    | `/api/test-cards`    | List test card behaviors     |
| POST   | `/api/reset`         | Reset all data               |

## License

MIT
