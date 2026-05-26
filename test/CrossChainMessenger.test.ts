import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { CrossChainMessenger } from "../typechain-types";
import { SignerWithAddress } from "@nomicfoundation/hardhat-ethers/signers";

describe("CrossChainMessenger", function () {
    let messenger: CrossChainMessenger;
    let alice: SignerWithAddress;
    let bob: SignerWithAddress;
    let charlie: SignerWithAddress;

    const SECRET = "cross-chain-secret-xyz";
    let hashlock: string;
    let sourceTimelock: number;
    let destTimelock: number;

    const SOURCE_CHAIN_ID = 11155111; 
    const DEST_CHAIN_ID = 80002;     
    const SOURCE_AMOUNT = ethers.parseEther("1.0");
    const DEST_AMOUNT = ethers.parseEther("500.0"); 

    beforeEach(async function () {
        [alice, bob, charlie] = await ethers.getSigners();

        const MessengerFactory = await ethers.getContractFactory("CrossChainMessenger", alice);
        messenger = (await MessengerFactory.deploy()) as unknown as CrossChainMessenger;
        await messenger.waitForDeployment();

        hashlock = ethers.sha256(ethers.toUtf8Bytes(SECRET));
        const latestTime = await time.latest();
        sourceTimelock = latestTime + 7200; 
        destTimelock = latestTime + 3600;   
    });

    describe("Initiating Swaps", function () {
        it("Should initiate a swap successfully", async function () {
            const tx = await messenger.connect(alice).initiateSwap(
                bob.address,
                hashlock,
                SOURCE_CHAIN_ID,
                DEST_CHAIN_ID,
                SOURCE_AMOUNT,
                DEST_AMOUNT,
                sourceTimelock,
                destTimelock
            );

            await expect(tx).to.emit(messenger, "SwapInitiated");
            expect(await messenger.getTotalSwapCount()).to.equal(1);
        });

        it("Should reject swap with self", async function () {
            await expect(
                messenger.connect(alice).initiateSwap(
                    alice.address, hashlock, SOURCE_CHAIN_ID, DEST_CHAIN_ID,
                    SOURCE_AMOUNT, DEST_AMOUNT, sourceTimelock, destTimelock
                )
            ).to.be.revertedWith("Messenger: Cannot swap with self");
        });

        it("Should reject swap with same chain IDs", async function () {
            await expect(
                messenger.connect(alice).initiateSwap(
                    bob.address, hashlock, SOURCE_CHAIN_ID, SOURCE_CHAIN_ID,
                    SOURCE_AMOUNT, DEST_AMOUNT, sourceTimelock, destTimelock
                )
            ).to.be.revertedWith("Messenger: Chains must be different");
        });

        it("Should reject if dest timelock >= source timelock", async function () {
            await expect(
                messenger.connect(alice).initiateSwap(
                    bob.address, hashlock, SOURCE_CHAIN_ID, DEST_CHAIN_ID,
                    SOURCE_AMOUNT, DEST_AMOUNT, sourceTimelock, sourceTimelock + 100
                )
            ).to.be.revertedWith("Messenger: Dest timelock must be shorter than source");
        });

        it("Should reject zero amounts", async function () {
            await expect(
                messenger.connect(alice).initiateSwap(
                    bob.address, hashlock, SOURCE_CHAIN_ID, DEST_CHAIN_ID,
                    0, DEST_AMOUNT, sourceTimelock, destTimelock
                )
            ).to.be.revertedWith("Messenger: Amounts must be > 0");
        });

        it("Should reject duplicate hashlock", async function () {
            await messenger.connect(alice).initiateSwap(
                bob.address, hashlock, SOURCE_CHAIN_ID, DEST_CHAIN_ID,
                SOURCE_AMOUNT, DEST_AMOUNT, sourceTimelock, destTimelock
            );

            await expect(
                messenger.connect(alice).initiateSwap(
                    bob.address, hashlock, SOURCE_CHAIN_ID, DEST_CHAIN_ID,
                    SOURCE_AMOUNT, DEST_AMOUNT, sourceTimelock, destTimelock
                )
            ).to.be.revertedWith("Messenger: Hashlock already used");
        });
    });

    describe("Swap Lifecycle", function () {
        let swapId: string;

        beforeEach(async function () {
            await messenger.connect(alice).initiateSwap(
                bob.address, hashlock, SOURCE_CHAIN_ID, DEST_CHAIN_ID,
                SOURCE_AMOUNT, DEST_AMOUNT, sourceTimelock, destTimelock
            );
            const allSwaps = await messenger.getAllSwapIds();
            swapId = allSwaps[0];
        });

        it("Should record source lock", async function () {
            const fakeHTLCId = ethers.sha256(ethers.toUtf8Bytes("source-htlc-id"));
            const tx = await messenger.connect(alice).recordSourceLock(swapId, fakeHTLCId);

            await expect(tx).to.emit(messenger, "SourceLocked").withArgs(swapId, fakeHTLCId, SOURCE_AMOUNT);

            const details = await messenger.getSwapDetails(swapId);
            expect(details.status).to.equal(2); 
            expect(details.sourceHTLCId).to.equal(fakeHTLCId);
        });

        it("Should reject source lock from non-initiator", async function () {
            const fakeHTLCId = ethers.sha256(ethers.toUtf8Bytes("src"));
            await expect(
                messenger.connect(bob).recordSourceLock(swapId, fakeHTLCId)
            ).to.be.revertedWith("Messenger: Only initiator can record source lock");
        });

        it("Should record dest lock after source lock", async function () {
            const srcId = ethers.sha256(ethers.toUtf8Bytes("src"));
            const destId = ethers.sha256(ethers.toUtf8Bytes("dest"));

            await messenger.connect(alice).recordSourceLock(swapId, srcId);
            const tx = await messenger.connect(bob).recordDestLock(swapId, destId);

            await expect(tx).to.emit(messenger, "DestinationLocked").withArgs(swapId, destId, DEST_AMOUNT);

            const details = await messenger.getSwapDetails(swapId);
            expect(details.status).to.equal(3); 
        });

        it("Should reject dest lock without source lock", async function () {
            const destId = ethers.sha256(ethers.toUtf8Bytes("dest"));
            await expect(
                messenger.connect(bob).recordDestLock(swapId, destId)
            ).to.be.revertedWith("Messenger: Source must be locked first");
        });

        it("Should complete swap after both locks", async function () {
            const srcId = ethers.sha256(ethers.toUtf8Bytes("src"));
            const destId = ethers.sha256(ethers.toUtf8Bytes("dest"));

            await messenger.connect(alice).recordSourceLock(swapId, srcId);
            await messenger.connect(bob).recordDestLock(swapId, destId);
            const tx = await messenger.connect(alice).completeSwap(swapId);

            await expect(tx).to.emit(messenger, "SwapCompleted").withArgs(swapId);

            const details = await messenger.getSwapDetails(swapId);
            expect(details.status).to.equal(4); 
        });

        it("Should allow refund from INITIATED state", async function () {
            const tx = await messenger.connect(alice).refundSwap(swapId);
            await expect(tx).to.emit(messenger, "SwapRefunded").withArgs(swapId);

            const details = await messenger.getSwapDetails(swapId);
            expect(details.status).to.equal(5); 
        });

        it("Should reject non-participant actions", async function () {
            const srcId = ethers.sha256(ethers.toUtf8Bytes("src"));
            await expect(
                messenger.connect(charlie).recordSourceLock(swapId, srcId)
            ).to.be.revertedWith("Messenger: Not a participant");
        });
    });

    describe("View Functions", function () {
        it("Should track user swaps", async function () {
            await messenger.connect(alice).initiateSwap(
                bob.address, hashlock, SOURCE_CHAIN_ID, DEST_CHAIN_ID,
                SOURCE_AMOUNT, DEST_AMOUNT, sourceTimelock, destTimelock
            );

            const aliceSwaps = await messenger.getUserSwaps(alice.address);
            const bobSwaps = await messenger.getUserSwaps(bob.address);
            expect(aliceSwaps.length).to.equal(1);
            expect(bobSwaps.length).to.equal(1);
            expect(aliceSwaps[0]).to.equal(bobSwaps[0]);
        });

        it("Should lookup swap by hashlock", async function () {
            await messenger.connect(alice).initiateSwap(
                bob.address, hashlock, SOURCE_CHAIN_ID, DEST_CHAIN_ID,
                SOURCE_AMOUNT, DEST_AMOUNT, sourceTimelock, destTimelock
            );

            const swapId = await messenger.getSwapByHashlock(hashlock);
            expect(swapId).to.not.equal(ethers.ZeroHash);
        });
    });
});
