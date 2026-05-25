import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { EscrowVault } from "../typechain-types";
import { SignerWithAddress } from "@nomicfoundation/hardhat-ethers/signers";


const MockERC20ABI = [
    "constructor(string name_, string symbol_, uint256 initialSupply_)",
    "function name() view returns (string)",
    "function symbol() view returns (string)",
    "function decimals() view returns (uint8)",
    "function totalSupply() view returns (uint256)",
    "function balanceOf(address) view returns (uint256)",
    "function transfer(address to, uint256 amount) returns (bool)",
    "function approve(address spender, uint256 amount) returns (bool)",
    "function allowance(address owner, address spender) view returns (uint256)",
    "function transferFrom(address from, address to, uint256 amount) returns (bool)",
];

const MockERC20Bytecode = `
    // We'll use a Hardhat-compiled MockToken instead
`;

describe("EscrowVault", function () {
    let vault: EscrowVault;
    let mockToken: any;
    let owner: SignerWithAddress;
    let sender: SignerWithAddress;
    let receiver: SignerWithAddress;

    const SECRET = "token-escrow-secret";
    const TOKEN_AMOUNT = ethers.parseEther("100.0");
    const INITIAL_SUPPLY = ethers.parseEther("10000.0");

    let hashlock: string;
    let timelock: number;

    before(async function () {
        
        
        const MockTokenSource = `
            // SPDX-License-Identifier: MIT
            pragma solidity ^0.8.28;
            contract MockToken {
                string public name;
                string public symbol;
                uint8 public decimals = 18;
                uint256 public totalSupply;
                mapping(address => uint256) public balanceOf;
                mapping(address => mapping(address => uint256)) public allowance;
                constructor(string memory _name, string memory _symbol, uint256 _initialSupply) {
                    name = _name;
                    symbol = _symbol;
                    totalSupply = _initialSupply;
                    balanceOf[msg.sender] = _initialSupply;
                }
                function transfer(address to, uint256 amount) external returns (bool) {
                    require(balanceOf[msg.sender] >= amount, "Insufficient balance");
                    balanceOf[msg.sender] -= amount;
                    balanceOf[to] += amount;
                    return true;
                }
                function approve(address spender, uint256 amount) external returns (bool) {
                    allowance[msg.sender][spender] = amount;
                    return true;
                }
                function transferFrom(address from, address to, uint256 amount) external returns (bool) {
                    require(balanceOf[from] >= amount, "Insufficient balance");
                    require(allowance[from][msg.sender] >= amount, "Insufficient allowance");
                    allowance[from][msg.sender] -= amount;
                    balanceOf[from] -= amount;
                    balanceOf[to] += amount;
                    return true;
                }
            }
        `;
        
    });

    beforeEach(async function () {
        [owner, sender, receiver] = await ethers.getSigners();

        
        const MockTokenFactory = await ethers.getContractFactory("MockToken", owner);
        mockToken = await MockTokenFactory.deploy("Mock Token", "MTK", INITIAL_SUPPLY);
        await mockToken.waitForDeployment();

        
        await mockToken.connect(owner).transfer(sender.address, TOKEN_AMOUNT * 5n);

        
        const VaultFactory = await ethers.getContractFactory("EscrowVault", owner);
        vault = (await VaultFactory.deploy()) as unknown as EscrowVault;
        await vault.waitForDeployment();

        hashlock = ethers.sha256(ethers.toUtf8Bytes(SECRET));
        const latestTime = await time.latest();
        timelock = latestTime + 3600;
    });

    describe("Locking Tokens", function () {
        it("Should lock tokens successfully", async function () {
            const tokenAddr = await mockToken.getAddress();
            const vaultAddr = await vault.getAddress();

            
            await mockToken.connect(sender).approve(vaultAddr, TOKEN_AMOUNT);

            const tx = await vault.connect(sender).lockTokens(
                receiver.address,
                hashlock,
                timelock,
                tokenAddr,
                TOKEN_AMOUNT
            );

            await expect(tx).to.emit(vault, "TokensLocked");

            
            expect(await mockToken.balanceOf(vaultAddr)).to.equal(TOKEN_AMOUNT);
            expect(await vault.getTotalLockCount()).to.equal(1);
        });

        it("Should reject lock with zero amount", async function () {
            const tokenAddr = await mockToken.getAddress();
            await expect(
                vault.connect(sender).lockTokens(receiver.address, hashlock, timelock, tokenAddr, 0)
            ).to.be.revertedWith("Vault: Amount must be > 0");
        });

        it("Should reject lock with zero receiver", async function () {
            const tokenAddr = await mockToken.getAddress();
            await expect(
                vault.connect(sender).lockTokens(ethers.ZeroAddress, hashlock, timelock, tokenAddr, TOKEN_AMOUNT)
            ).to.be.revertedWith("Vault: Invalid receiver");
        });

        it("Should reject lock without sufficient allowance", async function () {
            const tokenAddr = await mockToken.getAddress();
            await expect(
                vault.connect(sender).lockTokens(receiver.address, hashlock, timelock, tokenAddr, TOKEN_AMOUNT)
            ).to.be.revertedWith("Vault: Insufficient token allowance");
        });

        it("Should reject lock with past timelock", async function () {
            const tokenAddr = await mockToken.getAddress();
            const vaultAddr = await vault.getAddress();
            await mockToken.connect(sender).approve(vaultAddr, TOKEN_AMOUNT);

            const pastTime = (await time.latest()) - 100;
            await expect(
                vault.connect(sender).lockTokens(receiver.address, hashlock, pastTime, tokenAddr, TOKEN_AMOUNT)
            ).to.be.revertedWith("Vault: Timelock must be in the future");
        });
    });

    describe("Claiming Tokens", function () {
        let lockId: string;

        beforeEach(async function () {
            const tokenAddr = await mockToken.getAddress();
            const vaultAddr = await vault.getAddress();
            await mockToken.connect(sender).approve(vaultAddr, TOKEN_AMOUNT);
            await vault.connect(sender).lockTokens(receiver.address, hashlock, timelock, tokenAddr, TOKEN_AMOUNT);

            const allIds = await vault.getAllLockIds();
            lockId = allIds[0];
        });

        it("Should allow receiver to claim with valid secret", async function () {
            const receiverBalBefore = await mockToken.balanceOf(receiver.address);

            const tx = await vault.connect(receiver).claimTokens(lockId, SECRET);
            await expect(tx).to.emit(vault, "TokensClaimed");

            const receiverBalAfter = await mockToken.balanceOf(receiver.address);
            expect(receiverBalAfter - receiverBalBefore).to.equal(TOKEN_AMOUNT);

            const details = await vault.getLockDetails(lockId);
            expect(details.withdrawn).to.be.true;
        });

        it("Should reject claim with wrong secret", async function () {
            await expect(
                vault.connect(receiver).claimTokens(lockId, "wrong-secret")
            ).to.be.revertedWith("Vault: Hashlock mismatch");
        });

        it("Should reject claim after timelock expired", async function () {
            await time.increaseTo(timelock + 1);
            await expect(
                vault.connect(receiver).claimTokens(lockId, SECRET)
            ).to.be.revertedWith("Vault: Timelock expired");
        });

        it("Should reject double claim", async function () {
            await vault.connect(receiver).claimTokens(lockId, SECRET);
            await expect(
                vault.connect(receiver).claimTokens(lockId, SECRET)
            ).to.be.revertedWith("Vault: Already claimed");
        });
    });

    describe("Refunding Tokens", function () {
        let lockId: string;

        beforeEach(async function () {
            const tokenAddr = await mockToken.getAddress();
            const vaultAddr = await vault.getAddress();
            await mockToken.connect(sender).approve(vaultAddr, TOKEN_AMOUNT);
            await vault.connect(sender).lockTokens(receiver.address, hashlock, timelock, tokenAddr, TOKEN_AMOUNT);

            const allIds = await vault.getAllLockIds();
            lockId = allIds[0];
        });

        it("Should refund tokens after timelock expires", async function () {
            const senderBalBefore = await mockToken.balanceOf(sender.address);
            await time.increaseTo(timelock + 1);

            const tx = await vault.connect(sender).refundTokens(lockId);
            await expect(tx).to.emit(vault, "TokensRefunded");

            const senderBalAfter = await mockToken.balanceOf(sender.address);
            expect(senderBalAfter - senderBalBefore).to.equal(TOKEN_AMOUNT);

            const details = await vault.getLockDetails(lockId);
            expect(details.refunded).to.be.true;
        });

        it("Should reject refund before timelock expires", async function () {
            await expect(
                vault.connect(sender).refundTokens(lockId)
            ).to.be.revertedWith("Vault: Timelock not yet expired");
        });

        it("Should reject refund if already claimed", async function () {
            await vault.connect(receiver).claimTokens(lockId, SECRET);
            await time.increaseTo(timelock + 1);
            await expect(
                vault.connect(sender).refundTokens(lockId)
            ).to.be.revertedWith("Vault: Already claimed");
        });
    });

    describe("View Functions", function () {
        it("Should track sender and receiver locks", async function () {
            const tokenAddr = await mockToken.getAddress();
            const vaultAddr = await vault.getAddress();
            await mockToken.connect(sender).approve(vaultAddr, TOKEN_AMOUNT);
            await vault.connect(sender).lockTokens(receiver.address, hashlock, timelock, tokenAddr, TOKEN_AMOUNT);

            const senderLocks = await vault.getSenderLocks(sender.address);
            const receiverLocks = await vault.getReceiverLocks(receiver.address);

            expect(senderLocks.length).to.equal(1);
            expect(receiverLocks.length).to.equal(1);
            expect(senderLocks[0]).to.equal(receiverLocks[0]);
        });
    });
});
