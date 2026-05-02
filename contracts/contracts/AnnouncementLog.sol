// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {RoleManager} from "./RoleManager.sol";

/// @title AnnouncementLog
/// @notice Append-only ledger of professor announcements. The full body is
///         stored off-chain (IPFS / HTTPS) and pinned to its `contentHash`
///         on-chain so anyone can verify integrity.
contract AnnouncementLog {
    // ---------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------

    struct Announcement {
        uint256 id;
        address author;
        bytes32 contentHash;   // keccak256 of the canonical off-chain payload
        string  uri;           // ipfs://... or https://... pointer to the body
        bytes32 groupId;       // 0x0 = broadcast to every student
        bytes32 category;      // free-form tag (e.g. keccak256("EXAM"))
        uint64  timestamp;
        bool    revoked;
    }

    // ---------------------------------------------------------------------
    // Storage
    // ---------------------------------------------------------------------

    RoleManager public immutable roleManager;

    /// @dev Auto-incremented; the id of the next announcement to be created.
    ///      The first announcement has id = 1; id = 0 is reserved for "none".
    uint256 private _nextId = 1;

    mapping(uint256 => Announcement) private _byId;

    /// @dev List of announcement ids per group, in publication order.
    ///      `groupOf[bytes32(0)]` holds broadcast announcements.
    mapping(bytes32 => uint256[]) private _idsByGroup;

    // ---------------------------------------------------------------------
    // Events (indexed fields per the brief)
    // ---------------------------------------------------------------------

    event AnnouncementPublished(
        uint256 indexed id,
        address indexed author,
        bytes32 indexed groupId,
        bytes32 contentHash,
        string  uri,
        bytes32 category,
        uint64  timestamp
    );

    event AnnouncementRevoked(
        uint256 indexed id,
        address indexed by,
        string  reason,
        uint64  timestamp
    );

    // ---------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------

    error NotProfessor(address caller);
    error NotAuthor(address caller, address author);
    error UnknownAnnouncement(uint256 id);
    error AlreadyRevoked(uint256 id);
    error EmptyHash();
    error EmptyUri();

    // ---------------------------------------------------------------------
    // Constructor
    // ---------------------------------------------------------------------

    constructor(address roleManager_) {
        roleManager = RoleManager(roleManager_);
    }

    // ---------------------------------------------------------------------
    // Modifiers
    // ---------------------------------------------------------------------

    modifier onlyProfessor() {
        if (!roleManager.hasRole(roleManager.PROFESSOR_ROLE(), msg.sender)) {
            revert NotProfessor(msg.sender);
        }
        _;
    }

    // ---------------------------------------------------------------------
    // Write API
    // ---------------------------------------------------------------------

    /// @notice Publish a new announcement. PROFESSOR_ROLE only.
    /// @param contentHash keccak256 of the canonical off-chain payload.
    /// @param uri         Pointer to the off-chain body (ipfs:// or https://).
    /// @param groupId     Target group; pass `bytes32(0)` for a broadcast.
    /// @param category    Free-form classification tag (e.g. keccak256("EXAM")).
    /// @return id The id assigned to this announcement.
    function publish(
        bytes32 contentHash,
        string calldata uri,
        bytes32 groupId,
        bytes32 category
    ) external onlyProfessor returns (uint256 id) {
        if (contentHash == bytes32(0)) revert EmptyHash();
        if (bytes(uri).length == 0)    revert EmptyUri();

        id = _nextId++;
        Announcement storage a = _byId[id];
        a.id          = id;
        a.author      = msg.sender;
        a.contentHash = contentHash;
        a.uri         = uri;
        a.groupId     = groupId;
        a.category    = category;
        a.timestamp   = uint64(block.timestamp);
        // a.revoked stays false

        _idsByGroup[groupId].push(id);

        emit AnnouncementPublished(
            id, msg.sender, groupId, contentHash, uri, category, uint64(block.timestamp)
        );
    }

    /// @notice Soft-revoke an announcement. Author only.
    /// @dev    Preserves immutability: the original struct (hash, uri,
    ///         timestamp, author) remains on-chain. Only the `revoked`
    ///         flag is flipped, and an event is emitted with the reason.
    function revoke(uint256 id, string calldata reason) external {
        Announcement storage a = _byId[id];
        if (a.id == 0) revert UnknownAnnouncement(id);
        if (a.revoked) revert AlreadyRevoked(id);
        if (a.author != msg.sender) revert NotAuthor(msg.sender, a.author);

        a.revoked = true;
        emit AnnouncementRevoked(id, msg.sender, reason, uint64(block.timestamp));
    }

    // ---------------------------------------------------------------------
    // Read API
    // ---------------------------------------------------------------------

    /// @notice Verify that `candidateHash` matches the on-chain hash of
    ///         announcement `id`. Returns false for unknown or revoked ids.
    function verify(uint256 id, bytes32 candidateHash) external view returns (bool) {
        Announcement storage a = _byId[id];
        if (a.id == 0)   return false;
        if (a.revoked)   return false;
        return a.contentHash == candidateHash;
    }

    /// @notice Fetch a single announcement by id.
    function getById(uint256 id) external view returns (Announcement memory) {
        Announcement storage a = _byId[id];
        if (a.id == 0) revert UnknownAnnouncement(id);
        return a;
    }

    /// @notice Total number of announcements ever published (including revoked).
    function totalAnnouncements() external view returns (uint256) {
        return _nextId - 1;
    }

    /// @notice Number of announcements published into `groupId`.
    function countByGroup(bytes32 groupId) external view returns (uint256) {
        return _idsByGroup[groupId].length;
    }

    /// @notice Paginated id list for a given group.
    /// @param  groupId target group; use `bytes32(0)` for the broadcast feed.
    /// @param  offset  starting index in the per-group id array.
    /// @param  limit   maximum number of ids to return.
    function listByGroup(
        bytes32 groupId,
        uint256 offset,
        uint256 limit
    ) external view returns (uint256[] memory ids) {
        uint256[] storage src = _idsByGroup[groupId];
        if (offset >= src.length) {
            return new uint256[](0);
        }
        uint256 end = offset + limit;
        if (end > src.length) end = src.length;
        uint256 n = end - offset;
        ids = new uint256[](n);
        for (uint256 i = 0; i < n; i++) {
            ids[i] = src[offset + i];
        }
    }
}
