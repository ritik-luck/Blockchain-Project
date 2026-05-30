# CrossChain Escrow — Project Report

## 1. Abstract

CrossChain Escrow is a decentralized application (dApp) that facilitates trustless, atomic cross-chain transactions using Hash Time-Locked Contracts (HTLCs). The system enables two parties on different blockchain networks (Ethereum and Polygon) to exchange assets without relying on any centralized intermediary. The project implements four Solidity smart contracts, a comprehensive test suite of 47 tests, and a modern Next.js-based frontend with MetaMask integration. This report provides a detailed description of the system design, implementation, testing, and features.

---

## 2. Introduction

### 2.1 Problem Statement

Cross-chain asset transfers between different blockchains present a fundamental trust problem. Traditional bridges introduce centralized points of failure and trust assumptions. Users need a mechanism to atomically exchange assets across chains where either both parties receive their funds, or neither does — without any intermediary.

### 2.2 Proposed Solution

Hash Time-Locked Contracts (HTLCs) provide a cryptographic mechanism for trustless exchange:

- **Hash Locks** ensure that funds can only be claimed by someone who knows a secret (preimage of a hash)
- **Time Locks** ensure that funds can be refunded if the transaction is not completed within a deadline
- **Atomic Execution** is achieved by linking two HTLCs on different chains with the same hashlock

### 2.3 Objectives

1. Implement a secure HTLC smart contract for native ETH escrow
2. Extend the system with a factory pattern for escrow tracking and discovery
3. Build a cross-chain swap coordinator for managing paired HTLCs
4. Add ERC-20 token support for arbitrary token escrows
5. Develop a premium frontend dApp with wallet integration
6. Achieve comprehensive test coverage across all contracts

---

## 3. Literature Review & Background

### 3.1 Hash Time-Locked Contracts

HTLCs were first proposed in the context of the Lightning Network (Poon & Dryja, 2016) for Bitcoin payment channels. The concept has since been adapted for cross-chain atomic swaps. An HTLC requires two conditions for fund release:

1. **Hashlock**: The claimant must provide a value (`secret`) whose hash matches a pre-committed hash (`hashlock = SHA256(secret)`)
2. **Timelock**: The transaction must occur before a specified Unix timestamp

### 3.2 Atomic Swaps

An atomic swap uses paired HTLCs on two different chains sharing the same hashlock. The key insight is that revealing the secret to claim on one chain makes it publicly visible, enabling the counterparty to claim on the other chain.

### 3.3 ERC-20 Standard

The ERC-20 token standard (EIP-20) defines a common interface for fungible tokens on EVM-compatible chains. By supporting ERC-20 tokens, the escrow system can handle any tokenized asset, not just native cryptocurrency.

---

## 4. System Design

### 4.1 Architecture Overview

The system follows a layered architecture:

| Layer | Components | Responsibility |
|-------|-----------|---------------|
| **Presentation** | Next.js Frontend, MetaMask | User interaction, wallet signing |
| **Contract** | HTLC, EscrowFactory, EscrowVault | On-chain escrow logic |
| **Coordination** | CrossChainMessenger | Cross-chain swap lifecycle |
| **Network** | Ethereum Sepolia, Polygon Amoy | Transaction execution |

### 4.2 Smart Contract Design

#### 4.2.1 HTLC.sol — Core Escrow Contract

The core contract manages ETH escrows using a struct-based storage pattern:

```solidity
struct LockDetails {
    address sender;      // Who locked the funds
    address receiver;    // Who can claim with the secret
    uint256 amount;      // Amount of ETH locked (in wei)
    bytes32 hashlock;    // SHA-256 hash of the secret
    uint256 timelock;    // Unix timestamp for expiry
    bool withdrawn;      // Has the receiver claimed?
    bool refunded;       // Has the sender refunded?
}
```

**Key Design Decisions:**
- Contract IDs are derived deterministically via `sha256(sender, receiver, amount, hashlock, timelock)`
- `sha256` used for hashlock verification (compatible across chains)
- State flags (`withdrawn`/`refunded`) prevent double-spending
- Modifiers enforce access control and state preconditions

#### 4.2.2 EscrowFactory.sol — Factory & Indexing

The factory wraps the HTLC contract and adds indexing:

- `senderContracts[address]` → all escrow IDs created by a sender
- `receiverContracts[address]` → all escrow IDs where address is receiver
- `allContractIds[]` → global escrow enumeration
- `isFactoryContract[id]` → quick existence check

This enables the frontend to efficiently query a user's escrow history.

#### 4.2.3 CrossChainMessenger.sol — Swap Coordinator

Manages the lifecycle of cross-chain swaps with a state machine:

```
INITIATED → SOURCE_LOCKED → DEST_LOCKED → COMPLETED
                                        ↘ REFUNDED
```

Key constraints:
- Destination timelock must be **shorter** than source timelock
- Only the initiator can record the source lock
- Only the counterparty can record the destination lock
- Each hashlock can only be used once

#### 4.2.4 EscrowVault.sol — ERC-20 Token Support

Mirrors the HTLC pattern but for ERC-20 tokens:
- Uses `IERC20.transferFrom()` to pull tokens from sender (requires prior approval)
- Uses `IERC20.transfer()` to send tokens on claim/refund
- Maintains separate indexing for token locks

### 4.3 Frontend Design

The frontend is a single-page Next.js application with:

- **Client-side rendering** (`"use client"`) for wallet interactions
- **ethers.js v6** for contract interaction via MetaMask
- **Two-tab layout**: Create Escrow | Manage Escrow
- **Real-time countdown** timer for active timelocks
- **Toast notification** system for user feedback

---

## 5. Implementation Details

### 5.1 Development Environment

| Tool | Version | Purpose |
|------|---------|---------|
| Solidity | 0.8.28 | Smart contract language |
| Hardhat | 2.28.6 | Development framework |
| TypeScript | 5.9.3 | Type-safe scripting |
| Ethers.js | 6.16.0 | Blockchain interaction library |
| Next.js | 16.1.7 | Frontend framework |
| React | 19.2.3 | UI component library |
| Chai | 4.5.0 | Test assertion library |

### 5.2 Contract Deployment

The deployment script (`deploy.ts`) automates:
1. Contract compilation and deployment
2. Saving deployment info (address, chain, deployer, timestamp) to `deployments/`
3. Copying ABI + address to `frontend/src/abi/` for frontend consumption

### 5.3 Network Configuration

```typescript
networks: {
    hardhat:  { chainId: 31337 },
    sepolia:  { url: SEPOLIA_RPC_URL,  chainId: 11155111 },
    amoy:     { url: AMOY_RPC_URL,     chainId: 80002 },
}
```

### 5.4 Security Patterns Used

1. **Checks-Effects-Interactions**: State is updated before external calls to prevent reentrancy
2. **Modifier-Based Access Control**: `contractExists`, `claimable`, `refundable`, `onlySwapParticipant`
3. **Deterministic IDs**: Contract IDs prevent collisions via multi-field hashing
4. **Timelock Ordering**: Destination timelock must be shorter, preventing scenarios where one party can claim without allowing the other to

---

## 6. Features

### 6.1 Functional Features

| Feature | Description |
|---------|-------------|
| **ETH Escrow** | Lock and release ETH using hashlocks and timelocks |
| **ERC-20 Escrow** | Lock and release any ERC-20 token |
| **Cross-Chain Swaps** | Coordinate paired HTLCs across chains |
| **Escrow Tracking** | Query escrows by sender, receiver, or global index |
| **Secret Generation** | Cryptographically secure random secret + SHA-256 hash |
| **Real-Time Countdown** | Live countdown timer for active escrows |
| **Wallet Integration** | MetaMask connection with account/chain change detection |
| **Multi-Network** | Support for Hardhat, Sepolia, and Amoy networks |

### 6.2 Non-Functional Features

| Feature | Description |
|---------|-------------|
| **Trustless** | No intermediary or centralized authority required |
| **Atomic** | Either both sides complete or neither does |
| **Auditable** | All state changes emit events for off-chain indexing |
| **Gas Optimized** | Solidity optimizer enabled (200 runs) |
| **Type-Safe** | Full TypeScript for tests and scripts |
| **Responsive** | Frontend works across different viewport sizes |

---

## 7. Testing

### 7.1 Test Summary

All 47 tests pass successfully:

| Test Suite | Count | Focus Areas |
|-----------|-------|-------------|
| HTLC.test.ts | 8 | Lock creation, claim with secret, wrong secret, timelock expiry, refund, double-spend prevention |
| EscrowFactory.test.ts | 9 | Factory deployment, escrow creation, user tracking, detail retrieval, multi-escrow indexing |
| CrossChainMessenger.test.ts | 15 | Swap initiation, self-swap prevention, same-chain rejection, timelock ordering, lifecycle states, access control, hashlock lookup |
| EscrowVault.test.ts | 15 | Token locking, allowance checks, claim with secret, timelock expiry, refund, double-claim prevention, user tracking |

### 7.2 Key Test Scenarios

**Happy Path (HTLC):**
1. Buyer locks 1 ETH with hashlock and 1-hour timelock
2. Seller provides the correct secret
3. Funds transfer to seller, `withdrawn = true`
4. Seller balance increases by exactly 1 ETH minus gas

**Security Tests:**
- Wrong secret → transaction reverts with "Hashlock does not match"
- Claim after timelock → reverts with "Timelock expired"
- Double withdrawal → reverts with "Already withdrawn"
- Double refund → reverts with "Already refunded"
- Refund before timelock → reverts with "Timelock not yet expired"

**Cross-Chain Lifecycle:**
- Full state progression: INITIATED → SOURCE_LOCKED → DEST_LOCKED → COMPLETED
- Non-participant rejection at every stage
- Refund available from any non-terminal state

---

## 8. Cross-Chain Swap Protocol

### 8.1 Protocol Steps

| Step | Actor | Action | Chain |
|------|-------|--------|-------|
| 1 | Alice | Generate `secret`, compute `hashlock = SHA256(secret)` | Off-chain |
| 2 | Alice | `initiateSwap(Bob, hashlock, amounts, timelocks)` | Coordinator |
| 3 | Alice | `lock(Bob, hashlock, timelockA)` with 1 ETH | Chain A |
| 4 | Alice | `recordSourceLock(swapId, htlcId_A)` | Coordinator |
| 5 | Bob | Verifies source lock, then `lock(Alice, hashlock, timelockB)` with 500 POL | Chain B |
| 6 | Bob | `recordDestLock(swapId, htlcId_B)` | Coordinator |
| 7 | Alice | `claim(htlcId_B, secret)` — receives 500 POL | Chain B |
| 8 | Bob | Reads secret from Chain B event, `claim(htlcId_A, secret)` — receives 1 ETH | Chain A |
| 9 | Either | `completeSwap(swapId)` | Coordinator |

### 8.2 Safety Guarantees

- **Atomicity**: If Alice reveals the secret on Chain B, Bob can always claim before the longer timelock on Chain A
- **Refund Safety**: If Alice never reveals the secret, both parties can refund after their respective timelocks
- **No Double Spend**: `withdrawn` and `refunded` flags prevent re-execution

---

## 9. Conclusion

CrossChain Escrow successfully demonstrates a complete implementation of cross-chain atomic swaps using Hash Time-Locked Contracts. The system achieves:

- ✅ Trustless execution without intermediaries
- ✅ Atomic guarantees (both succeed or both refund)
- ✅ Support for both native ETH and ERC-20 tokens
- ✅ Comprehensive tracking and indexing via factory pattern
- ✅ Cross-chain swap coordination with lifecycle management
- ✅ Premium frontend with wallet integration
- ✅ 47 passing tests with full coverage of happy paths and edge cases

---

## 10. Future Scope

1. **Multi-token Swaps** — Support swapping multiple tokens in a single atomic transaction
2. **ERC-721 (NFT) Support** — Extend EscrowVault for non-fungible tokens
3. **Relay Integration** — Integrate with cross-chain message relayers (e.g., LayerZero, Axelar)
4. **Order Book** — Decentralized order matching for swap discovery
5. **Gas Optimization** — Use EIP-1167 minimal proxies for factory-deployed contracts
6. **Formal Verification** — Mathematically prove safety properties of the swap protocol
7. **Mainnet Deployment** — Deploy to Ethereum and Polygon mainnets after security audit

---

## 11. References

1. Poon, J., & Dryja, T. (2016). *The Bitcoin Lightning Network: Scalable Off-Chain Instant Payments*
2. Herlihy, M. (2018). *Atomic Cross-Chain Swaps*. ACM PODC
3. EIP-20: Token Standard. https://eips.ethereum.org/EIPS/eip-20
4. Hardhat Documentation. https://hardhat.org/docs
5. Solidity Documentation v0.8. https://docs.soliditylang.org/en/v0.8.28/

---

*Report prepared for the CrossChain Escrow Project — April 2026*
