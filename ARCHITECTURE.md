# 🏗️ CrossChain Escrow — Architecture Document

## System Overview

CrossChain Escrow is a decentralized escrow platform that facilitates trustless cross-chain atomic swaps using Hash Time-Locked Contracts (HTLCs). The system consists of four smart contracts, a Next.js frontend, and supports multiple EVM-compatible networks.

---

## High-Level Architecture

```mermaid
graph TB
    subgraph "Frontend Layer"
        UI["Next.js dApp<br/>(React 19 + ethers.js v6)"]
        MM["MetaMask Wallet<br/>(EIP-1193 Provider)"]
    end

    subgraph "Chain A — Ethereum Sepolia"
        HTLC_A["HTLC.sol<br/>(ETH Escrow)"]
        Factory_A["EscrowFactory.sol<br/>(Indexing & Tracking)"]
        Vault_A["EscrowVault.sol<br/>(ERC-20 Escrow)"]
    end

    subgraph "Chain B — Polygon Amoy"
        HTLC_B["HTLC.sol<br/>(POL Escrow)"]
        Factory_B["EscrowFactory.sol<br/>(Indexing & Tracking)"]
        Vault_B["EscrowVault.sol<br/>(ERC-20 Escrow)"]
    end

    subgraph "Coordination Layer"
        Messenger["CrossChainMessenger.sol<br/>(Swap Lifecycle Manager)"]
    end

    UI <-->|RPC + Signing| MM
    MM <-->|JSON-RPC| HTLC_A
    MM <-->|JSON-RPC| HTLC_B
    Factory_A -->|Wraps| HTLC_A
    Factory_B -->|Wraps| HTLC_B
    Messenger -.->|Tracks| HTLC_A
    Messenger -.->|Tracks| HTLC_B

    style UI fill:#4f46e5,color:#fff
    style MM fill:#f59e0b,color:#000
    style HTLC_A fill:#22c55e,color:#000
    style HTLC_B fill:#22c55e,color:#000
    style Messenger fill:#8b5cf6,color:#fff
```

---

## Smart Contract Architecture

### Contract Relationships

```mermaid
classDiagram
    class HTLC {
        +mapping contracts
        +lock(receiver, hashlock, timelock) contractId
        +claim(contractId, secret) bool
        +refund(contractId) bool
        +getContract(contractId) LockDetails
    }

    class EscrowFactory {
        +HTLC htlc
        +bytes32[] allContractIds
        +mapping senderContracts
        +mapping receiverContracts
        +createEscrow(receiver, hashlock, timelock) contractId
        +claimEscrow(contractId, secret)
        +refundEscrow(contractId)
        +getSenderContracts(sender) bytes32[]
        +getReceiverContracts(receiver) bytes32[]
    }

    class CrossChainMessenger {
        +mapping swaps
        +bytes32[] allSwapIds
        +initiateSwap(...) swapId
        +recordSourceLock(swapId, htlcId)
        +recordDestLock(swapId, htlcId)
        +completeSwap(swapId)
        +refundSwap(swapId)
    }

    class EscrowVault {
        +mapping tokenLocks
        +lockTokens(receiver, hashlock, timelock, token, amount) lockId
        +claimTokens(lockId, secret) bool
        +refundTokens(lockId) bool
    }

    class IERC20 {
        <<interface>>
        +transfer(to, amount) bool
        +transferFrom(from, to, amount) bool
        +approve(spender, amount) bool
    }

    EscrowFactory --> HTLC : delegates to
    EscrowVault --> IERC20 : interacts with
    CrossChainMessenger ..> HTLC : references
```

---

## Cross-Chain Atomic Swap Flow

### Complete Swap Sequence

```mermaid
sequenceDiagram
    participant Alice as Alice (Initiator)
    participant CM as CrossChainMessenger
    participant HTLC_A as HTLC (Chain A)
    participant HTLC_B as HTLC (Chain B)
    participant Bob as Bob (Counterparty)

    Note over Alice: Step 1: Generate secret & hashlock
    Alice->>Alice: secret = random()
    Alice->>Alice: hashlock = SHA256(secret)

    Note over Alice,CM: Step 2: Initiate swap
    Alice->>CM: initiateSwap(Bob, hashlock, chainA, chainB, amounts, timelocks)
    CM-->>Alice: swapId

    Note over Alice,HTLC_A: Step 3: Lock funds on source chain
    Alice->>HTLC_A: lock(Bob, hashlock, timelockA) + 1 ETH
    HTLC_A-->>Alice: contractId_A
    Alice->>CM: recordSourceLock(swapId, contractId_A)
    CM->>CM: status = SOURCE_LOCKED

    Note over Bob,HTLC_B: Step 4: Lock funds on destination chain
    Bob->>HTLC_B: lock(Alice, hashlock, timelockB) + 500 POL
    HTLC_B-->>Bob: contractId_B
    Bob->>CM: recordDestLock(swapId, contractId_B)
    CM->>CM: status = DEST_LOCKED

    Note over Alice,HTLC_B: Step 5: Alice claims on Chain B (reveals secret)
    Alice->>HTLC_B: claim(contractId_B, secret)
    HTLC_B-->>Alice: 500 POL transferred ✅
    Note over Alice: Secret is now public on Chain B!

    Note over Bob,HTLC_A: Step 6: Bob claims on Chain A (uses revealed secret)
    Bob->>HTLC_A: claim(contractId_A, secret)
    HTLC_A-->>Bob: 1 ETH transferred ✅

    Note over Alice,Bob: Step 7: Mark swap complete
    Alice->>CM: completeSwap(swapId)
    CM->>CM: status = COMPLETED ✅
```

### Refund Flow (Timeout)

```mermaid
sequenceDiagram
    participant Alice as Alice
    participant HTLC_A as HTLC (Chain A)
    participant HTLC_B as HTLC (Chain B)
    participant Bob as Bob

    Note over Alice,Bob: Neither party acts before timelock expires

    Note over Bob,HTLC_B: Dest timelock expires FIRST (shorter)
    Bob->>HTLC_B: refund(contractId_B)
    HTLC_B-->>Bob: 500 POL refunded ✅

    Note over Alice,HTLC_A: Source timelock expires LATER
    Alice->>HTLC_A: refund(contractId_A)
    HTLC_A-->>Alice: 1 ETH refunded ✅

    Note over Alice,Bob: Both parties get funds back safely
```

---

## State Machine

### HTLC Lock States

```mermaid
stateDiagram-v2
    [*] --> Locked: lock() called
    Locked --> Withdrawn: claim() with valid secret
    Locked --> Expired: block.timestamp > timelock
    Expired --> Refunded: refund() called
    Withdrawn --> [*]
    Refunded --> [*]
```

### Cross-Chain Swap States

```mermaid
stateDiagram-v2
    [*] --> INITIATED: initiateSwap()
    INITIATED --> SOURCE_LOCKED: recordSourceLock()
    SOURCE_LOCKED --> DEST_LOCKED: recordDestLock()
    DEST_LOCKED --> COMPLETED: completeSwap()
    INITIATED --> REFUNDED: refundSwap()
    SOURCE_LOCKED --> REFUNDED: refundSwap()
    DEST_LOCKED --> REFUNDED: refundSwap()
    COMPLETED --> [*]
    REFUNDED --> [*]
```

---

## Security Model

### Timelock Strategy

```
Source HTLC Timelock:  ████████████████████░░░░ (2 hours)
Dest HTLC Timelock:    ████████████░░░░░░░░░░░░ (1 hour)
                       ▲                        ▲
                    Both locked           Dest expires first
```

**Why destination timelock is shorter:**
- The **initiator (Alice)** must claim on the destination chain first, revealing the secret
- If Alice doesn't claim in time, Bob can safely refund on the destination chain
- Alice can then refund on the source chain (which has a longer timelock)
- This prevents a scenario where Alice claims on destination but Bob can't claim on source

### Access Control Matrix

| Function | Who Can Call | When |
|----------|-------------|------|
| `lock()` | Anyone (sender) | Anytime |
| `claim()` | Anyone (with secret) | Before timelock |
| `refund()` | Anyone | After timelock |
| `recordSourceLock()` | Initiator only | Status = INITIATED |
| `recordDestLock()` | Counterparty only | Status = SOURCE_LOCKED |
| `completeSwap()` | Any participant | Status = DEST_LOCKED |
| `refundSwap()` | Any participant | Status ∈ {INITIATED, SOURCE_LOCKED, DEST_LOCKED} |

---

## Network Topology

```mermaid
graph LR
    subgraph Development
        HH["Hardhat Network<br/>ChainId: 31337"]
    end

    subgraph Testnets
        SEP["Ethereum Sepolia<br/>ChainId: 11155111"]
        AMOY["Polygon Amoy<br/>ChainId: 80002"]
    end

    subgraph Frontend
        NEXT["Next.js dApp<br/>localhost:3000"]
    end

    NEXT <-->|ethers.js| HH
    NEXT <-->|ethers.js| SEP
    NEXT <-->|ethers.js| AMOY
    SEP <-.->|Shared Hashlock| AMOY
```

---

## Data Flow

### Create Escrow Flow

```mermaid
flowchart TD
    A[User clicks Create Escrow] --> B[Generate random secret]
    B --> C[Compute hashlock = SHA256 secret]
    C --> D[User enters receiver, amount, timelock]
    D --> E{MetaMask connected?}
    E -->|No| F[Prompt wallet connection]
    E -->|Yes| G[Call HTLC.lock with ETH value]
    G --> H["Parse LogHTLCNew event"]
    H --> I[Extract contractId]
    I --> J[Display success with contractId]
    J --> K[User shares contractId + secret with receiver]
```

### Claim Flow

```mermaid
flowchart TD
    A[Receiver gets contractId + secret] --> B[Enter contractId in Manage tab]
    B --> C["Call HTLC.getContract(contractId)"]
    C --> D{Status?}
    D -->|Active| E[Enter secret]
    D -->|Expired| F[Show refund button to sender]
    D -->|Withdrawn/Refunded| G[Show completed message]
    E --> H["Call HTLC.claim(contractId, secret)"]
    H --> I{Secret valid?}
    I -->|Yes| J[Funds transferred to receiver ✅]
    I -->|No| K[Transaction reverts ❌]
```

---

## Frontend Architecture

```
page.tsx (Client Component)
├── State Management (useState hooks)
│   ├── Wallet: account, chainId, balance
│   ├── Contract: ethers.Contract instance
│   ├── Forms: receiver, amount, timelock, secret
│   └── UI: activeTab, loading, toasts, timestamps
├── Actions
│   ├── connectWallet() → MetaMask connection
│   ├── generateSecret() → crypto-random + SHA256
│   ├── createEscrow() → HTLC.lock() + event parsing
│   ├── lookupEscrow() → HTLC.getContract()
│   ├── claimFunds() → HTLC.claim()
│   └── refundFunds() → HTLC.refund()
├── UI Sections
│   ├── Header (wallet info, network badge)
│   ├── Hero (connect prompt when disconnected)
│   ├── Create Tab (secret gen + escrow form)
│   ├── Manage Tab (lookup + claim/refund)
│   └── Footer
└── Design System (globals.css)
    ├── CSS Variables (colors, gradients)
    ├── Glass-morphism cards
    ├── Animated buttons
    ├── Status badges
    └── Toast notifications
```
