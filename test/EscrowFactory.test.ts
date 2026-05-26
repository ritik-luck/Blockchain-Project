import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { HTLC, EscrowFactory } from "../typechain-types";
import { SignerWithAddress } from "@nomicfoundation/hardhat-ethers/signers";

describe("EscrowFactory", function () {
    let htlc: HTLC;
    let factory: EscrowFactory;
    let owner: SignerWithAddress;
    let buyer: SignerWithAddress;
    let seller: SignerWithAddress;

    const SECRET = "factory-test-secret-123";
    const AMOUNT = ethers.parseEther("1.0");
    let hashlock: string;
    let timelock: number;

    beforeEach(async function () {
        [owner, buyer, seller] = await ethers.getSigners();

        
        const HTLCFactory = await ethers.getContractFactory("HTLC", owner);
        htlc = (await HTLCFactory.deploy()) as unknown as HTLC;
        await htlc.waitForDeployment();

        
        const FactoryContract = await ethers.getContractFactory("EscrowFactory", owner);
        factory = (await FactoryContract.deploy(await htlc.getAddress())) as unknown as EscrowFactory;
        await factory.waitForDeployment();

        hashlock = ethers.sha256(ethers.toUtf8Bytes(SECRET));
        const latestTime = await time.latest();
        timelock = latestTime + 3600; 
    });

    describe("Deployment", function () {
        it("Should set the correct HTLC address", async function () {
            expect(await factory.htlc()).to.equal(await htlc.getAddress());
        });

        it("Should reject zero address for HTLC", async function () {
            const FactoryContract = await ethers.getContractFactory("EscrowFactory", owner);
            await expect(
                FactoryContract.deploy(ethers.ZeroAddress)
            ).to.be.revertedWith("Factory: Invalid HTLC address");
        });
    });

    describe("Creating Escrows", function () {
        it("Should create an escrow and track it", async function () {
            const tx = await factory.connect(buyer).createEscrow(
                seller.address,
                hashlock,
                timelock,
                { value: AMOUNT }
            );

            await expect(tx).to.emit(factory, "EscrowCreated");

            
            expect(await factory.getTotalEscrowCount()).to.equal(1);
            const senderContracts = await factory.getSenderContracts(buyer.address);
            expect(senderContracts.length).to.equal(1);
            const receiverContracts = await factory.getReceiverContracts(seller.address);
            expect(receiverContracts.length).to.equal(1);
        });

        it("Should reject escrow with zero amount", async function () {
            await expect(
                factory.connect(buyer).createEscrow(seller.address, hashlock, timelock, { value: 0 })
            ).to.be.revertedWith("Factory: Must send funds");
        });

        it("Should reject escrow with zero receiver", async function () {
            await expect(
                factory.connect(buyer).createEscrow(ethers.ZeroAddress, hashlock, timelock, { value: AMOUNT })
            ).to.be.revertedWith("Factory: Invalid receiver");
        });

        it("Should track multiple escrows for same user", async function () {
            const h1 = ethers.sha256(ethers.toUtf8Bytes("secret-1"));
            const h2 = ethers.sha256(ethers.toUtf8Bytes("secret-2"));

            await factory.connect(buyer).createEscrow(seller.address, h1, timelock, { value: AMOUNT });
            await factory.connect(buyer).createEscrow(seller.address, h2, timelock + 100, { value: AMOUNT });

            expect(await factory.getTotalEscrowCount()).to.equal(2);
            const senderContracts = await factory.getSenderContracts(buyer.address);
            expect(senderContracts.length).to.equal(2);
        });
    });

    describe("Escrow Details", function () {
        let contractId: string;

        beforeEach(async function () {
            const tx = await factory.connect(buyer).createEscrow(
                seller.address,
                hashlock,
                timelock,
                { value: AMOUNT }
            );
            const receipt = await tx.wait();

            
            const allIds = await factory.getAllContractIds();
            contractId = allIds[0];
        });

        it("Should return correct escrow details", async function () {
            const details = await factory.getEscrowDetails(contractId);
            
            expect(details.sender).to.equal(await factory.getAddress());
            expect(details.receiver).to.equal(seller.address);
            expect(details.amount).to.equal(AMOUNT);
            expect(details.hashlock).to.equal(hashlock);
            expect(details.withdrawn).to.be.false;
            expect(details.refunded).to.be.false;
        });

        it("Should correctly check factory contract status", async function () {
            expect(await factory.isFactoryContract(contractId)).to.be.true;
            expect(await factory.isFactoryContract(ethers.sha256(ethers.toUtf8Bytes("random")))).to.be.false;
        });
    });

    describe("View Functions", function () {
        it("Should return all contract IDs", async function () {
            const h1 = ethers.sha256(ethers.toUtf8Bytes("s1"));
            const h2 = ethers.sha256(ethers.toUtf8Bytes("s2"));

            await factory.connect(buyer).createEscrow(seller.address, h1, timelock, { value: AMOUNT });
            await factory.connect(buyer).createEscrow(seller.address, h2, timelock + 100, { value: AMOUNT });

            const allIds = await factory.getAllContractIds();
            expect(allIds.length).to.equal(2);
        });
    });
});
