// Reads role + group for an address from the deployed RoleManager.
// RoleManager is the single source of truth; the backend just mirrors it.

import { keccak256, toBytes, type Address } from "viem";
import { publicClient } from "../chain/client.js";
import { ROLE_MANAGER_ABI } from "../chain/abi.js";
import type { RoleName } from "./session.js";

const ADMIN_ROLE = keccak256(toBytes("ADMIN_ROLE"));
const PROFESSOR_ROLE = keccak256(toBytes("PROFESSOR_ROLE"));
const STUDENT_ROLE = keccak256(toBytes("STUDENT_ROLE"));

const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;

export interface RoleAndGroup {
  role: RoleName;
  groupId: `0x${string}`;
}

/**
 * Parallel-reads the role hierarchy and the group for `account` against
 * the deployed RoleManager. Returns the strongest role:
 *     ADMIN > PROFESSOR > STUDENT > UNKNOWN
 */
export async function readRoleAndGroup(
  roleManagerAddress: Address,
  account: Address
): Promise<RoleAndGroup> {
  const [isAdmin, isProf, isStudent, group] = await Promise.all([
    publicClient.readContract({
      address: roleManagerAddress,
      abi: ROLE_MANAGER_ABI,
      functionName: "hasRole",
      args: [ADMIN_ROLE, account],
    }),
    publicClient.readContract({
      address: roleManagerAddress,
      abi: ROLE_MANAGER_ABI,
      functionName: "hasRole",
      args: [PROFESSOR_ROLE, account],
    }),
    publicClient.readContract({
      address: roleManagerAddress,
      abi: ROLE_MANAGER_ABI,
      functionName: "hasRole",
      args: [STUDENT_ROLE, account],
    }),
    publicClient.readContract({
      address: roleManagerAddress,
      abi: ROLE_MANAGER_ABI,
      functionName: "getGroup",
      args: [account],
    }),
  ]);

  let role: RoleName = "UNKNOWN";
  if (isAdmin) role = "ADMIN";
  else if (isProf) role = "PROFESSOR";
  else if (isStudent) role = "STUDENT";

  return {
    role,
    groupId: (group as `0x${string}`) ?? ZERO_BYTES32,
  };
}
