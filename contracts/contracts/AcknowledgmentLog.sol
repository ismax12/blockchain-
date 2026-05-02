// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {RoleManager}      from "./RoleManager.sol";
import {AnnouncementLog}  from "./AnnouncementLog.sol";

/// @title AcknowledgmentLog
/// @notice Permanent on-chain proof that students have read announcements.
///         Each acknowledgment carries the student's signature bytes (proof
///         of awareness) and is non-repudiable: it can never be deleted,
///         only added.
contract AcknowledgmentLog {
    // ---------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------

    struct Ack {
        uint256 announcementId;
        address student;
        uint64  timestamp;
        bytes   signature;
    }

    // ---------------------------------------------------------------------
    // Storage
    // ---------------------------------------------------------------------

    RoleManager     public immutable roleManager;
    AnnouncementLog public immutable announcementLog;

    /// @dev announcementId => list of acknowledgments (in order received).
    mapping(uint256 => Ack[]) private _acksByAnnouncement;

    /// @dev (announcementId, student) => already acknowledged?
    ///      Used for O(1) duplicate detection.
    mapping(uint256 => mapping(address => bool)) private _ackedBy;

    /// @dev student => list of announcement ids they have acknowledged.
    mapping(address => uint256[]) private _idsByStudent;

    /// @dev Total acknowledgments ever recorded.
    uint256 private _total;

    // ---------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------

    event AcknowledgmentRecorded(
        uint256 indexed announcementId,
        address indexed student,
        uint64  timestamp
    );

    // ---------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------

    error NotStudent(address caller);
    error UnknownAnnouncement(uint256 announcementId);
    error AlreadyAcknowledged(uint256 announcementId, address student);
    error WrongGroup(address student, bytes32 requiredGroup);
    error EmptySignature();

    // ---------------------------------------------------------------------
    // Constructor
    // ---------------------------------------------------------------------

    constructor(address roleManager_, address announcementLog_) {
        roleManager     = RoleManager(roleManager_);
        announcementLog = AnnouncementLog(announcementLog_);
    }

    // ---------------------------------------------------------------------
    // Modifiers
    // ---------------------------------------------------------------------

    modifier onlyStudent() {
        if (!roleManager.hasRole(roleManager.STUDENT_ROLE(), msg.sender)) {
            revert NotStudent(msg.sender);
        }
        _;
    }

    // ---------------------------------------------------------------------
    // Write API
    // ---------------------------------------------------------------------

    /// @notice Record an acknowledgment for `announcementId`. STUDENT_ROLE only.
    /// @dev    The signature bytes are stored as proof; signature recovery is
    ///         done off-chain by the backend / frontend (cheaper, and the
    ///         brief does not require on-chain ecrecover).
    function acknowledge(uint256 announcementId, bytes calldata signature)
        external
        onlyStudent
    {
        if (signature.length == 0) revert EmptySignature();

        // Existence check: id must be in the (1 .. totalAnnouncements) range.
        uint256 total = announcementLog.totalAnnouncements();
        if (announcementId == 0 || announcementId > total) {
            revert UnknownAnnouncement(announcementId);
        }

        // Duplicate check.
        if (_ackedBy[announcementId][msg.sender]) {
            revert AlreadyAcknowledged(announcementId, msg.sender);
        }

        // Group access check via RoleManager. Broadcast (groupId == 0x0)
        // is accepted by hasGroupAccess for any STUDENT_ROLE.
        bytes32 groupId = announcementLog.getById(announcementId).groupId;
        if (!roleManager.hasGroupAccess(msg.sender, groupId)) {
            revert WrongGroup(msg.sender, groupId);
        }

        uint64 ts = uint64(block.timestamp);

        _acksByAnnouncement[announcementId].push(Ack({
            announcementId: announcementId,
            student:        msg.sender,
            timestamp:      ts,
            signature:      signature
        }));
        _ackedBy[announcementId][msg.sender] = true;
        _idsByStudent[msg.sender].push(announcementId);
        unchecked { _total++; }

        emit AcknowledgmentRecorded(announcementId, msg.sender, ts);
    }

    // ---------------------------------------------------------------------
    // Read API
    // ---------------------------------------------------------------------

    /// @notice Whether `student` has already acknowledged `announcementId`.
    function hasAcknowledged(uint256 announcementId, address student)
        external
        view
        returns (bool)
    {
        return _ackedBy[announcementId][student];
    }

    /// @notice All acknowledgments recorded for a single announcement.
    function listForAnnouncement(uint256 announcementId)
        external
        view
        returns (Ack[] memory)
    {
        return _acksByAnnouncement[announcementId];
    }

    /// @notice All announcement ids a given student has acknowledged.
    function listForStudent(address student)
        external
        view
        returns (uint256[] memory)
    {
        return _idsByStudent[student];
    }

    /// @notice Total acknowledgments ever recorded across all announcements.
    function totalAcknowledgments() external view returns (uint256) {
        return _total;
    }
}
