import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { HTLC } from "../typechain-types";
import { SignerWithAddress } from "@nomicfoundation/hardhat-ethers/signers";

describe("HTLC", function () {
    let htlc: HTLC;
    let owner: SignerWithAddress;
    let buyer: SignerWithAddress;
    let seller: SignerWithAddress;

    const SECRET = ethers.encodeBytes32String("my super secret password");
    const AMOUNT = ethers.parseEther("1.0");

    let contractId: string;
    let hashlock: string;
    let timelock: number;

    beforeEach(async function () {
        [owner, buyer, seller] = await ethers.getSigners();

        const HTLCFactory = await ethers.getContractFactory("HTLC", owner);
        htlc = await HTLCFactory.deploy() as unknown as HTLC;
        await htlc.waitForDeployment();

        
        hashlock = ethers.keccak256(SECRET);

        
        const latestTime = await time.latest();
        timelock = latestTime + 3600;

        
        contractId = ethers.solidityPackedKeccak256(
            ["address", "address", "uint256", "bytes32", "uint256"],
            [buyer.address, seller.address, AMOUNT, hashlock, timelock]
        );
    });

    describe("Locking funds", function () {
        it("Should create a new lock contract", async function () {
            const tx = await htlc.connect(buyer).lock(seller.address, hashlock, timelock, { value: AMOUNT });

            await expect(tx)
                .to.emit(htlc, "LogHTLCNew")
                .withArgs(contractId, buyer.address, seller.address, AMOUNT, hashlock, timelock);

            const contractDetails = await htlc.getContract(contractId);
            expect(contractDetails.sender).to.equal(buyer.address);
            expect(contractDetails.receiver).to.equal(seller.address);
            expect(contractDetails.amount).to.equal(AMOUNT);
            expect(contractDetails.hashlock).to.equal(hashlock);
            expect(contractDetails.timelock).to.equal(timelock);
            expect(contractDetails.withdrawn).to.be.false;
            expect(contractDetails.refunded).to.be.false;
        });

        it("Should fail if amount is 0", async function () {
            await expect(
                htlc.connect(buyer).lock(seller.address, hashlock, timelock, { value: 0 })
            ).to.be.revertedWith("HTLC: Funds must be greater than 0");
        });

        it("Should fail if timelock is in the past", async function () {
            const pastTime = (await time.latest()) - 100;
            await expect(
                htlc.connect(buyer).lock(seller.address, hashlock, pastTime, { value: AMOUNT })
            ).to.be.revertedWith("HTLC: Timelock must be in the future");
        });
    });

    describe("Claiming funds", function () {
        beforeEach(async function () {
            await htlc.connect(buyer).lock(seller.address, hashlock, timelock, { value: AMOUNT });
        });

        it("Should allow receiver to claim funds with correct secret", async function () {
            const sellerInitialBalance = await ethers.provider.getBalance(seller.address);

            const tx = await htlc.connect(seller).claim(contractId, SECRET);
            const receipt = await tx.wait();

            const gasUsed = receipt?.gasUsed || 0n;
            const gasPrice = receipt?.gasPrice || 0n;
            const gasCost = gasUsed * gasPrice;

            await expect(tx)
                .to.emit(htlc, "LogHTLCWithdraw")
                .withArgs(contractId, SECRET, hashlock);

            const contractDetails = await htlc.getContract(contractId);
            expect(contractDetails.withdrawn).to.be.true;

            const sellerFinalBalance = await ethers.provider.getBalance(seller.address);
            
            expect(sellerFinalBalance).to.equal(sellerInitialBalance + AMOUNT - gasCost);
        });

        it("Should fail if wrong secret is provided", async function () {
            const wrongSecret = ethers.encodeBytes32String("wrong password");
            await expect(
                htlc.connect(seller).claim(contractId, wrongSecret)
            ).to.be.revertedWith("HTLC: Hashlock does not match");
        });

        it("Should fail if timelock has expired", async function () {
            await time.increaseTo(timelock + 1);
            await expect(
                htlc.connect(seller).claim(contractId, SECRET)
            ).to.be.revertedWith("HTLC: Timelock expired");
        });

        it("Should fail if already withdrawn", async function () {
            await htlc.connect(seller).claim(contractId, SECRET);
            await expect(
                htlc.connect(seller).claim(contractId, SECRET)
            ).to.be.revertedWith("HTLC: Already withdrawn");
        });
    });

    describe("Refunding funds", function () {
        beforeEach(async function () {
            await htlc.connect(buyer).lock(seller.address, hashlock, timelock, { value: AMOUNT });
        });

        it("Should allow sender to refund after timelock expires", async function () {
            await time.increaseTo(timelock + 1);

            const buyerInitialBalance = await ethers.provider.getBalance(buyer.address);

            const tx = await htlc.connect(buyer).refund(contractId);
            const receipt = await tx.wait();

            const gasUsed = receipt?.gasUsed || 0n;
            const gasPrice = receipt?.gasPrice || 0n;
            const gasCost = gasUsed * gasPrice;

            await expect(tx)
                .to.emit(htlc, "LogHTLCRefund")
                .withArgs(contractId);

            const contractDetails = await htlc.getContract(contractId);
            expect(contractDetails.refunded).to.be.true;

            const buyerFinalBalance = await ethers.provider.getBalance(buyer.address);
            expect(buyerFinalBalance).to.equal(buyerInitialBalance + AMOUNT - gasCost);
        });

        it("Should fail to refund before timelock expires", async function () {
            await expect(
                htlc.connect(buyer).refund(contractId)
            ).to.be.revertedWith("HTLC: Timelock not yet expired");
        });

        it("Should fail if already refunded", async function () {
            await time.increaseTo(timelock + 1);
            await htlc.connect(buyer).refund(contractId);
            await expect(
                htlc.connect(buyer).refund(contractId)
            ).to.be.revertedWith("HTLC: Already refunded");
        });
    });
});
