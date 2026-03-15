// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import { FHE, euint64, externalEuint64, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig }                   from "@fhevm/solidity/config/ZamaConfig.sol";

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract ConfidentialUSDC is
    ZamaEthereumConfig,
    Ownable,
    ReentrancyGuard
{
    // ─── Token Metadata ────────────────────────────────────────────────────────
    string public constant name     = "Confidential USDC";
    string public constant symbol   = "cUSDC";
    uint8  public constant decimals = 6;

    // ─── Underlying Asset ──────────────────────────────────────────────────────
    IERC20 public immutable usdc;

    // ─── Encrypted State ───────────────────────────────────────────────────────
    mapping(address => euint64) private _encBalances;
    mapping(address => mapping(address => euint64)) private _encAllowances;

    /// @dev Plain-text total supply — not sensitive
    uint256 public totalSupply;

    // ─── Authorised callers for internalTransfer ───────────────────────────────
    /// @dev Only contracts registered here can call internalTransfer().
    ///      The deployer registers the Payroll contract address after deployment.
    mapping(address => bool) public authorisedCallers;

    // ─── Events ────────────────────────────────────────────────────────────────
    event Wrap(address indexed account, uint256 amount);
    event Unwrap(address indexed account, uint256 amount);
    event ConfidentialTransfer(address indexed from, address indexed to);
    event ConfidentialApproval(address indexed owner, address indexed spender);
    event CallerAuthorised(address indexed caller);
    event CallerRevoked(address indexed caller);

    modifier onlyAuthorised() {
        require(authorisedCallers[msg.sender], "cUSDC: unauthorised caller");
        _;
    }

    // ─── Constructor ───────────────────────────────────────────────────────────
    constructor(address _usdc) Ownable(msg.sender) {
        require(_usdc != address(0), "cUSDC: zero address");
        usdc = IERC20(_usdc);
    }

    // ─── Authorisation management (owner only) ─────────────────────────────────
    function authoriseCaller(address caller) external onlyOwner {
        authorisedCallers[caller] = true;
        emit CallerAuthorised(caller);
    }

    function revokeCaller(address caller) external onlyOwner {
        authorisedCallers[caller] = false;
        emit CallerRevoked(caller);
    }

    // ──────────────────────────────────────────────────────────────────────────
    //  WRAP / UNWRAP
    // ──────────────────────────────────────────────────────────────────────────

    function wrap(uint256 amount) external nonReentrant {
        require(amount > 0,                 "cUSDC: zero amount");
        require(amount <= type(uint64).max, "cUSDC: amount overflow");

        require(
            usdc.transferFrom(msg.sender, address(this), amount),
            "cUSDC: USDC transferFrom failed"
        );

        euint64 encAmount = FHE.asEuint64(uint64(amount));

        if (FHE.isInitialized(_encBalances[msg.sender])) {
            _encBalances[msg.sender] = FHE.add(_encBalances[msg.sender], encAmount);
        } else {
            _encBalances[msg.sender] = encAmount;
        }

        FHE.allowThis(_encBalances[msg.sender]);
        FHE.allow(_encBalances[msg.sender], msg.sender);

        totalSupply += amount;
        emit Wrap(msg.sender, amount);
    }

    function unwrap(uint256 amount) external nonReentrant {
        require(amount > 0,                 "cUSDC: zero amount");
        require(amount <= type(uint64).max, "cUSDC: amount overflow");
        require(FHE.isInitialized(_encBalances[msg.sender]), "cUSDC: no balance");

        euint64 encAmount = FHE.asEuint64(uint64(amount));
        ebool hasEnough   = FHE.le(encAmount, _encBalances[msg.sender]);

        _encBalances[msg.sender] = FHE.select(
            hasEnough,
            FHE.sub(_encBalances[msg.sender], encAmount),
            _encBalances[msg.sender]
        );

        FHE.allowThis(_encBalances[msg.sender]);
        FHE.allow(_encBalances[msg.sender], msg.sender);

        totalSupply -= amount;
        require(usdc.transfer(msg.sender, amount), "cUSDC: USDC transfer failed");
        emit Unwrap(msg.sender, amount);
    }

    // ──────────────────────────────────────────────────────────────────────────
    //  INTERNAL TRANSFER — callable by authorised contracts (e.g. Payroll)
    // ──────────────────────────────────────────────────────────────────────────

    /**
     * @notice Transfer a stored euint64 handle from `from` to `to`.
     *         Only callable by authorised contracts (e.g. ConfidentialPayroll).
     *         This avoids the need for a fresh externalEuint64 input from the
     *         frontend — the stored salary handle is used directly.
     */
    function internalTransfer(
        address from,
        address to,
        euint64 amount
    ) external onlyAuthorised {
        require(to != address(0), "cUSDC: transfer to zero");
        _transferEncrypted(from, to, amount);
    }

    // ──────────────────────────────────────────────────────────────────────────
    //  STANDARD CONFIDENTIAL ERC-20
    // ──────────────────────────────────────────────────────────────────────────

    function transfer(
        address         to,
        externalEuint64 encAmount,
        bytes calldata  inputProof
    ) external returns (bool) {
        require(to != address(0), "cUSDC: transfer to zero");
        euint64 amount = FHE.fromExternal(encAmount, inputProof);
        _transferEncrypted(msg.sender, to, amount);
        return true;
    }

    function transferFrom(
        address         from,
        address         to,
        externalEuint64 encAmount,
        bytes calldata  inputProof
    ) external returns (bool) {
        require(to != address(0), "cUSDC: transfer to zero");
        euint64 amount = FHE.fromExternal(encAmount, inputProof);
        _spendAllowance(from, msg.sender, amount);
        _transferEncrypted(from, to, amount);
        return true;
    }

    function approve(
        address         spender,
        externalEuint64 encAmount,
        bytes calldata  inputProof
    ) external returns (bool) {
        require(spender != address(0), "cUSDC: approve to zero");
        euint64 amount = FHE.fromExternal(encAmount, inputProof);
        _encAllowances[msg.sender][spender] = amount;
        FHE.allowThis(amount);
        FHE.allow(amount, msg.sender);
        FHE.allow(amount, spender);
        emit ConfidentialApproval(msg.sender, spender);
        return true;
    }

    // ──────────────────────────────────────────────────────────────────────────
    //  VIEW FUNCTIONS
    // ──────────────────────────────────────────────────────────────────────────

    function encBalanceOf(address account) external view returns (euint64) {
        return _encBalances[account];
    }

    function encAllowance(address owner, address spender)
        external view returns (euint64)
    {
        return _encAllowances[owner][spender];
    }

    // ──────────────────────────────────────────────────────────────────────────
    //  INTERNAL HELPERS
    // ──────────────────────────────────────────────────────────────────────────

    function _transferEncrypted(address from, address to, euint64 amount) internal {
        require(FHE.isInitialized(_encBalances[from]), "cUSDC: sender uninitialised");

        ebool hasEnough = FHE.le(amount, _encBalances[from]);

        _encBalances[from] = FHE.select(
            hasEnough,
            FHE.sub(_encBalances[from], amount),
            _encBalances[from]
        );

        euint64 transferred = FHE.select(hasEnough, amount, FHE.asEuint64(0));

        if (FHE.isInitialized(_encBalances[to])) {
            _encBalances[to] = FHE.add(_encBalances[to], transferred);
        } else {
            _encBalances[to] = transferred;
        }

        FHE.allowThis(_encBalances[from]);
        FHE.allow(_encBalances[from], from);

        FHE.allowThis(_encBalances[to]);
        FHE.allow(_encBalances[to], to);
        FHE.allow(transferred, to);

        emit ConfidentialTransfer(from, to);
    }

    function _spendAllowance(address owner, address spender, euint64 amount) internal {
        require(
            FHE.isInitialized(_encAllowances[owner][spender]),
            "cUSDC: no allowance"
        );

        euint64 current  = _encAllowances[owner][spender];
        ebool   isEnough = FHE.le(amount, current);

        _encAllowances[owner][spender] = FHE.select(
            isEnough,
            FHE.sub(current, amount),
            current
        );

        FHE.allowThis(_encAllowances[owner][spender]);
        FHE.allow(_encAllowances[owner][spender], owner);
        FHE.allow(_encAllowances[owner][spender], spender);
    }
}
