# Paycrypt 🔒

**Confidential on-chain payroll powered by Zama's Fully Homomorphic Encryption (FHE)**

Paycrypt lets employers send salary payments directly on-chain without ever exposing the amounts. Salaries are encrypted client-side before hitting the blockchain — the plaintext is never visible to the chain, the server, or any explorer. Employees receive their cUSDC, and only they can decrypt the amount they were paid.

Built on **Zama FHEVM**, deployed on **Ethereum Sepolia**.

---

## Table of Contents

- [Overview](#overview)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Smart Contracts](#smart-contracts)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Deployment](#deployment)
- [Key Flows](#key-flows)
- [API Reference](#api-reference)
- [Contract Addresses (Sepolia)](#contract-addresses-sepolia)

---

## Overview

Traditional payroll systems expose salary data to servers, databases, and in the case of on-chain systems — to every blockchain explorer. Paycrypt eliminates this by running payroll computations entirely on **encrypted values** using Fully Homomorphic Encryption.

**What makes it different:**
- Salary amounts are encrypted client-side using the Zama FHE relayer SDK before any transaction is signed
- Smart contracts store and transfer `euint64` encrypted handles — the plaintext never exists on-chain
- Employees receive cUSDC (confidential USDC) and can reveal their own balance by signing an EIP-712 request — no one else can
- The employer funds a payroll treasury with wrapped cUSDC; individual payment amounts remain hidden

---

## Tech Stack

| Layer | Technology |
|---|---|
| FHE | [Zama FHEVM](https://docs.zama.ai/fhevm) · `@fhevm/solidity` v0.9+ · `@zama-fhe/relayer-sdk` v0.4.2 |
| Smart Contracts | Solidity 0.8.24 · Hardhat · OpenZeppelin |
| Frontend | React 18 · Vite · Tailwind CSS · wagmi v2 · viem v2 · RainbowKit |
| Backend | Express.js · better-sqlite3 · dotenv |
| Network | Ethereum Sepolia Testnet |
| Wallet | MetaMask / any WalletConnect-compatible wallet |

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    FRONTEND (React + Vite)               │
│                                                         │
│  Navbar · Home · Dashboard · Payments · Privacy Bridge  │
│                                                         │
│  useFhevm.js ──► Zama Relayer SDK ──► FHE encrypt/decrypt│
│  wagmi/viem   ──► MetaMask         ──► Contract calls    │
└────────────────────────┬────────────────────────────────┘
                         │ HTTP
              ┌──────────▼──────────┐
              │  EXPRESS BACKEND    │
              │  Port 3001          │
              │                     │
              │  SQLite DB          │
              │  - payments         │
              │  - received_payments│
              │                     │
              │  eth_getLogs scan   │
              │  (Alchemy Sepolia)  │
              └──────────┬──────────┘
                         │
┌────────────────────────▼────────────────────────────────┐
│                ETHEREUM SEPOLIA                          │
│                                                         │
│  ConfidentialUSDC ──── wrap/unwrap USDC ↔ cUSDC         │
│  ConfidentialPayroll ─ fundPayroll / payEmployee        │
│                        treasuryBalance (plain uint256)  │
└─────────────────────────────────────────────────────────┘
```

---

## Project Structure

```
paycrypt/
├── contracts/                    # Hardhat project
│   ├── contracts/
│   │   ├── ConfidentialUSDC.sol  # FHE ERC-20 wrapper
│   │   └── ConfidentialPayroll.sol
│   ├── scripts/
│   │   └── deploy.js             # Deploys + writes deployments.json
│   └── hardhat.config.js
│
├── frontend/                     # Vite + React
│   ├── src/
│   │   ├── pages/
│   │   │   ├── Home.jsx
│   │   │   ├── Dashboard.jsx
│   │   │   ├── Payments.jsx      # Single + batch payment flows
│   │   │   └── WrapUSDC.jsx      # Privacy Bridge
│   │   ├── components/
│   │   │   ├── Navbar.jsx
│   │   │   └── Footer.jsx
│   │   ├── utils/
│   │   │   └── useFhevm.js       # FHE hook (encrypt/decrypt)
│   │   └── contracts/
│   │       ├── index.js          # Auto-generated on deploy
│   │       ├── deployments.json  # Addresses + deploy block
│   │       ├── ConfidentialUSDC.json
│   │       └── ConfidentialPayroll.json
│   ├── vite.config.js            # COOP/COEP headers for FHE WASM
│   └── .env
│
└── backend/                      # Express API
    ├── server.js
    ├── package.json
    └── .env
```

---

## Smart Contracts

### ConfidentialUSDC

Wraps standard ERC-20 USDC into an FHE-encrypted token (`cUSDC`).

| Function | Description |
|---|---|
| `wrap(uint256 amount)` | Deposits USDC, mints encrypted cUSDC balance |
| `unwrap(uint256 amount)` | Burns cUSDC, withdraws plain USDC |
| `internalTransfer(from, to, euint64)` | Called by authorised contracts (payroll) |
| `encBalanceOf(address)` | Returns the encrypted handle for a wallet |
| `authoriseCaller(address)` | Owner-only — grants a contract transfer rights |

### ConfidentialPayroll

Manages the salary treasury and payment distribution.

| Function | Description |
|---|---|
| `fundPayroll(uint256 amount)` | Transfers cUSDC from caller's wallet into the treasury |
| `addEmployee(address, euint64, bytes, uint64)` | Registers employee with encrypted salary |
| `payEmployee(address)` | Transfers encrypted salary from treasury to employee |
| `runPayroll()` | Pays all active employees in one call |
| `treasuryBalance()` | Returns plain-text treasury balance for UI display |

---

## Getting Started

### Prerequisites

- Node.js 18+
- MetaMask with Sepolia ETH ([faucet](https://sepoliafaucet.com))
- Sepolia USDC from the Circle testnet faucet

### 1. Clone and install

```bash
git clone https://github.com/your-username/paycrypt.git
cd paycrypt

# Install contract dependencies
cd contracts && npm install

# Install frontend dependencies
cd ../frontend && npm install

# Install backend dependencies
cd ../backend && npm install
```

### 2. Configure environment variables

**`frontend/.env`**
```env
VITE_API_URL=http://localhost:3001
```

**`backend/.env`**
```env
PORT=3001
SEPOLIA_RPC_URL=https://eth-sepolia.g.alchemy.com/v2/YOUR_ALCHEMY_KEY
```

**`contracts/.env`**
```env
PRIVATE_KEY=your_deployer_wallet_private_key
ALCHEMY_SEPOLIA_URL=https://eth-sepolia.g.alchemy.com/v2/YOUR_ALCHEMY_KEY
ETHERSCAN_API_KEY=your_etherscan_api_key
```

### 3. Deploy contracts

```bash
cd contracts
npx hardhat run scripts/deploy.js --network sepolia
```

This will:
- Deploy `ConfidentialUSDC` and `ConfidentialPayroll`
- Call `authoriseCaller(payrollAddress)` automatically
- Write all addresses + the deploy block number to `frontend/src/contracts/deployments.json`
- Write updated `index.js` with ABIs

### 4. Start the backend

```bash
cd backend
npm start
# Payroll API running on http://localhost:3001
```

### 5. Start the frontend

```bash
cd frontend
npm run dev
# App running on http://localhost:5173
```

---

## Environment Variables

| Variable | Location | Description |
|---|---|---|
| `VITE_API_URL` | `frontend/.env` | Backend API base URL |
| `PORT` | `backend/.env` | Express server port (default: 3001) |
| `SEPOLIA_RPC_URL` | `backend/.env` | Alchemy RPC for event log scanning |
| `PRIVATE_KEY` | `contracts/.env` | Deployer wallet private key |
| `ALCHEMY_SEPOLIA_URL` | `contracts/.env` | RPC for Hardhat |
| `ETHERSCAN_API_KEY` | `contracts/.env` | For contract verification |

---

## Deployment

### Vite config (required for FHE WASM)

The frontend **must** serve with these headers for the Zama SDK's WebAssembly threads to work:

```js
// vite.config.js
server: {
  headers: {
    'Cross-Origin-Opener-Policy':   'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
  }
}
```

For production deployment (Vercel, Netlify, etc.) add equivalent headers in your platform config.

### Vercel (frontend)

```json
// vercel.json
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Cross-Origin-Opener-Policy",   "value": "same-origin"    },
        { "key": "Cross-Origin-Embedder-Policy", "value": "require-corp"   }
      ]
    }
  ]
}
```

---

## Key Flows

### Wrap USDC → cUSDC (Privacy Bridge)
1. Approve `ConfidentialUSDC` to spend your USDC
2. Call `wrap(amount)` — USDC moves to the contract, your cUSDC balance is created as an encrypted on-chain value

### Fund Payroll Treasury
1. Ensure you have cUSDC in your wallet
2. Click **Fund Payroll** on the Dashboard
3. Call `fundPayroll(amount)` — moves cUSDC from your wallet into the contract treasury

### Send a Single Payment
1. Enter recipient address and salary amount
2. Frontend encrypts the amount via Zama FHE relayer SDK (`encryptAmount`)
3. `addEmployee(address, encHandle, inputProof, plainSalary)` — registers the employee with their encrypted salary
4. `payEmployee(address)` — transfers cUSDC from treasury to employee (no encryption at this step)

### Batch Payroll
1. Upload an Excel/CSV with columns `address`, `amount` (and optional `name`)
2. Each row goes through the single payment flow sequentially
3. Up to 50 rows per batch

### Reveal Your Balance (Employee)
1. Click 👁 **Reveal balance** on the Dashboard
2. Sign an EIP-712 typed message — this authorises the Zama relayer to re-encrypt your balance under your ephemeral keypair
3. Balance is decrypted locally and displayed — the plaintext never leaves your browser

---

## API Reference

The Express backend persists payment history and scans on-chain events.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/payments/:wallet` | Fetch sent payment history for a wallet |
| `POST` | `/api/payments` | Save a new sent payment record |
| `DELETE` | `/api/payments/:wallet` | Clear sent history for a wallet |
| `GET` | `/api/received/:wallet` | Fetch received payments (scans chain + returns cache) |
| `POST` | `/api/received` | Save a received payment record |
| `GET` | `/api/health` | Health check |

---

## Contract Addresses (Sepolia)

| Contract | Address |
|---|---|
| Underlying USDC | `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` |
| ConfidentialUSDC (cUSDC) | `0x774A8C40eD6a171a68d913fd710F55414086dda8` |
| ConfidentialPayroll | `0x1E8CdB3aa6721BB4E0543e03870E00C3E6E340cE` |
| Payroll Deploy Block | `10452096` |

---

## Notes

- The Alchemy free tier limits `eth_getLogs` to a **10-block range** per request. The backend handles this by scanning in 10-block chunks with a 150ms delay between requests
- FHE operations (encryption, decryption) require a relayer round-trip and take a few seconds — this is expected
- The `plainSalary` param in `addEmployee` is used only for treasury accounting (`treasuryBalance` tracking) — it does not affect the on-chain encrypted salary in any way
- Every redeploy writes a new `payrollDeployBlock` to `deployments.json` — the frontend reads this automatically so event scanning always starts from the right block

---

## License

MIT