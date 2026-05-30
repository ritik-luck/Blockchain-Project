"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { ethers } from "ethers";
import HTLCArtifact from "@/abi/HTLC.json";
import FactoryArtifact from "@/abi/EscrowFactory.json";


type EscrowStatus = "active" | "expired" | "withdrawn" | "refunded";

interface EscrowContract {
  id: string;
  sender: string;
  receiver: string;
  amount: bigint;
  hashlock: string;
  timelock: number;
  withdrawn: boolean;
  refunded: boolean;
  status: EscrowStatus;
  isFactory: boolean;
  revealedSecret?: string;
}

interface Toast {
  id: number;
  type: "success" | "error" | "info";
  message: string;
}

interface ActivityItem {
  id: string;
  type: "created" | "claimed" | "refunded";
  contractId: string;
  amount: string;
  timestamp: number;
  revealedSecret?: string;
}


const NETWORKS: Record<number, { name: string; symbol: string; color: string; htlcAddress: string; factoryAddress: string }> = {
  31337: {
    name: "Hardhat Local",
    symbol: "ETH",
    color: "#6366f1",
    htlcAddress: HTLCArtifact.address,
    factoryAddress: FactoryArtifact.address,
  },
  1337: {
    name: "Hardhat Local (1337)",
    symbol: "ETH",
    color: "#6366f1",
    htlcAddress: HTLCArtifact.address,
    factoryAddress: FactoryArtifact.address,
  },
  11155111: { name: "Ethereum Sepolia", symbol: "ETH", color: "#627eea", htlcAddress: "", factoryAddress: "" },
  80002: { name: "Polygon Amoy", symbol: "POL", color: "#8247e5", htlcAddress: "", factoryAddress: "" },
  31338: {
    name: "Local Polygon",
    symbol: "POL",
    color: "#8247e5",
    htlcAddress: HTLCArtifact.address,
    factoryAddress: FactoryArtifact.address,
  },
};


function truncateAddr(addr: string) {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function formatCountdown(seconds: number): string {
  if (seconds <= 0) return "Expired";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function timeSince(ts: number, now: number): string {
  const diff = now - ts;
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}


export default function Home() {
  
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [balance, setBalance] = useState<string>("0");
  const [htlcContract, setHtlcContract] = useState<ethers.Contract | null>(null);
  const [factoryContract, setFactoryContract] = useState<ethers.Contract | null>(null);

  
  const [totalEscrows, setTotalEscrows] = useState(0);
  const [activeEscrows, setActiveEscrows] = useState(0);
  const [completedEscrows, setCompletedEscrows] = useState(0);
  const [totalVolume, setTotalVolume] = useState("0");
  const [activityFeed, setActivityFeed] = useState<ActivityItem[]>([]);
  const [statsLoading, setStatsLoading] = useState(false);

  
  const [receiverAddr, setReceiverAddr] = useState("");
  const [lockAmount, setLockAmount] = useState("");
  const [timelockMins, setTimelockMins] = useState("5");
  const [generatedSecret, setGeneratedSecret] = useState("");
  const [generatedHash, setGeneratedHash] = useState("");

  
  const [lookupId, setLookupId] = useState("");
  const [lookedUpEscrow, setLookedUpEscrow] = useState<EscrowContract | null>(null);
  const [claimSecret, setClaimSecret] = useState("");

  
  const [activeTab, setActiveTab] = useState<"dashboard" | "create" | "manage">("dashboard");
  const [loading, setLoading] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));

  
  const toastCounter = useRef(0);
  const addToast = useCallback((type: Toast["type"], message: string) => {
    const id = ++toastCounter.current;
    setToasts((t) => [...t, { id, type, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  
  useEffect(() => {
    const interval = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(interval);
  }, []);

  
  const loadDashboardStats = useCallback(async (htlc: ethers.Contract, factory: ethers.Contract, userAddr: string) => {
    try {
      setStatsLoading(true);

      
      const senderIds: string[] = await factory.getSenderContracts(userAddr);
      const receiverIds: string[] = await factory.getReceiverContracts(userAddr);

      
      const allUserIds = [...new Set([...senderIds, ...receiverIds])];
      setTotalEscrows(allUserIds.length);

      let active = 0;
      let completed = 0;
      let volume = BigInt(0);
      const activities: ActivityItem[] = [];

      
      const idsToFetch = allUserIds.slice(-20);
      for (const cid of idsToFetch) {
        try {
          const details = await htlc.getContract(cid);
          const amt = details.amount as bigint;
          const tl = Number(details.timelock);
          const withdrawn = details.withdrawn as boolean;
          const refunded = details.refunded as boolean;

          volume += amt;

          if (withdrawn) {
            completed++;
            let secret = "";
            try {
              const filter = htlc.filters.LogHTLCWithdraw(cid);
              const events = await htlc.queryFilter(filter);
              if (events.length > 0) {
                secret = (events[events.length - 1] as any).args.secret;
              }
            } catch (e) {}

            activities.push({
              id: cid,
              type: "claimed",
              contractId: cid,
              amount: ethers.formatEther(amt),
              timestamp: tl,
              revealedSecret: secret,
            });
          } else if (refunded) {
            completed++;
            activities.push({
              id: cid,
              type: "refunded",
              contractId: cid,
              amount: ethers.formatEther(amt),
              timestamp: tl,
            });
          } else {
            active++;
            activities.push({
              id: cid,
              type: "created",
              contractId: cid,
              amount: ethers.formatEther(amt),
              timestamp: tl,
            });
          }
        } catch {
          
        }
      }

      setActiveEscrows(active);
      setCompletedEscrows(completed);
      setTotalVolume(ethers.formatEther(volume));
      
      
      activities.sort((a, b) => b.timestamp - a.timestamp);
      setActivityFeed(activities);
    } catch {
      
    } finally {
      setStatsLoading(false);
    }
  }, []);

  
  const connectWallet = useCallback(async () => {
    if (typeof window === "undefined" || !window.ethereum) {
      addToast("error", "MetaMask not detected. Please install it.");
      return;
    }
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      
      
      try {
        await window.ethereum.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: "0x7a69" }], 
        });
      } catch (switchError: any) {
        
        if (switchError.code === 4902) {
          try {
            await window.ethereum.request({
              method: "wallet_addEthereumChain",
              params: [
                {
                  chainId: "0x7a69",
                  chainName: "Hardhat Local",
                  rpcUrls: ["http://127.0.0.1:8545"],
                  nativeCurrency: { name: "Ethereum", symbol: "ETH", decimals: 18 },
                },
              ],
            });
          } catch (addError) {
            console.error("Failed to add Hardhat network to MetaMask", addError);
          }
        }
      }

      const accounts = await provider.send("eth_requestAccounts", []);
      const signer = await provider.getSigner();
      
      
      const network = await provider.getNetwork();
      const cid = Number(network.chainId);
      setAccount(accounts[0]);
      setChainId(cid);
      const bal = await provider.getBalance(accounts[0]);
      setBalance(ethers.formatEther(bal));

      const net = NETWORKS[cid] || (cid < 100000 ? NETWORKS[1337] : NETWORKS[31337]); 
      if (net && net.htlcAddress) {
        const htlc = new ethers.Contract(net.htlcAddress, HTLCArtifact.abi, signer);
        setHtlcContract(htlc);

        if (net.factoryAddress) {
          const factory = new ethers.Contract(net.factoryAddress, FactoryArtifact.abi, signer);
          setFactoryContract(factory);
          loadDashboardStats(htlc, factory, accounts[0]);
        }
      } else {
        setHtlcContract(null);
        setFactoryContract(null);
        addToast("info", `No contracts deployed on ${net?.name || "Network ID " + cid} yet.`);
      }
      addToast("success", "Wallet connected & Network verified!");
    } catch (err: unknown) {
      addToast("error", `Connection failed: ${(err as Error).message}`);
    }
  }, [addToast, loadDashboardStats]);

  
  useEffect(() => {
    if (typeof window !== "undefined" && window.ethereum) {
      const handleAccountsChanged = (accounts: string[]) => {
        if (accounts.length === 0) {
          setAccount(null);
          setHtlcContract(null);
          setFactoryContract(null);
        } else {
          connectWallet();
        }
      };
      const handleChainChanged = () => connectWallet();
      window.ethereum.on("accountsChanged", handleAccountsChanged);
      window.ethereum.on("chainChanged", handleChainChanged);
      return () => {
        window.ethereum?.removeListener("accountsChanged", handleAccountsChanged);
        window.ethereum?.removeListener("chainChanged", handleChainChanged);
      };
    }
  }, [connectWallet]);

  const generateSecret = () => {
    const randomBytes = ethers.randomBytes(32);
    const secret = ethers.hexlify(randomBytes);
    
    const hash = ethers.keccak256(secret);
    
    setGeneratedSecret(secret);
    setGeneratedHash(hash);
    addToast("info", "Secret & hashlock generated. Save the secret securely!");
  };

  
  const createEscrow = async () => {
    if (!htlcContract || !account) return;
    if (!receiverAddr || !lockAmount || !generatedHash) {
      addToast("error", "Please fill all fields and provide a hashlock.");
      return;
    }
    try {
      setLoading(true);
      const timelock = Math.floor(Date.now() / 1000) + parseInt(timelockMins) * 60;
      const value = ethers.parseEther(lockAmount);

      addToast("info", "Please confirm the transaction in MetaMask...");
      let tx;
      if (factoryContract) {
        tx = await factoryContract.createEscrow(receiverAddr, generatedHash, timelock, { value });
      } else {
        tx = await htlcContract.lock(receiverAddr, generatedHash, timelock, { value });
      }
      addToast("info", "Transaction submitted, waiting for confirmation...");
      const receipt = await tx.wait();

      
      let contractId = "";
      const factoryIface = new ethers.Interface(FactoryArtifact.abi);
      const htlcIface = new ethers.Interface(HTLCArtifact.abi);
      for (const log of receipt.logs) {
        try {
          const parsedFactory = factoryIface.parseLog({ topics: log.topics as string[], data: log.data });
          if (parsedFactory && parsedFactory.name === "EscrowCreated") {
            contractId = parsedFactory.args.contractId;
            continue;
          }
        } catch {  }
        try {
          const parsedHtlc = htlcIface.parseLog({ topics: log.topics as string[], data: log.data });
          if (parsedHtlc && parsedHtlc.name === "LogHTLCNew") {
            contractId = parsedHtlc.args.contractId;
          }
        } catch {  }
      }

      addToast("success", `Escrow created! ID: ${truncateAddr(contractId)}`);
      setLookupId(contractId);
      setReceiverAddr("");
      setLockAmount("");

      
      const provider = new ethers.BrowserProvider(window.ethereum!);
      const bal = await provider.getBalance(account);
      setBalance(ethers.formatEther(bal));

      if (factoryContract) {
        loadDashboardStats(htlcContract, factoryContract, account);
      }
    } catch (err: unknown) {
      addToast("error", `Create failed: ${(err as Error).message}`);
    } finally {
      setLoading(false);
    }
  };

  
  const lookupEscrow = async () => {
    if (!htlcContract || !lookupId) {
      addToast("error", "Enter a contract ID to look up.");
      return;
    }
    try {
      setLoading(true);
      const result = await htlcContract.getContract(lookupId);
      const timelock = Number(result.timelock);
      let status: EscrowStatus = "active";
      let revealedSecret = "";
      
      if (result.withdrawn) {
        status = "withdrawn";
        try {
          const filter = htlcContract.filters.LogHTLCWithdraw(lookupId);
          const events = await htlcContract.queryFilter(filter);
          if (events.length > 0) {
            revealedSecret = (events[events.length - 1] as any).args.secret;
          }
        } catch (e) {
          console.error("Failed to fetch secret event", e);
        }
      } else if (result.refunded) {
        status = "refunded";
      } else if (timelock <= Math.floor(Date.now() / 1000)) {
        status = "expired";
      }

      
      let isFactory = false;
      if (factoryContract) {
        try {
          isFactory = await factoryContract.isFactoryContract(lookupId);
        } catch (e) {
          console.error("Factory check failed", e);
        }
      }

      setLookedUpEscrow({
        id: lookupId,
        sender: result.sender,
        receiver: result.receiver,
        amount: result.amount,
        hashlock: result.hashlock,
        timelock,
        withdrawn: result.withdrawn,
        refunded: result.refunded,
        status,
        isFactory,
        revealedSecret,
      });
    } catch (err: unknown) {
      const msg = (err as Error).message;
      let friendlyMsg = "Lookup failed. Please check the contract ID.";
      
      if (msg.includes("HTLC: Contract does not exist")) {
        friendlyMsg = "⚠️ Escrow Not Found: This ID does not exist on the current network.";
      } else if (msg.includes("invalid bytes32 value")) {
        friendlyMsg = "⚠️ Invalid ID: The contract ID must be a valid 32-byte hex string (starting with 0x).";
      }
      
      addToast("error", friendlyMsg);
      console.error("Lookup Error Details:", err);
      setLookedUpEscrow(null);
    } finally {
      setLoading(false);
    }
  };

  
  const claimFunds = async () => {
    if (!htlcContract || !lookupId || !claimSecret) {
      addToast("error", "Enter the contract ID and secret.");
      return;
    }
    try {
      let tx;
      if (lookedUpEscrow?.isFactory && factoryContract) {
        tx = await factoryContract.claimEscrow(lookupId, claimSecret);
      } else {
        tx = await htlcContract.claim(lookupId, claimSecret);
      }
      addToast("info", "Claim submitted, waiting for confirmation...");
      await tx.wait();
      addToast("success", "Funds claimed successfully!");
      lookupEscrow();

      const provider = new ethers.BrowserProvider(window.ethereum!);
      const bal = await provider.getBalance(account!);
      setBalance(ethers.formatEther(bal));

      if (factoryContract) {
        loadDashboardStats(htlcContract, factoryContract, account!);
      }
    } catch (err: unknown) {
      const msg = (err as Error).message;
      let friendlyMsg = "⚠️ Invalid Request: Claim failed.";

      if (msg.includes("HTLC: Hashlock does not match")) {
        friendlyMsg = "❌ Claim Denied: The secret word/password is incorrect.";
      } else if (msg.includes("HTLC: Already withdrawn")) {
        friendlyMsg = "ℹ️ Already Claimed: These funds have already been picked up.";
      } else if (msg.includes("HTLC: Timelock not yet expired")) {
        friendlyMsg = "⏳ Too Early: The receiver must claim before the timelock expires.";
      } else if (msg.includes("user rejected action")) {
        friendlyMsg = "🚫 Transaction cancelled by user.";
      } else if (msg.includes("Only receiver") || msg.includes("Only sender")) {
        friendlyMsg = "❌ Invalid Request: You are not authorized to access this escrow.";
      }

      addToast("error", friendlyMsg);
      console.error("Claim Error Details:", err);
    } finally {
      setLoading(false);
    }
  };

  
  const refundFunds = async () => {
    if (!htlcContract || !lookupId) {
      addToast("error", "Enter the contract ID.");
      return;
    }
    try {
      setLoading(true);
      
      let tx;
      if (lookedUpEscrow?.isFactory && factoryContract) {
        tx = await factoryContract.refundEscrow(lookupId);
      } else {
        tx = await htlcContract.refund(lookupId);
      }

      addToast("info", "Refund submitted, waiting for confirmation...");
      await tx.wait();
      addToast("success", "Funds refunded successfully!");
      lookupEscrow();

      const provider = new ethers.BrowserProvider(window.ethereum!);
      const bal = await provider.getBalance(account!);
      setBalance(ethers.formatEther(bal));

      if (factoryContract) {
        loadDashboardStats(htlcContract, factoryContract, account!);
      }
    } catch (err: unknown) {
      const msg = (err as Error).message;
      let friendlyMsg = "⚠️ Invalid Request: Refund failed.";
      
      if (msg.includes("user rejected action")) {
        friendlyMsg = "🚫 Transaction cancelled by user.";
      } else if (msg.includes("Only sender") || msg.includes("Only receiver")) {
        friendlyMsg = "❌ Invalid Request: You are not authorized to access this escrow.";
      } else if (msg.includes("HTLC: Timelock not yet expired")) {
        friendlyMsg = "⏳ Too Early: The timelock has not expired yet.";
      }
      
      addToast("error", friendlyMsg);
    } finally {
      setLoading(false);
    }
  };

  const networkInfo = chainId ? NETWORKS[chainId] : null;

  
  return (
    <div style={{ position: "relative", zIndex: 1, minHeight: "100vh" }}>
      {}
      <div style={{ position: "fixed", top: 20, right: 20, zIndex: 1000, display: "flex", flexDirection: "column", gap: 8 }}>
        {toasts.map((t) => (
          <div
            key={t.id}
            className="toast glass-card"
            style={{
              padding: "12px 20px",
              fontSize: 13,
              borderLeft: `3px solid ${t.type === "success" ? "var(--success)" : t.type === "error" ? "var(--danger)" : "var(--accent)"}`,
              maxWidth: 360,
            }}
          >
            {t.message}
          </div>
        ))}
      </div>

      {}
      <header style={{
        padding: "16px 32px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        borderBottom: "1px solid var(--border)",
        backdropFilter: "blur(20px)",
        position: "sticky",
        top: 0,
        zIndex: 100,
        background: "rgba(10, 10, 15, 0.8)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="logo-glow" style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            background: "var(--accent)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 20,
            boxShadow: "0 0 20px rgba(0, 255, 163, 0.4)"
          }}>
            🔐
          </div>
          <div>
            <h1 className="brand-title" style={{ fontSize: 24, fontWeight: 900, letterSpacing: "-0.03em", margin: 0 }}>
              <span className="gradient-text" style={{ 
                background: "linear-gradient(to right, #00ffa3, #00e5ff, #bf00ff)", 
                WebkitBackgroundClip: "text", 
                WebkitTextFillColor: "transparent",
                filter: "drop-shadow(0 0 10px rgba(0, 255, 163, 0.3))" 
              }}>Trust Bridge</span>
            </h1>
            <p style={{ fontSize: 10, color: "var(--accent)", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", opacity: 0.8, marginTop: 1 }}>HTLC-Powered Trustless Payments</p>
          </div>
        </div>

        {account ? (
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {networkInfo && (
              <div className="badge badge-active" style={{ background: `${networkInfo.color}15`, color: networkInfo.color, borderColor: `${networkInfo.color}30` }}>
                <span className="pulse-dot" style={{ background: networkInfo.color }} />
                {networkInfo.name}
              </div>
            )}
            <div className="glass-card" style={{ padding: "8px 16px", display: "flex", alignItems: "center", gap: 10, borderRadius: 12 }}>
              <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                {parseFloat(balance).toFixed(4)} {networkInfo?.symbol || "ETH"}
              </span>
              <span style={{ width: 1, height: 16, background: "var(--border)" }} />
              <span style={{ fontSize: 13, fontWeight: 500 }}>{truncateAddr(account)}</span>
            </div>
          </div>
        ) : (
          <button className="btn-primary" onClick={connectWallet}>
            Connect Wallet
          </button>
        )}
      </header>

      {}
      <main style={{ maxWidth: 720, margin: "0 auto", padding: "40px 20px" }}>
        {!account ? (
          
          <div className="fade-in delay-1" style={{ textAlign: "center", marginTop: 80 }}>
            <div style={{
              width: 80,
              height: 80,
              borderRadius: 20,
              background: "var(--gradient-2)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 40,
              margin: "0 auto 24px",
              boxShadow: "0 0 60px rgba(99, 102, 241, 0.2)",
            }}>
              ⛓️
            </div>
            <h2 className="brand-title" style={{ fontSize: 42, fontWeight: 900, marginBottom: 12, letterSpacing: "-0.04em" }}>
              <span className="gradient-text" style={{ 
                background: "linear-gradient(to right, #00ffa3, #00e5ff, #bf00ff)", 
                WebkitBackgroundClip: "text", 
                WebkitTextFillColor: "transparent",
                filter: "drop-shadow(0 0 15px rgba(0, 255, 163, 0.4))"
              }}>Trust Bridge</span>
            </h2>
            <p style={{ color: "var(--text-secondary)", marginBottom: 32, maxWidth: 480, margin: "0 auto 32px", lineHeight: 1.6 }}>
              Trustless escrow payments powered by Hash Time-Locked Contracts.
              Lock and claim your funds securely across any compatible blockchain — no intermediaries needed.
            </p>
            <button className="btn-primary" onClick={connectWallet} style={{ padding: "16px 40px", fontSize: 16 }}>
              Connect MetaMask to Start
            </button>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginTop: 60, textAlign: "center" }}>
              {[
                { icon: "🔒", title: "Lock", desc: "Buyer locks funds with a hash" },
                { icon: "🔑", title: "Claim", desc: "Seller reveals secret to claim" },
                { icon: "⏱️", title: "Refund", desc: "Auto-refund if time expires" },
              ].map((s, i) => (
                <div key={s.title} className={`glass-card fade-in delay-${i + 2}`} style={{ padding: 24 }}>
                  <div style={{ fontSize: 28, marginBottom: 8 }}>{s.icon}</div>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>{s.title}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{s.desc}</div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          
          <div className="fade-in">
            {}
            <div style={{
              display: "flex",
              gap: 4,
              padding: 4,
              borderRadius: 14,
              background: "var(--bg-secondary)",
              marginBottom: 28,
              border: "1px solid var(--border)",
            }}>
              {(["dashboard", "create", "manage"] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  style={{
                    flex: 1,
                    padding: "12px 0",
                    borderRadius: 10,
                    border: "none",
                    cursor: "pointer",
                    fontSize: 14,
                    fontWeight: 600,
                    fontFamily: "inherit",
                    transition: "all 0.2s ease",
                    background: activeTab === tab ? "var(--accent)" : "transparent",
                    color: activeTab === tab ? "white" : "var(--text-secondary)",
                  }}
                >
                  {tab === "dashboard" ? "📊 Dashboard" : tab === "create" ? "🔒 Create Escrow" : "📋 Manage Escrow"}
                </button>
              ))}
            </div>

            {activeTab === "dashboard" ? (
              
              <div className="fade-in" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                {}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16 }}>
                  {[
                    { label: "Total Escrows", value: totalEscrows.toString(), icon: "📦", color: "var(--accent)" },
                    { label: "Active Locks", value: activeEscrows.toString(), icon: "🔒", color: "var(--success)" },
                    { label: "Completed", value: completedEscrows.toString(), icon: "✅", color: "#00e5ff" },
                    { label: "Total Volume", value: `${parseFloat(totalVolume).toFixed(4)} ${networkInfo?.symbol || "ETH"}`, icon: "💰", color: "#fbbf24" },
                  ].map((stat, i) => (
                    <div key={stat.label} className={`stat-card glass-card fade-in delay-${(i % 4) + 1}`} style={{ padding: 24, position: "relative", overflow: "hidden" }}>
                      {statsLoading && <div className="shimmer" />}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                        <div>
                          <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                            {stat.label}
                          </div>
                          <div style={{ fontSize: 28, fontWeight: 800, color: stat.color }}>
                            {stat.value}
                          </div>
                        </div>
                        <div style={{ fontSize: 28, opacity: 0.6 }}>{stat.icon}</div>
                      </div>
                    </div>
                  ))}
                </div>

                {}
                <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 16 }}>
                  {}
                  <div className="glass-card fade-in delay-2" style={{ padding: 24 }}>
                  <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                    <span>📝</span> Recent Activity
                  </h3>
                  {activityFeed.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "40px 0", color: "var(--text-muted)" }}>
                      <div style={{ fontSize: 36, marginBottom: 12 }}>📭</div>
                      <p style={{ fontSize: 14 }}>No escrow activity yet.</p>
                      <p style={{ fontSize: 12, marginTop: 4 }}>Create your first escrow to get started!</p>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {activityFeed.map((item) => (
                        <div
                          key={item.id}
                          className="activity-item"
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "14px 16px",
                            borderRadius: 12,
                            background: "rgba(10, 10, 15, 0.4)",
                            border: "1px solid var(--border)",
                            transition: "all 0.2s ease",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <div style={{
                              width: 36,
                              height: 36,
                              borderRadius: 10,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: 16,
                              background: item.type === "created"
                                ? "rgba(99, 102, 241, 0.1)"
                                : item.type === "claimed"
                                  ? "rgba(34, 197, 94, 0.1)"
                                  : "rgba(239, 68, 68, 0.1)",
                            }}>
                              {item.type === "created" ? "🔒" : item.type === "claimed" ? "🔑" : "💸"}
                            </div>
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 600, textTransform: "capitalize" }}>
                                Escrow {item.type}
                              </div>
                              <div style={{ display: "flex", gap: 12, marginTop: 4 }}>
                                <div
                                  style={{ fontSize: 11, color: "var(--accent-light)", fontFamily: "monospace", cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
                                  onClick={() => {
                                    navigator.clipboard.writeText(item.contractId);
                                    addToast("info", "Contract ID copied!");
                                  }}
                                  title="Click to copy full ID"
                                >
                                  ID: {truncateAddr(item.contractId)} 📋
                                </div>
                                {item.type === "claimed" && item.revealedSecret && (
                                  <div
                                    style={{ fontSize: 11, color: "var(--success)", fontFamily: "monospace", cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
                                    onClick={() => {
                                      navigator.clipboard.writeText(item.revealedSecret!);
                                      addToast("success", "Secret copied!");
                                    }}
                                    title="Click to copy Secret"
                                  >
                                    Secret 📋
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                          <div style={{ textAlign: "right" }}>
                            <div style={{ fontSize: 13, fontWeight: 600 }}>
                              {item.amount} {networkInfo?.symbol || "ETH"}
                            </div>
                            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                              {timeSince(item.timestamp, now)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                  {}
                  <div className="glass-card fade-in delay-3" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
                    <h3 style={{ fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
                      <span className="heartbeat" style={{ width: 10, height: 10, borderRadius: "50%", background: "var(--accent)" }}></span> Network Status
                    </h3>
                    
                    <div style={{ padding: 16, background: "rgba(0,0,0,0.5)", borderRadius: 8, border: "1px solid var(--border)" }}>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>CONNECTED SATELLITE</div>
                      <div style={{ fontSize: 18, color: "var(--accent)", fontWeight: "bold" }}>{networkInfo?.name || "Local Node"}</div>
                      <div style={{ fontSize: 12, marginTop: 8 }}>CHAIN ID: 31337</div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                       <div style={{ padding: 12, background: "var(--bg-card)", border: "1px solid var(--border)", textAlign: "center" }}>
                          <div style={{ fontSize: 10, color: "var(--text-muted)", marginBottom: 4 }}>BLOCK TIME</div>
                          <div style={{ fontSize: 14, fontWeight: "bold" }}>~12s</div>
                       </div>
                       <div style={{ padding: 12, background: "var(--bg-card)", border: "1px solid var(--border)", textAlign: "center" }}>
                          <div style={{ fontSize: 10, color: "var(--text-muted)", marginBottom: 4 }}>LIVE GAS</div>
                          <div style={{ fontSize: 14, fontWeight: "bold" }}>24 GWEI</div>
                       </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : activeTab === "create" ? (
              
              <div className="glass-card" style={{ padding: 28 }}>
                <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 4 }}>Create New Escrow</h2>
                <p style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 24 }}>
                  Lock funds with a hash time-locked contract. Share the secret with the receiver.
                  {factoryContract && (
                    <span style={{ display: "block", marginTop: 4, color: "var(--accent-light)", fontSize: 11 }}>
                      ✨ Using EscrowFactory for automatic tracking & indexing
                    </span>
                  )}
                </p>

                {}
                <div style={{ marginBottom: 24, padding: 20, borderRadius: 12, background: "rgba(99, 102, 241, 0.05)", border: "1px solid rgba(99, 102, 241, 0.1)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                    <span style={{ fontWeight: 600, fontSize: 14 }}>🔑 Step 1: Generate or Paste Hashlock</span>
                    <button className="btn-secondary" onClick={generateSecret} style={{ padding: "6px 14px", fontSize: 12 }}>
                      Generate New
                    </button>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <div>
                      <label className="input-label">Hashlock (Paste if you are the counterparty)</label>
                      <input 
                        className="input-field" 
                        placeholder="0x..."
                        value={generatedHash} 
                        onChange={(e) => {
                          setGeneratedHash(e.target.value);
                          if (generatedSecret) setGeneratedSecret("");
                        }}
                        style={{ fontSize: 11, fontFamily: "monospace" }} 
                      />
                    </div>
                    {generatedSecret && (
                      <div className="fade-in">
                        <label className="input-label">Your Secret (keep this private!)</label>
                        <div style={{ display: "flex", gap: 6 }}>
                          <input className="input-field" readOnly value={generatedSecret} style={{ fontSize: 11, fontFamily: "monospace" }} />
                          <button className="btn-secondary" onClick={() => { navigator.clipboard.writeText(generatedSecret); addToast("info", "Secret copied!"); }} style={{ padding: "8px 12px", fontSize: 11, whiteSpace: "nowrap" }}>
                            Copy
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {}
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <div>
                    <label className="input-label">Receiver Address</label>
                    <input
                      className="input-field"
                      placeholder="0x..."
                      value={receiverAddr}
                      onChange={(e) => setReceiverAddr(e.target.value)}
                    />
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div>
                      <label className="input-label">Amount ({networkInfo?.symbol || "ETH"})</label>
                      <input
                        className="input-field"
                        type="number"
                        step="0.001"
                        placeholder="0.1"
                        value={lockAmount}
                        onChange={(e) => setLockAmount(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="input-label">Timelock (mins)</label>
                      <input
                        className="input-field"
                        type="number"
                        min="1"
                        placeholder="5"
                        value={timelockMins}
                        onChange={(e) => setTimelockMins(e.target.value)}
                      />
                    </div>
                  </div>
                  <button
                    className="btn-primary"
                    onClick={createEscrow}
                    disabled={loading || !generatedHash}
                    style={{ marginTop: 8, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
                  >
                    {loading ? <><div className="spinner" /> Processing...</> : "🔒 Lock Funds in Escrow"}
                  </button>
                </div>
              </div>
            ) : (
              
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                {}
                <div className="glass-card" style={{ padding: 28 }}>
                  <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 4 }}>Look Up Escrow</h2>
                  <p style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 20 }}>
                    Enter a contract ID to view its details, claim funds, or request a refund.
                  </p>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      className="input-field"
                      placeholder="Contract ID (0x...)"
                      value={lookupId}
                      onChange={(e) => setLookupId(e.target.value)}
                      style={{ fontFamily: "monospace", fontSize: 12 }}
                    />
                    <button className="btn-primary" onClick={lookupEscrow} disabled={loading} style={{ whiteSpace: "nowrap" }}>
                      {loading ? <div className="spinner" /> : "Search"}
                    </button>
                  </div>
                </div>

                {}
                {lookedUpEscrow && (
                  <div className="glass-card fade-in" style={{ padding: 28 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
                      <h3 style={{ fontWeight: 700 }}>Escrow Details</h3>
                      <span className={`badge badge-${lookedUpEscrow.status}`}>
                        {lookedUpEscrow.status === "active" && <span className="pulse-dot" />}
                        {lookedUpEscrow.status.charAt(0).toUpperCase() + lookedUpEscrow.status.slice(1)}
                      </span>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 20 }}>
                      {[
                        { label: "Sender", value: truncateAddr(lookedUpEscrow.sender) },
                        { label: "Receiver", value: truncateAddr(lookedUpEscrow.receiver) },
                        { label: "Amount", value: `${ethers.formatEther(lookedUpEscrow.amount)} ${networkInfo?.symbol || "ETH"}` },
                        {
                          label: "Timelock", value: lookedUpEscrow.status === "active" || lookedUpEscrow.status === "expired"
                            ? formatCountdown(lookedUpEscrow.timelock - now)
                            : new Date(lookedUpEscrow.timelock * 1000).toLocaleString()
                        },
                      ].map((item) => (
                        <div key={item.label} style={{ padding: 14, borderRadius: 10, background: "rgba(10, 10, 15, 0.4)" }}>
                          <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.05em" }}>{item.label}</div>
                          <div style={{ fontWeight: 600, fontSize: 14, fontFamily: item.label === "Amount" ? "inherit" : "monospace" }}>{item.value}</div>
                        </div>
                      ))}
                    </div>

                    <div style={{ padding: 14, borderRadius: 10, background: "rgba(10, 10, 15, 0.4)", marginBottom: 20 }}>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.05em" }}>Hashlock</div>
                      <div style={{ fontWeight: 500, fontSize: 11, fontFamily: "monospace", wordBreak: "break-all" }}>{lookedUpEscrow.hashlock}</div>
                    </div>

                    {}
                    {lookedUpEscrow.status === "active" && (
                      <div style={{ borderTop: "1px solid var(--border)", paddingTop: 20 }}>
                        <h4 style={{ fontWeight: 600, marginBottom: 12, fontSize: 14 }}>🔑 Claim Funds (Receiver)</h4>
                        <div style={{ display: "flex", gap: 8 }}>
                          <input
                            className="input-field"
                            placeholder="Enter the secret to claim..."
                            value={claimSecret}
                            onChange={(e) => setClaimSecret(e.target.value)}
                            style={{ fontFamily: "monospace", fontSize: 12 }}
                          />
                          <button className="btn-success" onClick={claimFunds} disabled={loading} style={{ whiteSpace: "nowrap" }}>
                            {loading ? <div className="spinner" /> : "Claim"}
                          </button>
                        </div>
                      </div>
                    )}

                    {lookedUpEscrow.status === "expired" && (
                      <div style={{ borderTop: "1px solid var(--border)", paddingTop: 20 }}>
                        <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 12 }}>
                          The timelock has expired. The sender can now reclaim their funds.
                        </p>
                        <button className="btn-danger" onClick={refundFunds} disabled={loading} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          {loading ? <><div className="spinner" /> Processing...</> : "💸 Refund Funds"}
                        </button>
                      </div>
                    )}

                    {(lookedUpEscrow.status === "withdrawn" || lookedUpEscrow.status === "refunded") && (
                      <div style={{ borderTop: "1px solid var(--border)", paddingTop: 20, textAlign: "center" }}>
                        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
                          This escrow has been {lookedUpEscrow.status}. No further actions are available.
                        </p>
                        
                        {lookedUpEscrow.revealedSecret && (
                          <div className="fade-in" style={{ marginTop: 24, padding: 20, borderRadius: 12, background: "rgba(34, 197, 94, 0.05)", border: "1px solid rgba(34, 197, 94, 0.2)" }}>
                            <div style={{ fontSize: 16, fontWeight: 700, color: "var(--success)", marginBottom: 8, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                              <span>✅</span> Secret Successfully Revealed
                            </div>
                            <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 16, maxWidth: 400, margin: "0 auto 16px" }}>
                              The counterparty used this secret to claim the funds. Copy it to claim your funds on the other chain!
                            </p>
                            <div style={{ display: "flex", justifyContent: "center", gap: 8 }}>
                              <input 
                                className="input-field" 
                                readOnly 
                                value={lookedUpEscrow.revealedSecret} 
                                style={{ fontSize: 13, fontFamily: "monospace", width: "100%", maxWidth: 300, textAlign: "center" }} 
                              />
                              <button 
                                className="btn-secondary" 
                                onClick={() => { navigator.clipboard.writeText(lookedUpEscrow.revealedSecret!); addToast("success", "Secret copied to clipboard!"); }}
                              >
                                Copy
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {}
      <footer style={{
        padding: "20px 32px",
        borderTop: "1px solid var(--border)",
        textAlign: "center",
        color: "var(--text-muted)",
        fontSize: 12,
        marginTop: 40,
      }}>
        Cross-Chain Escrow System · Built with HTLC · Ethereum × Polygon
      </footer>
    </div>
  );
}
