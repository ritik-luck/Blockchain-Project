// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;


interface IERC20 {
    function totalSupply() external view returns (uint256);
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function allowance(address owner, address spender) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}


contract EscrowVault {
    

    
    struct TokenLock {
        address sender;
        address receiver;
        address token;        
        uint256 amount;
        bytes32 hashlock;
        uint256 timelock;
        bool withdrawn;
        bool refunded;
    }

    

    
    mapping(bytes32 => TokenLock) public tokenLocks;

    
    bytes32[] public allLockIds;

    
    mapping(address => bytes32[]) public senderLocks;

    
    mapping(address => bytes32[]) public receiverLocks;

    

    event TokensLocked(
        bytes32 indexed lockId,
        address indexed sender,
        address indexed receiver,
        address token,
        uint256 amount,
        bytes32 hashlock,
        uint256 timelock
    );

    event TokensClaimed(bytes32 indexed lockId, string secret, bytes32 hashlock);
    event TokensRefunded(bytes32 indexed lockId);

    

    modifier lockExists(bytes32 _lockId) {
        require(tokenLocks[_lockId].sender != address(0), "Vault: Lock does not exist");
        _;
    }

    modifier hashlockMatches(bytes32 _lockId, string memory _secret) {
        require(
            tokenLocks[_lockId].hashlock == sha256(abi.encodePacked(_secret)),
            "Vault: Hashlock mismatch"
        );
        _;
    }

    modifier claimable(bytes32 _lockId) {
        require(!tokenLocks[_lockId].withdrawn, "Vault: Already claimed");
        require(!tokenLocks[_lockId].refunded, "Vault: Already refunded");
        require(tokenLocks[_lockId].timelock > block.timestamp, "Vault: Timelock expired");
        _;
    }

    modifier refundable(bytes32 _lockId) {
        require(!tokenLocks[_lockId].withdrawn, "Vault: Already claimed");
        require(!tokenLocks[_lockId].refunded, "Vault: Already refunded");
        require(tokenLocks[_lockId].timelock <= block.timestamp, "Vault: Timelock not yet expired");
        _;
    }

    

    
    function lockTokens(
        address _receiver,
        bytes32 _hashlock,
        uint256 _timelock,
        address _token,
        uint256 _amount
    ) external returns (bytes32 lockId) {
        require(_amount > 0, "Vault: Amount must be > 0");
        require(_receiver != address(0), "Vault: Invalid receiver");
        require(_token != address(0), "Vault: Invalid token address");
        require(_timelock > block.timestamp, "Vault: Timelock must be in the future");

        
        IERC20 token = IERC20(_token);
        require(
            token.allowance(msg.sender, address(this)) >= _amount,
            "Vault: Insufficient token allowance"
        );
        require(
            token.transferFrom(msg.sender, address(this), _amount),
            "Vault: Token transfer failed"
        );

        lockId = sha256(
            abi.encodePacked(
                msg.sender,
                _receiver,
                _token,
                _amount,
                _hashlock,
                _timelock
            )
        );

        require(tokenLocks[lockId].sender == address(0), "Vault: Lock already exists");

        tokenLocks[lockId] = TokenLock({
            sender: msg.sender,
            receiver: _receiver,
            token: _token,
            amount: _amount,
            hashlock: _hashlock,
            timelock: _timelock,
            withdrawn: false,
            refunded: false
        });

        allLockIds.push(lockId);
        senderLocks[msg.sender].push(lockId);
        receiverLocks[_receiver].push(lockId);

        emit TokensLocked(lockId, msg.sender, _receiver, _token, _amount, _hashlock, _timelock);
    }

    
    function claimTokens(bytes32 _lockId, string memory _secret)
        external
        lockExists(_lockId)
        hashlockMatches(_lockId, _secret)
        claimable(_lockId)
        returns (bool success)
    {
        TokenLock storage tl = tokenLocks[_lockId];
        tl.withdrawn = true;

        IERC20 token = IERC20(tl.token);
        require(token.transfer(tl.receiver, tl.amount), "Vault: Token transfer failed");

        emit TokensClaimed(_lockId, _secret, tl.hashlock);
        return true;
    }

    
    function refundTokens(bytes32 _lockId)
        external
        lockExists(_lockId)
        refundable(_lockId)
        returns (bool success)
    {
        TokenLock storage tl = tokenLocks[_lockId];
        tl.refunded = true;

        IERC20 token = IERC20(tl.token);
        require(token.transfer(tl.sender, tl.amount), "Vault: Token transfer failed");

        emit TokensRefunded(_lockId);
        return true;
    }

    

    
    function getAllLockIds() external view returns (bytes32[] memory) {
        return allLockIds;
    }

    
    function getTotalLockCount() external view returns (uint256) {
        return allLockIds.length;
    }

    
    function getSenderLocks(address _sender) external view returns (bytes32[] memory) {
        return senderLocks[_sender];
    }

    
    function getReceiverLocks(address _receiver) external view returns (bytes32[] memory) {
        return receiverLocks[_receiver];
    }

    
    function getLockDetails(bytes32 _lockId)
        external
        view
        returns (
            address sender,
            address receiver,
            address token,
            uint256 amount,
            bytes32 hashlock,
            uint256 timelock,
            bool withdrawn,
            bool refunded
        )
    {
        TokenLock memory tl = tokenLocks[_lockId];
        return (
            tl.sender,
            tl.receiver,
            tl.token,
            tl.amount,
            tl.hashlock,
            tl.timelock,
            tl.withdrawn,
            tl.refunded
        );
    }
}
