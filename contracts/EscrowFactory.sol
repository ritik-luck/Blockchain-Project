// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "./HTLC.sol";


contract EscrowFactory {
    
    HTLC public immutable htlc;

    
    bytes32[] public allContractIds;

    
    mapping(address => bytes32[]) public senderContracts;

    
    mapping(address => bytes32[]) public receiverContracts;

    
    mapping(bytes32 => address) public escrowSenders;

    
    mapping(bytes32 => bool) public isFactoryContract;

    
    event EscrowCreated(
        bytes32 indexed contractId,
        address indexed sender,
        address indexed receiver,
        uint256 amount,
        bytes32 hashlock,
        uint256 timelock
    );

    
    event EscrowClaimed(bytes32 indexed contractId, address indexed claimedBy);

    
    event EscrowRefunded(bytes32 indexed contractId, address indexed refundedTo);

    
    constructor(address _htlc) {
        require(_htlc != address(0), "Factory: Invalid HTLC address");
        htlc = HTLC(_htlc);
    }

    
    function createEscrow(
        address _receiver,
        bytes32 _hashlock,
        uint256 _timelock
    ) external payable returns (bytes32 contractId) {
        require(msg.value > 0, "Factory: Must send funds");
        require(_receiver != address(0), "Factory: Invalid receiver");
        require(_timelock > block.timestamp, "Factory: Timelock must be in the future");

        
        contractId = htlc.lock{value: msg.value}(_receiver, _hashlock, _timelock);

        
        allContractIds.push(contractId);
        senderContracts[msg.sender].push(contractId);
        receiverContracts[_receiver].push(contractId);
        isFactoryContract[contractId] = true;
        escrowSenders[contractId] = msg.sender;

        emit EscrowCreated(contractId, msg.sender, _receiver, msg.value, _hashlock, _timelock);
    }

    
    function claimEscrow(bytes32 _contractId, bytes32 _secret) external {
        require(isFactoryContract[_contractId], "Factory: Not a factory contract");

        
        (, address receiver, , , , , ) = htlc.getContract(_contractId);
        require(msg.sender == receiver, "Factory: Only receiver can claim");

        htlc.claim(_contractId, _secret);
        emit EscrowClaimed(_contractId, msg.sender);
    }

    
    function refundEscrow(bytes32 _contractId) external {
        require(isFactoryContract[_contractId], "Factory: Not a factory contract");
        
        
        address originalSender = escrowSenders[_contractId];
        require(msg.sender == originalSender, "Factory: Only sender can refund");
        
        
        ( , , uint256 amount, , , , ) = htlc.getContract(_contractId);

        
        htlc.refund(_contractId);
        
        
        (bool success, ) = payable(originalSender).call{value: amount}("");
        require(success, "Factory: Refund transfer failed");

        emit EscrowRefunded(_contractId, originalSender);
    }

    
    receive() external payable {}

    

    
    function getAllContractIds() external view returns (bytes32[] memory) {
        return allContractIds;
    }

    
    function getTotalEscrowCount() external view returns (uint256) {
        return allContractIds.length;
    }

    
    function getSenderContracts(address _sender) external view returns (bytes32[] memory) {
        return senderContracts[_sender];
    }

    
    function getReceiverContracts(address _receiver) external view returns (bytes32[] memory) {
        return receiverContracts[_receiver];
    }

    
    function getEscrowDetails(bytes32 _contractId)
        external
        view
        returns (
            address sender,
            address receiver,
            uint256 amount,
            bytes32 hashlock,
            uint256 timelock,
            bool withdrawn,
            bool refunded
        )
    {
        return htlc.getContract(_contractId);
    }
}
