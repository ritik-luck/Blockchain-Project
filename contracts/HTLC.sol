// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;


contract HTLC {
    struct LockDetails {
        address sender;
        address receiver;
        uint256 amount;
        bytes32 hashlock;
        uint256 timelock; 
        bool withdrawn;
        bool refunded;
    }

    mapping(bytes32 => LockDetails) public contracts;

    event LogHTLCNew(
        bytes32 indexed contractId,
        address indexed sender,
        address indexed receiver,
        uint256 amount,
        bytes32 hashlock,
        uint256 timelock
    );

    event LogHTLCWithdraw(bytes32 indexed contractId, bytes32 secret, bytes32 hashlock);
    event LogHTLCRefund(bytes32 indexed contractId);

    modifier contractExists(bytes32 _contractId) {
        require(contracts[_contractId].sender != address(0), "HTLC: Contract does not exist");
        _;
    }

    modifier hashlockMatches(bytes32 _contractId, bytes32 _secret) {
        require(
            contracts[_contractId].hashlock == keccak256(abi.encodePacked(_secret)),
            "HTLC: Hashlock does not match"
        );
        _;
    }

    modifier claimable(bytes32 _contractId) {
        require(contracts[_contractId].withdrawn == false, "HTLC: Already withdrawn");
        require(contracts[_contractId].refunded == false, "HTLC: Already refunded");
        require(contracts[_contractId].timelock > block.timestamp, "HTLC: Timelock expired");
        _;
    }

    modifier refundable(bytes32 _contractId) {
        require(contracts[_contractId].withdrawn == false, "HTLC: Already withdrawn");
        require(contracts[_contractId].refunded == false, "HTLC: Already refunded");
        require(contracts[_contractId].timelock <= block.timestamp, "HTLC: Timelock not yet expired");
        _;
    }

    
    function lock(address _receiver, bytes32 _hashlock, uint256 _timelock)
        external
        payable
        returns (bytes32 contractId)
    {
        require(msg.value > 0, "HTLC: Funds must be greater than 0");
        require(_timelock > block.timestamp, "HTLC: Timelock must be in the future");

        contractId = keccak256(
            abi.encodePacked(
                msg.sender,
                _receiver,
                msg.value,
                _hashlock,
                _timelock
            )
        );

        require(contracts[contractId].sender == address(0), "HTLC: Contract already exists");

        contracts[contractId] = LockDetails(
            msg.sender,
            _receiver,
            msg.value,
            _hashlock,
            _timelock,
            false,
            false
        );

        emit LogHTLCNew(contractId, msg.sender, _receiver, msg.value, _hashlock, _timelock);
    }

    
    function claim(bytes32 _contractId, bytes32 _secret)
        external
        contractExists(_contractId)
        hashlockMatches(_contractId, _secret)
        claimable(_contractId)
        returns (bool)
    {
        LockDetails storage c = contracts[_contractId];
        
        
        
        require(msg.sender == c.receiver || tx.origin == c.receiver, "HTLC: Only receiver can claim");

        c.withdrawn = true;
        
        
        (bool success, ) = payable(c.receiver).call{value: c.amount}("");
        require(success, "HTLC: Transfer failed");

        emit LogHTLCWithdraw(_contractId, _secret, c.hashlock);
        return true;
    }

    
    function refund(bytes32 _contractId)
        external
        contractExists(_contractId)
        refundable(_contractId)
        returns (bool)
    {
        LockDetails storage c = contracts[_contractId];

        
        require(msg.sender == c.sender || tx.origin == c.sender, "HTLC: Only sender can refund");

        c.refunded = true;

        
        (bool success, ) = payable(c.sender).call{value: c.amount}("");
        require(success, "HTLC: Transfer failed");

        emit LogHTLCRefund(_contractId);
        return true;
    }

    
    function getContract(bytes32 _contractId)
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
        LockDetails memory c = contracts[_contractId];
        return (
            c.sender,
            c.receiver,
            c.amount,
            c.hashlock,
            c.timelock,
            c.withdrawn,
            c.refunded
        );
    }
}
