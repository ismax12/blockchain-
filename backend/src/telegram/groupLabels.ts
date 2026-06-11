const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000";

const GROUP_LABELS: Record<string, string> = {
  [ZERO_BYTES32]: "BROADCAST / no group",
  "0xab154e21f4a81370b5b9c1481dfde30017a9bed60260c0e4f31b4c7e3f614f73":
    "GROUP_A",
  "0x625c9d840021290168dad8bfe20311849d6d35b5ec5c49cf227cbd70b15d162a":
    "GROUP_B",
};

export function formatGroupLabel(groupId: string): string {
  const normalized = groupId.toLowerCase();
  const label = GROUP_LABELS[normalized];
  if (label === "BROADCAST / no group") return label;
  if (label) return `${label} (${normalized.slice(0, 10)}...)`;
  return normalized;
}
