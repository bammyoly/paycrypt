// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import { FHE, euint64, externalEuint64 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./ConfidentialUSDC.sol";

/**
 * @title ConfidentialPayroll
 * @notice Treasury holds cUSDC directly.
 *
 * Funding flow (no wrapping inside this contract):
 *   1. Employer wraps USDC → cUSDC via the WrapUSDC page
 *   2. Employer calls fundPayroll(amount) — this contract calls
 *      cUsdc.internalTransfer(msg.sender, address(this), encAmount)
 *      moving cUSDC from the employer's wallet into the treasury.
 *
 * Payment flow:
 *   addEmployee(address, encSalary, proof)
 *   payEmployee(address) — moves encSalary from treasury → employee
 */
contract ConfidentialPayroll is ZamaEthereumConfig, ReentrancyGuard {

    ConfidentialUSDC public immutable cUsdc;

    struct Employee {
        bool    active;
        uint64  plainSalary;  // plain-text salary for treasury accounting
        euint64 encSalary;
        euint64 encTotalPaid;
    }

    mapping(address => Employee) private _employees;
    address[] private _employeeList;

    event EmployeeAdded(address indexed employee);
    event EmployeeDeactivated(address indexed employee);
    event EmployeeReactivated(address indexed employee);
    event SalaryUpdated(address indexed employee);
    event PayrollExecuted(address indexed employee, uint64 timestamp);
    event BulkPayrollExecuted(uint256 count, uint64 timestamp);
    event PayrollFunded(address indexed from, uint256 amount);

    // Plain-text treasury balance tracker (6-decimal USDC units).
    // Incremented on fundPayroll, decremented on each payEmployee.
    // This lets the frontend show the available treasury balance without
    // needing to decrypt the FHE-encrypted cUSDC handle.
    uint256 public treasuryBalance;

    constructor(address _cUsdc) {
        require(_cUsdc != address(0), "Payroll: zero address");
        cUsdc = ConfidentialUSDC(_cUsdc);
    }

    // ── Treasury ──────────────────────────────────────────────────────────────

    /**
     * @notice Deposit cUSDC into the payroll treasury.
     * The caller must have already wrapped USDC into cUSDC.
     * The payroll contract must be authorised on cUSDC (authorisedCallers).
     *
     * @param amount Plain-text amount in 6-decimal units — used only
     *               to emit the event. The actual encrypted transfer
     *               moves the cUSDC balance homomorphically.
     */
    function fundPayroll(uint256 amount) external nonReentrant {
        require(amount > 0, "Payroll: zero amount");
        require(amount <= type(uint64).max, "Payroll: overflow");

        // Build an encrypted handle for the plain-text amount so we can
        // call internalTransfer with a euint64.
        euint64 encAmount = FHE.asEuint64(uint64(amount));

        // Grant the cUSDC contract transient access to read this handle
        FHE.allowTransient(encAmount, address(cUsdc));

        // Move cUSDC from caller's wallet → this contract's treasury
        cUsdc.internalTransfer(msg.sender, address(this), encAmount);

        treasuryBalance += amount;
        emit PayrollFunded(msg.sender, amount);
    }

    // ── Employee management ───────────────────────────────────────────────────

    function addEmployee(
        address         employee,
        externalEuint64 encSalaryInput,
        bytes calldata  inputProof,
        uint64          plainSalary   // plain-text amount for treasury accounting
    ) external {
        require(employee != address(0),       "Payroll: zero address");
        require(!_employees[employee].active, "Payroll: already active");
        require(plainSalary > 0,              "Payroll: zero salary");

        euint64 encSalary = FHE.fromExternal(encSalaryInput, inputProof);
        FHE.allowThis(encSalary);
        FHE.allow(encSalary, employee);

        euint64 encTotalPaid = FHE.asEuint64(0);
        FHE.allowThis(encTotalPaid);
        FHE.allow(encTotalPaid, employee);

        _employees[employee] = Employee({
            active:       true,
            plainSalary:  plainSalary,
            encSalary:    encSalary,
            encTotalPaid: encTotalPaid
        });
        _employeeList.push(employee);
        emit EmployeeAdded(employee);
    }

    function updateSalary(
        address         employee,
        externalEuint64 encNewSalaryInput,
        bytes calldata  inputProof
    ) external {
        require(_employees[employee].active, "Payroll: not active");
        euint64 encNewSalary = FHE.fromExternal(encNewSalaryInput, inputProof);
        FHE.allowThis(encNewSalary);
        FHE.allow(encNewSalary, employee);
        _employees[employee].encSalary = encNewSalary;
        emit SalaryUpdated(employee);
    }

    function deactivateEmployee(address employee) external {
        require(_employees[employee].active, "Payroll: not active");
        _employees[employee].active = false;
        emit EmployeeDeactivated(employee);
    }

    function reactivateEmployee(address employee) external {
        require(!_employees[employee].active,                      "Payroll: already active");
        require(FHE.isInitialized(_employees[employee].encSalary), "Payroll: no salary");
        _employees[employee].active = true;
        emit EmployeeReactivated(employee);
    }

    // ── Payroll execution ─────────────────────────────────────────────────────

    function payEmployee(address employee) external nonReentrant {
        _executePayment(employee);
    }

    function runPayroll() external nonReentrant {
        uint256 count = 0;
        for (uint256 i = 0; i < _employeeList.length; i++) {
            address emp = _employeeList[i];
            if (_employees[emp].active) { _executePayment(emp); count++; }
        }
        emit BulkPayrollExecuted(count, uint64(block.timestamp));
    }

    // ── View functions ────────────────────────────────────────────────────────

    function getEmployeeInfo(address employee) external view returns (bool active) {
        return _employees[employee].active;
    }

    function getEmployeePlainSalary(address employee) external view returns (uint64) {
        return _employees[employee].plainSalary;
    }

    function getEncSalary(address employee) external view returns (euint64) {
        return _employees[employee].encSalary;
    }

    function getEncTotalPaid(address employee) external view returns (euint64) {
        return _employees[employee].encTotalPaid;
    }

    function getEmployeeCount() external view returns (uint256) {
        return _employeeList.length;
    }

    function getEmployeeAt(uint256 index) external view returns (address) {
        return _employeeList[index];
    }

    // ── Internal ──────────────────────────────────────────────────────────────

    function _executePayment(address employee) internal {
        Employee storage e = _employees[employee];
        require(e.active,                       "Payroll: not active");
        require(FHE.isInitialized(e.encSalary), "Payroll: salary not set");

        FHE.allowTransient(e.encSalary, address(cUsdc));
        cUsdc.internalTransfer(address(this), employee, e.encSalary);

        // Decrement plain-text treasury tracker
        if (treasuryBalance >= e.plainSalary) {
            treasuryBalance -= e.plainSalary;
        } else {
            treasuryBalance = 0;
        }

        if (FHE.isInitialized(e.encTotalPaid)) {
            e.encTotalPaid = FHE.add(e.encTotalPaid, e.encSalary);
        } else {
            e.encTotalPaid = e.encSalary;
        }
        FHE.allowThis(e.encTotalPaid);
        FHE.allow(e.encTotalPaid, employee);

        emit PayrollExecuted(employee, uint64(block.timestamp));
    }
}
