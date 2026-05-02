// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {RoleManager} from "./RoleManager.sol";

/// @title DocumentRegistry
/// @notice On-chain registry of SHA-256 hashes for academic documents
///         (syllabi, exam papers, regulations, etc.). The file body is
///         stored off-chain; this contract only pins the hash + metadata
///         so anyone can prove a document is authentic.
contract DocumentRegistry {
    // ---------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------

    struct Document {
        bytes32 sha256Hash;
        address registeredBy;
        string  title;
        string  uri;
        uint64  registeredAt;
    }

    // ---------------------------------------------------------------------
    // Storage
    // ---------------------------------------------------------------------

    RoleManager public immutable roleManager;

    /// @dev SHA-256 hash → Document metadata. A non-zero `sha256Hash` field
    ///      on the stored struct is the existence sentinel.
    mapping(bytes32 => Document) private _byHash;

    /// @dev Counter of unique documents ever registered.
    uint256 private _total;

    // ---------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------

    event DocumentRegistered(
        bytes32 indexed sha256Hash,
        address indexed registeredBy,
        string  title,
        string  uri,
        uint64  registeredAt
    );

    // ---------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------

    error NotProfessor(address caller);
    error EmptyHash();
    error EmptyTitle();
    error DuplicateDocument(bytes32 sha256Hash);
    error UnknownDocument(bytes32 sha256Hash);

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

    /// @notice Register a new document hash. PROFESSOR_ROLE only.
    /// @param sha256Hash SHA-256 digest of the off-chain file (computed
    ///                   client-side; stored as-is on-chain).
    /// @param title      Human-readable title (e.g. "CS-401 Syllabus").
    /// @param uri        Pointer to the file (ipfs://... or https://...).
    function register(
        bytes32 sha256Hash,
        string calldata title,
        string calldata uri
    ) external onlyProfessor {
        if (sha256Hash == bytes32(0))      revert EmptyHash();
        if (bytes(title).length == 0)      revert EmptyTitle();
        if (_byHash[sha256Hash].sha256Hash != bytes32(0)) {
            revert DuplicateDocument(sha256Hash);
        }

        uint64 ts = uint64(block.timestamp);
        _byHash[sha256Hash] = Document({
            sha256Hash:  sha256Hash,
            registeredBy: msg.sender,
            title:       title,
            uri:         uri,
            registeredAt: ts
        });
        unchecked { _total++; }

        emit DocumentRegistered(sha256Hash, msg.sender, title, uri, ts);
    }

    // ---------------------------------------------------------------------
    // Read API
    // ---------------------------------------------------------------------

    /// @notice Look up a document and return existence + basic metadata.
    /// @return exists       true if the hash has been registered
    /// @return registeredBy address that registered it (zero if !exists)
    /// @return registeredAt unix timestamp of registration (zero if !exists)
    function verify(bytes32 sha256Hash)
        external
        view
        returns (bool exists, address registeredBy, uint64 registeredAt)
    {
        Document storage d = _byHash[sha256Hash];
        if (d.sha256Hash == bytes32(0)) {
            return (false, address(0), 0);
        }
        return (true, d.registeredBy, d.registeredAt);
    }

    /// @notice Brief-compatible wrapper: returns true if the document exists.
    function verifyDocument(bytes32 sha256Hash) external view returns (bool) {
        return _byHash[sha256Hash].sha256Hash != bytes32(0);
    }

    /// @notice Fetch the full Document struct for a given hash.
    ///         Reverts with `UnknownDocument` if the hash is not registered.
    function getByHash(bytes32 sha256Hash) external view returns (Document memory) {
        Document storage d = _byHash[sha256Hash];
        if (d.sha256Hash == bytes32(0)) revert UnknownDocument(sha256Hash);
        return d;
    }

    /// @notice Total number of documents ever registered.
    function totalDocuments() external view returns (uint256) {
        return _total;
    }
}
