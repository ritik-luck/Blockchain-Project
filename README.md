# 🔐 CrossChain Escrow

> A cross-chain escrow system using **Hash Time-Locked Contracts (HTLC)** for secure, trustless transactions between Ethereum and Polygon networks.

![Solidity](https://img.shields.io/badge/Solidity-0.8.28-363636?logo=solidity)
![Hardhat](https://img.shields.io/badge/Hardhat-2.28-yellow?logo=hardhat)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![Tests](https://img.shields.io/badge/Tests-47%20Passing-brightgreen)
![License](https://img.shields.io/badge/License-MIT-blue)

---

## 📋 Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Smart Contracts](#smart-contracts)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Usage Guide](#usage-guide)
- [Testing](#testing)
- [Deployment](#deployment)
- [Security Considerations](#security-considerations)

---

## Overview

CrossChain Escrow enables **trustless, atomic cross-chain swaps** between Ethereum (Sepolia) and Polygon (Amoy) testnets. It uses Hash Time-Locked Contracts to ensure either both parties get their funds, or both get refunded — no intermediary needed.

### How It Works (In 30 Seconds)

```
Alice (Ethereum) wants to swap 1 ETH ↔ Bob (Polygon) wants to swap 500 POL

1. Alice generates a secret & hashlock (hash of secret)
2. Alice locks 1 ETH on Ethereum with the hashlock → HTLC created
3. Bob sees the hashlock, locks 500 POL on Polygon → matching HTLC created
4. Alice claims 500 POL on Polygon (reveals secret) → secret is now public
5. Bob uses revealed secret to claim 1 ETH on Ethereum → swap complete!

Timeout safety: If either party fails to act, funds auto-refund after timelock expiry.
```

---

## Features

### Core Features
- **🔒 Hash Time-Locked Contracts** — Lock funds with a cryptographic hashlock and timelock
- **🔑 Secret-Based Claiming** — Receiver claims funds by revealing the preimage (secret)
- **⏱️ Automatic Refunds** — Sender reclaims funds if the timelock expires
- **🏭 Factory Pattern** — EscrowFactory tracks and indexes all escrow contracts per user
- **⛓️ Cross-Chain Coordination** — CrossChainMessenger ties paired HTLCs across chains
- **🪙 ERC-20 Token Support** — EscrowVault enables HTLC for any ERC-20 token

### Frontend Features
- **🌐 MetaMask Integration** — Connect wallet, auto-detect network
- **📊 Dashboard Statistics** — Total escrows, active locks, volume overview
- **📝 Activity Feed** — Real-time transaction history with status badges
- **🎨 Glassmorphic Dark UI** — Premium design with animations
- **🔔 Toast Notifications** — Real-time feedback for all operations

### Security Features
- **No Intermediaries** — Fully trustless, on-chain execution
- **Atomic Execution** — Both sides complete or neither does
- **Hashlock Verification** — On-chain SHA-256 hash + secret verification
- **Access Control** — Role-based modifiers on all state-changing functions
- **Reentrancy Safety** — State updated before external calls

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                      Frontend (Next.js)                       │
│        MetaMask → ethers.js → Contract Interaction           │
└──────────────┬──────────────────────────────┬────────────────┘
               │                              │
    ┌──────────▼──────────┐        ┌──────────▼──────────┐
    │  Ethereum Sepolia    │        │   Polygon Amoy       │
    │  ┌────────────────┐  │        │  ┌────────────────┐  │
    │  │   HTLC.sol     │  │        │  │   HTLC.sol     │  │
    │  │  (ETH Escrow)  │  │        │  │  (POL Escrow)  │  │
    │  └───────┬────────┘  │        │  └───────┬────────┘  │
    │  ┌───────▼────────┐  │        │  ┌───────▼────────┐  │
    │  │ EscrowFactory  │  │        │  │ EscrowFactory  │  │
    │  │  (Indexing)    │  │        │  │  (Indexing)    │  │
    │  └────────────────┘  │        │  └────────────────┘  │
    │  ┌────────────────┐  │        │  ┌────────────────┐  │
    │  │ EscrowVault    │  │        │  │ EscrowVault    │  │
    │  │  (ERC-20)      │  │        │  │  (ERC-20)      │  │
    │  └────────────────┘  │        │  └────────────────┘  │
    └──────────┬───────────┘        └──────────┬───────────┘
               │                               │
    ┌──────────▼───────────────────────────────▼───────────┐
    │              CrossChainMessenger.sol                   │
    │         (Swap Coordination & Lifecycle Tracking)       │
    └──────────────────────────────────────────────────────┘
```

> 🔗 See [ARCHITECTURE.md](./ARCHITECTURE.md) for detailed diagrams and flow.

---

## Smart Contracts

| Contract | Purpose | Key Functions |
|----------|---------|---------------|
| **HTLC.sol** | Core ETH escrow with hashlock + timelock | `lock()`, `claim()`, `refund()` |
| **EscrowFactory.sol** | Factory pattern for tracking escrows | `createEscrow()`, `getSenderContracts()` |
| **CrossChainMessenger.sol** | Cross-chain swap coordinator | `initiateSwap()`, `recordSourceLock()`, `completeSwap()` |
| **EscrowVault.sol** | ERC-20 token escrow | `lockTokens()`, `claimTokens()`, `refundTokens()` |

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Smart Contracts** | Solidity 0.8.28, OpenZeppelin patterns |
| **Development** | Hardhat 2.28, TypeScript, Ethers.js v6 |
| **Testing** | Mocha, Chai, Hardhat Network Helpers |
| **Frontend** | Next.js 16, React 19, Tailwind CSS 4 |
| **Wallet** | MetaMask (EIP-1193 provider) |
| **Networks** | Ethereum Sepolia, Polygon Amoy, Hardhat Local |

---

## Project Structure

```
CrossChainEscrow/
├── contracts/
│   ├── HTLC.sol                    # Core Hash Time-Locked Contract
│   ├── EscrowFactory.sol           # Factory for escrow tracking
│   ├── CrossChainMessenger.sol     # Cross-chain swap coordinator
│   ├── EscrowVault.sol             # ERC-20 token escrow
│   └── mocks/
│       └── MockToken.sol           # ERC-20 mock for testing
├── test/
│   ├── HTLC.test.ts                # 8 tests
│   ├── EscrowFactory.test.ts       # 9 tests
│   ├── CrossChainMessenger.test.ts  # 15 tests
│   └── EscrowVault.test.ts         # 15 tests
├── scripts/
│   └── deploy.ts                   # Deployment script
├── frontend/
│   └── src/
│       ├── app/
│       │   ├── page.tsx            # Main dApp interface
│       │   ├── layout.tsx          # Root layout
│       │   └── globals.css         # Design system
│       └── abi/
│           └── HTLC.json           # Contract ABI + address
├── deployments/                    # Deployment records
├── hardhat.config.ts               # Network & compiler config
├── ARCHITECTURE.md                 # Detailed architecture docs
├── PROJECT_REPORT.md               # Full project report
└── README.md                       # This file
```

---

## Getting Started

### Prerequisites

- **Node.js** v18+
- **MetaMask** browser extension
- **Git**

### Installation

```bash
# Clone the repository
git clone <repo-url>
cd CrossChainEscrow

# Install backend dependencies
npm install

# Install frontend dependencies
cd frontend && npm install && cd ..

# Create environment file
cp .env.example .env
# Edit .env with your private key and RPC URLs
```

### Quick Start (Local Development)

```bash
# Terminal 1: Start local blockchain
npx hardhat node

# Terminal 2: Deploy contracts
npx hardhat run scripts/deploy.ts --network localhost

# Terminal 3: Start frontend
cd frontend && npm run dev
```

Visit `http://localhost:3000` and connect MetaMask to `localhost:8545`.

---

## Usage Guide

### Creating an Escrow

1. **Connect MetaMask** to the supported network
2. Click **"Create Escrow"** tab
3. **Generate a secret** — save it securely, share only with the receiver
4. Enter the **receiver address**, **amount**, and **timelock duration**
5. Click **"Lock Funds in Escrow"** → confirm in MetaMask
6. Copy the **Contract ID** and share it with the receiver along with the secret

### Claiming Funds (Receiver)

1. Go to the **"Manage Escrow"** tab
2. Enter the **Contract ID** and click **Search**
3. Enter the **secret** provided by the sender
4. Click **"Claim"** → funds transfer to your wallet

### Refunding (Sender)

1. Wait for the **timelock to expire**
2. Go to **"Manage Escrow"** → enter the Contract ID
3. Click **"Refund Funds"** → original funds returned

---

## Testing

```bash
# Run all 47 tests
npx hardhat test

# Run with gas reporting
REPORT_GAS=true npx hardhat test

# Run specific test file
npx hardhat test test/HTLC.test.ts
npx hardhat test test/EscrowFactory.test.ts
npx hardhat test test/CrossChainMessenger.test.ts
npx hardhat test test/EscrowVault.test.ts
```

### Test Coverage Summary

| Contract | Tests | Description |
|----------|-------|-------------|
| HTLC | 8 | Lock, claim, refund, edge cases |
| EscrowFactory | 9 | Factory creation, tracking, details |
| CrossChainMessenger | 15 | Swap lifecycle, access control, views |
| EscrowVault | 15 | ERC-20 lock/claim/refund, approvals |
| **Total** | **47** | **All passing ✅** |

---

## Deployment

### Deploy to Sepolia

```bash
npx hardhat run scripts/deploy.ts --network sepolia
```

### Deploy to Polygon Amoy

```bash
npx hardhat run scripts/deploy.ts --network amoy
```

### Environment Variables

```env
PRIVATE_KEY=your_wallet_private_key
SEPOLIA_RPC_URL=https://rpc.sepolia.org
AMOY_RPC_URL=https://rpc-amoy.polygon.technology
```

---

## Security Considerations

| Concern | Mitigation |
|---------|-----------|
| **Reentrancy** | State updated before external calls (checks-effects-interactions) |
| **Timelock Safety** | Destination timelock always shorter than source (prevents double-spend) |
| **Hash Collision** | SHA-256 used for hashlocks (256-bit security) |
| **Access Control** | Modifiers enforce sender/receiver/participant roles |
| **Front-Running** | Contract ID derivation includes sender/receiver/amount/timelock |

---

<p align="center">
  Built with ❤️ using Hardhat, Solidity, and Next.js
</p>
