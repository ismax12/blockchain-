// Minimal ABI fragments the backend needs from each deployed contract.
// We hand-author these instead of reading Hardhat artifacts at runtime so
// the backend stays decoupled from the contracts/ build directory.

export const ROLE_MANAGER_ABI = [
  { type: "function", name: "ADMIN_ROLE",     stateMutability: "view", inputs: [], outputs: [{ type: "bytes32" }] },
  { type: "function", name: "PROFESSOR_ROLE", stateMutability: "view", inputs: [], outputs: [{ type: "bytes32" }] },
  { type: "function", name: "STUDENT_ROLE",   stateMutability: "view", inputs: [], outputs: [{ type: "bytes32" }] },
  {
    type: "function",
    name: "hasRole",
    stateMutability: "view",
    inputs: [
      { name: "role", type: "bytes32" },
      { name: "account", type: "address" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "getGroup",
    stateMutability: "view",
    inputs: [{ name: "student", type: "address" }],
    outputs: [{ type: "bytes32" }],
  },
  {
    type: "function",
    name: "getRole",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "bytes32" }],
  },
] as const;

const ANNOUNCEMENT_TUPLE = {
  type: "tuple",
  components: [
    { name: "id",          type: "uint256" },
    { name: "author",      type: "address" },
    { name: "contentHash", type: "bytes32" },
    { name: "uri",         type: "string"  },
    { name: "groupId",     type: "bytes32" },
    { name: "category",    type: "bytes32" },
    { name: "timestamp",   type: "uint64"  },
    { name: "revoked",     type: "bool"    },
  ],
} as const;

export const ANNOUNCEMENT_LOG_ABI = [
  {
    type: "function",
    name: "publish",
    stateMutability: "nonpayable",
    inputs: [
      { name: "contentHash", type: "bytes32" },
      { name: "uri",         type: "string"  },
      { name: "groupId",     type: "bytes32" },
      { name: "category",    type: "bytes32" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "verify",
    stateMutability: "view",
    inputs: [
      { name: "id",            type: "uint256" },
      { name: "candidateHash", type: "bytes32" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "getById",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [ANNOUNCEMENT_TUPLE],
  },
  {
    type: "function",
    name: "totalAnnouncements",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "countByGroup",
    stateMutability: "view",
    inputs: [{ name: "groupId", type: "bytes32" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "listByGroup",
    stateMutability: "view",
    inputs: [
      { name: "groupId", type: "bytes32" },
      { name: "offset",  type: "uint256" },
      { name: "limit",   type: "uint256" },
    ],
    outputs: [{ type: "uint256[]" }],
  },
  {
    type: "event",
    name: "AnnouncementPublished",
    inputs: [
      { name: "id",          type: "uint256", indexed: true  },
      { name: "author",      type: "address", indexed: true  },
      { name: "groupId",     type: "bytes32", indexed: true  },
      { name: "contentHash", type: "bytes32", indexed: false },
      { name: "uri",         type: "string",  indexed: false },
      { name: "category",    type: "bytes32", indexed: false },
      { name: "timestamp",   type: "uint64",  indexed: false },
    ],
  },
  {
    type: "event",
    name: "AnnouncementRevoked",
    inputs: [
      { name: "id",        type: "uint256", indexed: true  },
      { name: "by",        type: "address", indexed: true  },
      { name: "reason",    type: "string",  indexed: false },
      { name: "timestamp", type: "uint64",  indexed: false },
    ],
  },
] as const;

export const DOCUMENT_REGISTRY_ABI = [
  {
    type: "function",
    name: "register",
    stateMutability: "nonpayable",
    inputs: [
      { name: "sha256Hash", type: "bytes32" },
      { name: "title",      type: "string"  },
      { name: "uri",        type: "string"  },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "verifyDocument",
    stateMutability: "view",
    inputs: [{ name: "sha256Hash", type: "bytes32" }],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "verify",
    stateMutability: "view",
    inputs: [{ name: "sha256Hash", type: "bytes32" }],
    outputs: [
      { name: "exists",       type: "bool"    },
      { name: "registeredBy", type: "address" },
      { name: "registeredAt", type: "uint64"  },
    ],
  },
  {
    type: "function",
    name: "getByHash",
    stateMutability: "view",
    inputs: [{ name: "sha256Hash", type: "bytes32" }],
    outputs: [{
      type: "tuple",
      components: [
        { name: "sha256Hash",   type: "bytes32" },
        { name: "registeredBy", type: "address" },
        { name: "title",        type: "string"  },
        { name: "uri",          type: "string"  },
        { name: "registeredAt", type: "uint64"  },
      ],
    }],
  },
  {
    type: "function",
    name: "totalDocuments",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "event",
    name: "DocumentRegistered",
    inputs: [
      { name: "sha256Hash",   type: "bytes32", indexed: true  },
      { name: "registeredBy", type: "address", indexed: true  },
      { name: "title",        type: "string",  indexed: false },
      { name: "uri",          type: "string",  indexed: false },
      { name: "registeredAt", type: "uint64",  indexed: false },
    ],
  },
] as const;

export const ACKNOWLEDGMENT_LOG_ABI = [
  {
    type: "function",
    name: "acknowledge",
    stateMutability: "nonpayable",
    inputs: [
      { name: "announcementId", type: "uint256" },
      { name: "signature",      type: "bytes"   },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "hasAcknowledged",
    stateMutability: "view",
    inputs: [
      { name: "announcementId", type: "uint256" },
      { name: "student",        type: "address" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "listForAnnouncement",
    stateMutability: "view",
    inputs: [{ name: "announcementId", type: "uint256" }],
    outputs: [
      {
        type: "tuple[]",
        components: [
          { name: "announcementId", type: "uint256" },
          { name: "student",        type: "address" },
          { name: "timestamp",      type: "uint64"  },
          { name: "signature",      type: "bytes"   },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "totalAcknowledgments",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "event",
    name: "AcknowledgmentRecorded",
    inputs: [
      { name: "announcementId", type: "uint256", indexed: true  },
      { name: "student",        type: "address", indexed: true  },
      { name: "timestamp",      type: "uint64",  indexed: false },
    ],
  },
] as const;
