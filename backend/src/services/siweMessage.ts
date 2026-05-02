// Minimal EIP-4361 ("Sign-In With Ethereum") message builder & nonce extractor.
// We do not pull in the full `siwe` library to keep deps light; this format is
// directly compatible with MetaMask's personal_sign UI.

export interface SiweFields {
  domain: string;
  address: string;
  uri: string;
  version?: string;
  chainId: number;
  nonce: string;
  issuedAt: string;
  statement?: string;
}

export function buildSiweMessage(f: SiweFields): string {
  const lines: string[] = [
    `${f.domain} wants you to sign in with your Ethereum account:`,
    f.address,
    "",
  ];
  if (f.statement) {
    lines.push(f.statement, "");
  }
  lines.push(
    `URI: ${f.uri}`,
    `Version: ${f.version ?? "1"}`,
    `Chain ID: ${f.chainId}`,
    `Nonce: ${f.nonce}`,
    `Issued At: ${f.issuedAt}`
  );
  return lines.join("\n");
}

/** Pull the `Nonce: ...` line out of a SIWE message; null if absent. */
export function extractNonce(message: string): string | null {
  const m = /^Nonce:\s*(\S+)\s*$/m.exec(message);
  return m ? m[1] : null;
}
