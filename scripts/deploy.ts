import { ethers, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";

async function main() {
    const [deployer] = await ethers.getSigners();
    console.log(`\n🚀 Deploying CrossChain Escrow contracts...`);
    console.log(`   Network:  ${network.name}`);
    console.log(`   Deployer: ${deployer.address}`);
    console.log(`   Balance:  ${ethers.formatEther(await ethers.provider.getBalance(deployer.address))} ETH\n`);

    
    console.log(`📦 Deploying HTLC...`);
    const HTLC = await ethers.getContractFactory("HTLC");
    const htlc = await HTLC.deploy();
    await htlc.waitForDeployment();
    const htlcAddress = await htlc.getAddress();
    console.log(`   ✅ HTLC deployed to: ${htlcAddress}`);

    
    console.log(`📦 Deploying EscrowFactory...`);
    const EscrowFactory = await ethers.getContractFactory("EscrowFactory");
    const factory = await EscrowFactory.deploy(htlcAddress);
    await factory.waitForDeployment();
    const factoryAddress = await factory.getAddress();
    console.log(`   ✅ EscrowFactory deployed to: ${factoryAddress}`);

    
    console.log(`📦 Deploying CrossChainMessenger...`);
    const CrossChainMessenger = await ethers.getContractFactory("CrossChainMessenger");
    const messenger = await CrossChainMessenger.deploy();
    await messenger.waitForDeployment();
    const messengerAddress = await messenger.getAddress();
    console.log(`   ✅ CrossChainMessenger deployed to: ${messengerAddress}`);

    
    console.log(`📦 Deploying EscrowVault...`);
    const EscrowVault = await ethers.getContractFactory("EscrowVault");
    const vault = await EscrowVault.deploy();
    await vault.waitForDeployment();
    const vaultAddress = await vault.getAddress();
    console.log(`   ✅ EscrowVault deployed to: ${vaultAddress}\n`);

    
    const deploymentInfo = {
        network: network.name,
        chainId: network.config.chainId,
        deployer: deployer.address,
        timestamp: new Date().toISOString(),
        contracts: {
            HTLC: htlcAddress,
            EscrowFactory: factoryAddress,
            CrossChainMessenger: messengerAddress,
            EscrowVault: vaultAddress,
        },
    };

    const deploymentsDir = path.join(__dirname, "..", "deployments");
    if (!fs.existsSync(deploymentsDir)) {
        fs.mkdirSync(deploymentsDir, { recursive: true });
    }
    fs.writeFileSync(
        path.join(deploymentsDir, `${network.name}.json`),
        JSON.stringify(deploymentInfo, null, 2)
    );
    console.log(`💾 Deployment info saved to deployments/${network.name}.json`);

    
    const frontendAbiDir = path.join(__dirname, "..", "frontend", "src", "abi");
    if (!fs.existsSync(frontendAbiDir)) {
        fs.mkdirSync(frontendAbiDir, { recursive: true });
    }

    const contractEntries = [
        { name: "HTLC", dir: "HTLC.sol", address: htlcAddress },
        { name: "EscrowFactory", dir: "EscrowFactory.sol", address: factoryAddress },
        { name: "CrossChainMessenger", dir: "CrossChainMessenger.sol", address: messengerAddress },
        { name: "EscrowVault", dir: "EscrowVault.sol", address: vaultAddress },
    ];

    for (const entry of contractEntries) {
        const artifactPath = path.join(
            __dirname, "..", "artifacts", "contracts", entry.dir, `${entry.name}.json`
        );
        const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
        fs.writeFileSync(
            path.join(frontendAbiDir, `${entry.name}.json`),
            JSON.stringify(
                { abi: artifact.abi, address: entry.address, chainId: network.config.chainId },
                null,
                2
            )
        );
    }
    console.log(`📋 All ABIs + addresses saved to frontend/src/abi/`);

    
    console.log(`\n${"═".repeat(50)}`);
    console.log(`  CrossChain Escrow — Deployment Complete`);
    console.log(`${"═".repeat(50)}`);
    console.log(`  HTLC:               ${htlcAddress}`);
    console.log(`  EscrowFactory:      ${factoryAddress}`);
    console.log(`  CrossChainMessenger: ${messengerAddress}`);
    console.log(`  EscrowVault:        ${vaultAddress}`);
    console.log(`${"═".repeat(50)}\n`);
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
