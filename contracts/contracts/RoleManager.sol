// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title RoleManager
/// @notice Central registry for roles (ADMIN_ROLE / PROFESSOR_ROLE / STUDENT_ROLE)
///         and student group membership. The other three contracts
///         (AnnouncementLog, DocumentRegistry, AcknowledgmentLog) read from
///         this contract to enforce permissions.
contract RoleManager is AccessControl {
    // ---------------------------------------------------------------------
    // Roles (OpenZeppelin AccessControl naming convention)
    // ---------------------------------------------------------------------

    bytes32 public constant ADMIN_ROLE     = keccak256("ADMIN_ROLE");
    bytes32 public constant PROFESSOR_ROLE = keccak256("PROFESSOR_ROLE");
    bytes32 public constant STUDENT_ROLE   = keccak256("STUDENT_ROLE");

    // ---------------------------------------------------------------------
    // Group registry
    // ---------------------------------------------------------------------

    /// @dev 0x0 means "no group assigned".
    mapping(address => bytes32) private _groupOf;

    // ---------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------

    event RoleAssigned(address indexed account, bytes32 indexed role);
    event RoleUnassigned(address indexed account, bytes32 indexed role);
    event GroupAssigned(address indexed student, bytes32 indexed groupId);

    // ---------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------

    error ZeroAddress();
    error NotAdminOrProfessor(address caller);

    // ---------------------------------------------------------------------
    // Constructor
    // ---------------------------------------------------------------------

    /// @param admin Address that receives ADMIN_ROLE at deploy time.
    constructor(address admin) {
        if (admin == address(0)) revert ZeroAddress();

        // Bootstrap the OZ admin slot so we can wire ADMIN_ROLE as the
        // manager of every other role; after construction, ADMIN_ROLE
        // is what every modifier checks against.
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ADMIN_ROLE, admin);

        _setRoleAdmin(ADMIN_ROLE, ADMIN_ROLE);
        _setRoleAdmin(PROFESSOR_ROLE, ADMIN_ROLE);
        _setRoleAdmin(STUDENT_ROLE, ADMIN_ROLE);
    }

    // ---------------------------------------------------------------------
    // Role management — ADMIN_ROLE only
    // ---------------------------------------------------------------------

    /// @notice Grant PROFESSOR_ROLE to `account`. ADMIN_ROLE only.
    function grantProfessor(address account) external onlyRole(ADMIN_ROLE) {
        if (account == address(0)) revert ZeroAddress();
        _grantRole(PROFESSOR_ROLE, account);
        emit RoleAssigned(account, PROFESSOR_ROLE);
    }

    /// @notice Update a student's group. ADMIN_ROLE only.
    function setGroup(address student, bytes32 groupId) external onlyRole(ADMIN_ROLE) {
        if (student == address(0)) revert ZeroAddress();
        _groupOf[student] = groupId;
        emit GroupAssigned(student, groupId);
    }

    /// @notice Revoke any role from `account`. ADMIN_ROLE only.
    ///         Used for de-enrollment / role correction.
    function revokeAccountRole(address account, bytes32 role) external onlyRole(ADMIN_ROLE) {
        _revokeRole(role, account);
        emit RoleUnassigned(account, role);
    }

    // ---------------------------------------------------------------------
    // Role management — ADMIN_ROLE or PROFESSOR_ROLE
    // ---------------------------------------------------------------------

    /// @notice Enroll a student into a group. Callable by ADMIN_ROLE
    ///         (full control) or PROFESSOR_ROLE (course-level enrollment).
    /// @dev    Both the role grant and the group assignment happen atomically
    ///         so a student can never be a STUDENT_ROLE without a group.
    function grantStudent(address student, bytes32 groupId) external {
        if (!hasRole(ADMIN_ROLE, msg.sender) && !hasRole(PROFESSOR_ROLE, msg.sender)) {
            revert NotAdminOrProfessor(msg.sender);
        }
        if (student == address(0)) revert ZeroAddress();

        _grantRole(STUDENT_ROLE, student);
        _groupOf[student] = groupId;

        emit RoleAssigned(student, STUDENT_ROLE);
        emit GroupAssigned(student, groupId);
    }

    // ---------------------------------------------------------------------
    // Read API — used by the backend & by the other three contracts
    // ---------------------------------------------------------------------

    /// @notice Return the highest-privilege role held by `account`.
    ///         Priority: ADMIN_ROLE > PROFESSOR_ROLE > STUDENT_ROLE.
    ///         Returns bytes32(0) for accounts with no role.
    function getRole(address account) external view returns (bytes32) {
        if (hasRole(ADMIN_ROLE, account)) return ADMIN_ROLE;
        if (hasRole(PROFESSOR_ROLE, account)) return PROFESSOR_ROLE;
        if (hasRole(STUDENT_ROLE, account)) return STUDENT_ROLE;
        return bytes32(0);
    }

    /// @notice Return the group ID assigned to `student` (0x0 if unassigned).
    function getGroup(address student) external view returns (bytes32) {
        return _groupOf[student];
    }

    /// @notice Whether `account` may access content scoped to `groupId`.
    ///         `groupId == 0x0` is treated as a broadcast (any STUDENT_ROLE passes).
    ///         Used by AcknowledgmentLog to enforce the
    ///         "acknowledge as wrong group ❌" test scenario.
    function hasGroupAccess(address account, bytes32 groupId) external view returns (bool) {
        if (!hasRole(STUDENT_ROLE, account)) return false;
        if (groupId == bytes32(0)) return true;
        return _groupOf[account] == groupId;
    }
}
