import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";
import {
  ROLES,
  GROUPS,
  ZERO_ADDRESS,
  ZERO_BYTES32,
  deployAll,
} from "./helpers.js";

describe("RoleManager", () => {
  describe("deployment", () => {
    it("grants ADMIN_ROLE to the admin address passed in the constructor", async () => {
      const env = await deployAll();
      const has = await env.contracts.roleManager.read.hasRole([
        ROLES.ADMIN_ROLE,
        env.wallets.admin.account.address,
      ]);
      assert.equal(has, true);
    });

    it("reverts ZeroAddress when admin == 0x0", async () => {
      const { viem } = await network.connect();
      await assert.rejects(
        () => viem.deployContract("RoleManager", [ZERO_ADDRESS]),
        /ZeroAddress/
      );
    });
  });

  describe("grantProfessor", () => {
    it("admin can grant PROFESSOR_ROLE and emits RoleAssigned", async () => {
      const env = await deployAll();
      await env.contracts.roleManager.write.grantProfessor(
        [env.wallets.professor.account.address],
        { account: env.wallets.admin.account }
      );
      const has = await env.contracts.roleManager.read.hasRole([
        ROLES.PROFESSOR_ROLE,
        env.wallets.professor.account.address,
      ]);
      assert.equal(has, true);

      const events =
        await env.contracts.roleManager.getEvents.RoleAssigned();
      const matched = events.some(
        (e) =>
          e.args.account?.toLowerCase() ===
            env.wallets.professor.account.address.toLowerCase() &&
          e.args.role === ROLES.PROFESSOR_ROLE
      );
      assert.equal(matched, true);
    });

    it("non-admin cannot grant PROFESSOR_ROLE", async () => {
      const env = await deployAll();
      await assert.rejects(
        env.contracts.roleManager.write.grantProfessor(
          [env.wallets.professor.account.address],
          { account: env.wallets.nonStudent.account }
        ),
        /AccessControlUnauthorizedAccount/
      );
    });
  });

  describe("grantStudent", () => {
    it("admin can grant STUDENT_ROLE with a groupId", async () => {
      const env = await deployAll();
      await env.contracts.roleManager.write.grantStudent(
        [env.wallets.studentA.account.address, GROUPS.A],
        { account: env.wallets.admin.account }
      );
      const has = await env.contracts.roleManager.read.hasRole([
        ROLES.STUDENT_ROLE,
        env.wallets.studentA.account.address,
      ]);
      const group = await env.contracts.roleManager.read.getGroup([
        env.wallets.studentA.account.address,
      ]);
      assert.equal(has, true);
      assert.equal(group, GROUPS.A);
    });

    it("professor can grant STUDENT_ROLE with a groupId (admin/prof split)", async () => {
      const env = await deployAll();
      await env.contracts.roleManager.write.grantProfessor(
        [env.wallets.professor.account.address],
        { account: env.wallets.admin.account }
      );
      await env.contracts.roleManager.write.grantStudent(
        [env.wallets.studentA.account.address, GROUPS.A],
        { account: env.wallets.professor.account }
      );
      const has = await env.contracts.roleManager.read.hasRole([
        ROLES.STUDENT_ROLE,
        env.wallets.studentA.account.address,
      ]);
      assert.equal(has, true);
    });

    it("a regular account (neither admin nor professor) cannot grant STUDENT_ROLE", async () => {
      const env = await deployAll();
      await assert.rejects(
        env.contracts.roleManager.write.grantStudent(
          [env.wallets.studentA.account.address, GROUPS.A],
          { account: env.wallets.nonStudent.account }
        ),
        /NotAdminOrProfessor/
      );
    });

    it("rejects zero address as student", async () => {
      const env = await deployAll();
      await assert.rejects(
        env.contracts.roleManager.write.grantStudent(
          [ZERO_ADDRESS, GROUPS.A],
          { account: env.wallets.admin.account }
        ),
        /ZeroAddress/
      );
    });
  });

  describe("setGroup", () => {
    it("admin can update an enrolled student's group", async () => {
      const env = await deployAll();
      await env.contracts.roleManager.write.grantStudent(
        [env.wallets.studentA.account.address, GROUPS.A],
        { account: env.wallets.admin.account }
      );
      await env.contracts.roleManager.write.setGroup(
        [env.wallets.studentA.account.address, GROUPS.B],
        { account: env.wallets.admin.account }
      );
      const group = await env.contracts.roleManager.read.getGroup([
        env.wallets.studentA.account.address,
      ]);
      assert.equal(group, GROUPS.B);
    });

    it("non-admin (even a professor) cannot setGroup", async () => {
      const env = await deployAll();
      await env.contracts.roleManager.write.grantProfessor(
        [env.wallets.professor.account.address],
        { account: env.wallets.admin.account }
      );
      await env.contracts.roleManager.write.grantStudent(
        [env.wallets.studentA.account.address, GROUPS.A],
        { account: env.wallets.admin.account }
      );
      await assert.rejects(
        env.contracts.roleManager.write.setGroup(
          [env.wallets.studentA.account.address, GROUPS.B],
          { account: env.wallets.professor.account }
        ),
        /AccessControlUnauthorizedAccount/
      );
    });
  });

  describe("hasGroupAccess", () => {
    it("returns true for a student in the matching group", async () => {
      const env = await deployAll();
      await env.contracts.roleManager.write.grantStudent(
        [env.wallets.studentA.account.address, GROUPS.A],
        { account: env.wallets.admin.account }
      );
      const ok = await env.contracts.roleManager.read.hasGroupAccess([
        env.wallets.studentA.account.address,
        GROUPS.A,
      ]);
      assert.equal(ok, true);
    });

    it("returns false for a student in a different group", async () => {
      const env = await deployAll();
      await env.contracts.roleManager.write.grantStudent(
        [env.wallets.studentA.account.address, GROUPS.A],
        { account: env.wallets.admin.account }
      );
      const ok = await env.contracts.roleManager.read.hasGroupAccess([
        env.wallets.studentA.account.address,
        GROUPS.B,
      ]);
      assert.equal(ok, false);
    });

    it("returns true for any student on broadcast (groupId == 0x0)", async () => {
      const env = await deployAll();
      await env.contracts.roleManager.write.grantStudent(
        [env.wallets.studentA.account.address, GROUPS.A],
        { account: env.wallets.admin.account }
      );
      const ok = await env.contracts.roleManager.read.hasGroupAccess([
        env.wallets.studentA.account.address,
        ZERO_BYTES32,
      ]);
      assert.equal(ok, true);
    });

    it("returns false for non-students even on broadcast", async () => {
      const env = await deployAll();
      const ok = await env.contracts.roleManager.read.hasGroupAccess([
        env.wallets.nonStudent.account.address,
        ZERO_BYTES32,
      ]);
      assert.equal(ok, false);
    });
  });

  describe("getRole", () => {
    it("returns ADMIN_ROLE for the admin", async () => {
      const env = await deployAll();
      const r = await env.contracts.roleManager.read.getRole([
        env.wallets.admin.account.address,
      ]);
      assert.equal(r, ROLES.ADMIN_ROLE);
    });

    it("returns PROFESSOR_ROLE for a professor", async () => {
      const env = await deployAll();
      await env.contracts.roleManager.write.grantProfessor(
        [env.wallets.professor.account.address],
        { account: env.wallets.admin.account }
      );
      const r = await env.contracts.roleManager.read.getRole([
        env.wallets.professor.account.address,
      ]);
      assert.equal(r, ROLES.PROFESSOR_ROLE);
    });

    it("returns STUDENT_ROLE for an enrolled student", async () => {
      const env = await deployAll();
      await env.contracts.roleManager.write.grantStudent(
        [env.wallets.studentA.account.address, GROUPS.A],
        { account: env.wallets.admin.account }
      );
      const r = await env.contracts.roleManager.read.getRole([
        env.wallets.studentA.account.address,
      ]);
      assert.equal(r, ROLES.STUDENT_ROLE);
    });

    it("returns 0x0 for an unassigned address", async () => {
      const env = await deployAll();
      const r = await env.contracts.roleManager.read.getRole([
        env.wallets.nonStudent.account.address,
      ]);
      assert.equal(r, ZERO_BYTES32);
    });
  });
});
