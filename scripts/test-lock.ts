import { ethers } from "hardhat";
import HTLCArtifact from "../frontend/src/abi/HTLC.json";
import FactoryArtifact from "../frontend/src/abi/EscrowFactory.json";

async function main() {
    const [owner, buyer, seller] = await ethers.getSigners();
    console.log("Using buyer:", buyer.address);

    const factory = await ethers.getContractAt("EscrowFactory", FactoryArtifact.address, buyer);
    const htlc = await ethers.getContractAt("HTLC", HTLCArtifact.address, buyer);

    const hashlock = ethers.sha256(ethers.toUtf8Bytes("secret-123"));
    const timelock = Math.floor(Date.now() / 1000) + 3600;

    console.log("Creating escrow via factory...");
    const tx = await factory.createEscrow(seller.address, hashlock, timelock, { value: ethers.parseEther("0.01") });
    const receipt = await tx.wait();

    console.log("Events:");
    for (const log of receipt!.logs) {
        try {
            const parsed = factory.interface.parseLog({ topics: log.topics as string[], data: log.data });
            console.log("Factory Event:", parsed?.name, parsed?.args.contractId);
        } catch {}
        try {
            const parsed = htlc.interface.parseLog({ topics: log.topics as string[], data: log.data });
            console.log("HTLC Event:", parsed?.name, parsed?.args.contractId);
        } catch {}
    }

    const ids = await factory.getSenderContracts(buyer.address);
    console.log("Buyer contracts from factory:", ids);

    const total = await factory.getTotalEscrowCount();
    console.log("Total total escrow count in factory:", total.toString());
}

main().catch(console.error);
