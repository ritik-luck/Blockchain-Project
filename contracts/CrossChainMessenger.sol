// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;


contract CrossChainMessenger {
    

    
    enum SwapStatus {
        NONE,           
        INITIATED,      
        SOURCE_LOCKED,  
        DEST_LOCKED,    
        COMPLETED,      
        REFUNDED        
    }

    

    
    struct SwapDetails {
        bytes32 swapId;
        address initiator;          
        address counterparty;       
        uint256 sourceChainId;      
        uint256 destChainId;        
        bytes32 sourceHTLCId;       
        bytes32 destHTLCId;         
        bytes32 hashlock;           
        uint256 sourceAmount;       
        uint256 destAmount;         
        uint256 sourceTimelock;     
        uint256 destTimelock;       
        SwapStatus status;
        uint256 createdAt;
    }

    

    
    mapping(bytes32 => SwapDetails) public swaps;

    
    bytes32[] public allSwapIds;

    
    mapping(address => bytes32[]) public userSwaps;

    
    mapping(bytes32 => bytes32) public hashlockToSwap;

    

    event SwapInitiated(
        bytes32 indexed swapId,
        address indexed initiator,
        address indexed counterparty,
        bytes32 hashlock,
        uint256 sourceChainId,
        uint256 destChainId
    );

    event SourceLocked(bytes32 indexed swapId, bytes32 sourceHTLCId, uint256 amount);
    event DestinationLocked(bytes32 indexed swapId, bytes32 destHTLCId, uint256 amount);
    event SwapCompleted(bytes32 indexed swapId);
    event SwapRefunded(bytes32 indexed swapId);

    

    modifier onlySwapParticipant(bytes32 _swapId) {
        SwapDetails storage s = swaps[_swapId];
        require(
            msg.sender == s.initiator || msg.sender == s.counterparty,
            "Messenger: Not a participant"
        );
        _;
    }

    modifier swapExists(bytes32 _swapId) {
        require(swaps[_swapId].status != SwapStatus.NONE, "Messenger: Swap does not exist");
        _;
    }

    

    
    function initiateSwap(
        address _counterparty,
        bytes32 _hashlock,
        uint256 _sourceChainId,
        uint256 _destChainId,
        uint256 _sourceAmount,
        uint256 _destAmount,
        uint256 _sourceTimelock,
        uint256 _destTimelock
    ) external returns (bytes32 swapId) {
        require(_counterparty != address(0), "Messenger: Invalid counterparty");
        require(_counterparty != msg.sender, "Messenger: Cannot swap with self");
        require(_sourceChainId != _destChainId, "Messenger: Chains must be different");
        require(_sourceAmount > 0 && _destAmount > 0, "Messenger: Amounts must be > 0");
        require(_sourceTimelock > block.timestamp, "Messenger: Source timelock in past");
        require(_destTimelock > block.timestamp, "Messenger: Dest timelock in past");
        require(
            _destTimelock < _sourceTimelock,
            "Messenger: Dest timelock must be shorter than source"
        );
        require(hashlockToSwap[_hashlock] == bytes32(0), "Messenger: Hashlock already used");

        swapId = keccak256(
            abi.encodePacked(
                msg.sender,
                _counterparty,
                _hashlock,
                _sourceChainId,
                _destChainId,
                block.timestamp
            )
        );

        swaps[swapId] = SwapDetails({
            swapId: swapId,
            initiator: msg.sender,
            counterparty: _counterparty,
            sourceChainId: _sourceChainId,
            destChainId: _destChainId,
            sourceHTLCId: bytes32(0),
            destHTLCId: bytes32(0),
            hashlock: _hashlock,
            sourceAmount: _sourceAmount,
            destAmount: _destAmount,
            sourceTimelock: _sourceTimelock,
            destTimelock: _destTimelock,
            status: SwapStatus.INITIATED,
            createdAt: block.timestamp
        });

        allSwapIds.push(swapId);
        userSwaps[msg.sender].push(swapId);
        userSwaps[_counterparty].push(swapId);
        hashlockToSwap[_hashlock] = swapId;

        emit SwapInitiated(swapId, msg.sender, _counterparty, _hashlock, _sourceChainId, _destChainId);
    }

    
    function recordSourceLock(bytes32 _swapId, bytes32 _sourceHTLCId)
        external
        swapExists(_swapId)
        onlySwapParticipant(_swapId)
    {
        SwapDetails storage s = swaps[_swapId];
        require(s.status == SwapStatus.INITIATED, "Messenger: Invalid status for source lock");
        require(msg.sender == s.initiator, "Messenger: Only initiator can record source lock");

        s.sourceHTLCId = _sourceHTLCId;
        s.status = SwapStatus.SOURCE_LOCKED;

        emit SourceLocked(_swapId, _sourceHTLCId, s.sourceAmount);
    }

    
    function recordDestLock(bytes32 _swapId, bytes32 _destHTLCId)
        external
        swapExists(_swapId)
        onlySwapParticipant(_swapId)
    {
        SwapDetails storage s = swaps[_swapId];
        require(s.status == SwapStatus.SOURCE_LOCKED, "Messenger: Source must be locked first");
        require(msg.sender == s.counterparty, "Messenger: Only counterparty can record dest lock");

        s.destHTLCId = _destHTLCId;
        s.status = SwapStatus.DEST_LOCKED;

        emit DestinationLocked(_swapId, _destHTLCId, s.destAmount);
    }

    
    function completeSwap(bytes32 _swapId)
        external
        swapExists(_swapId)
        onlySwapParticipant(_swapId)
    {
        SwapDetails storage s = swaps[_swapId];
        require(s.status == SwapStatus.DEST_LOCKED, "Messenger: Swap not ready for completion");

        s.status = SwapStatus.COMPLETED;
        emit SwapCompleted(_swapId);
    }

    
    function refundSwap(bytes32 _swapId)
        external
        swapExists(_swapId)
        onlySwapParticipant(_swapId)
    {
        SwapDetails storage s = swaps[_swapId];
        require(
            s.status == SwapStatus.INITIATED ||
            s.status == SwapStatus.SOURCE_LOCKED ||
            s.status == SwapStatus.DEST_LOCKED,
            "Messenger: Cannot refund in current status"
        );

        s.status = SwapStatus.REFUNDED;
        emit SwapRefunded(_swapId);
    }

    

    
    function getAllSwapIds() external view returns (bytes32[] memory) {
        return allSwapIds;
    }

    
    function getTotalSwapCount() external view returns (uint256) {
        return allSwapIds.length;
    }

    
    function getUserSwaps(address _user) external view returns (bytes32[] memory) {
        return userSwaps[_user];
    }

    
    function getSwapDetails(bytes32 _swapId) external view returns (SwapDetails memory) {
        return swaps[_swapId];
    }

    
    function getSwapByHashlock(bytes32 _hashlock) external view returns (bytes32) {
        return hashlockToSwap[_hashlock];
    }
}
