import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  GROUPS,
  CATEGORY_EXAM,
  ZERO_BYTES32,
  hashOf,
  deployAll,
  makeProfessor,
} from "./helpers.js";

describe("AnnouncementLog", () => {
  describe("publish", () => {
    it("MANDATORY: a professor can publish an announcement (✅)", async () => {
      const env = await deployAll();
      await makeProfessor(env, env.wallets.professor);

      const cHash = hashOf("Midterm next Monday");
      const uri = "ipfs://Qm.../midterm.json";
      await env.contracts.announcementLog.write.publish(
        [cHash, uri, GROUPS.A, CATEGORY_EXAM],
        { account: env.wallets.professor.account }
      );

      const total =
        await env.contracts.announcementLog.read.totalAnnouncements();
      assert.equal(total, 1n);

      const ann = await env.contracts.announcementLog.read.getById([1n]);
      assert.equal(ann.id, 1n);
      assert.equal(
        ann.author.toLowerCase(),
        env.wallets.professor.account.address.toLowerCase()
      );
      assert.equal(ann.contentHash, cHash);
      assert.equal(ann.uri, uri);
      assert.equal(ann.groupId, GROUPS.A);
      assert.equal(ann.category, CATEGORY_EXAM);
      assert.equal(ann.revoked, false);
      assert.ok(ann.timestamp > 0n);

      const events =
        await env.contracts.announcementLog.getEvents.AnnouncementPublished();
      assert.equal(events.length, 1);
      assert.equal(events[0].args.id, 1n);
      assert.equal(
        events[0].args.author?.toLowerCase(),
        env.wallets.professor.account.address.toLowerCase()
      );
      assert.equal(events[0].args.groupId, GROUPS.A);
      assert.equal(events[0].args.contentHash, cHash);
      assert.equal(events[0].args.uri, uri);
      assert.equal(events[0].args.category, CATEGORY_EXAM);
    });

    it("MANDATORY: a student cannot publish an announcement (❌)", async () => {
      const env = await deployAll();
      await env.contracts.roleManager.write.grantStudent(
        [env.wallets.studentA.account.address, GROUPS.A],
        { account: env.wallets.admin.account }
      );
      await assert.rejects(
        env.contracts.announcementLog.write.publish(
          [hashOf("forbidden"), "ipfs://x", GROUPS.A, CATEGORY_EXAM],
          { account: env.wallets.studentA.account }
        ),
        /NotProfessor/
      );
    });

    it("a non-role address cannot publish either", async () => {
      const env = await deployAll();
      await assert.rejects(
        env.contracts.announcementLog.write.publish(
          [hashOf("x"), "ipfs://x", GROUPS.A, CATEGORY_EXAM],
          { account: env.wallets.nonStudent.account }
        ),
        /NotProfessor/
      );
    });

    it("rejects empty content hash", async () => {
      const env = await deployAll();
      await makeProfessor(env, env.wallets.professor);
      await assert.rejects(
        env.contracts.announcementLog.write.publish(
          [ZERO_BYTES32, "ipfs://x", GROUPS.A, CATEGORY_EXAM],
          { account: env.wallets.professor.account }
        ),
        /EmptyHash/
      );
    });

    it("rejects empty uri", async () => {
      const env = await deployAll();
      await makeProfessor(env, env.wallets.professor);
      await assert.rejects(
        env.contracts.announcementLog.write.publish(
          [hashOf("x"), "", GROUPS.A, CATEGORY_EXAM],
          { account: env.wallets.professor.account }
        ),
        /EmptyUri/
      );
    });

    it("auto-increments ids starting at 1", async () => {
      const env = await deployAll();
      await makeProfessor(env, env.wallets.professor);
      for (let i = 0; i < 3; i++) {
        await env.contracts.announcementLog.write.publish(
          [hashOf(`p${i}`), `ipfs://${i}`, GROUPS.A, CATEGORY_EXAM],
          { account: env.wallets.professor.account }
        );
      }
      const total =
        await env.contracts.announcementLog.read.totalAnnouncements();
      assert.equal(total, 3n);
      const a3 = await env.contracts.announcementLog.read.getById([3n]);
      assert.equal(a3.id, 3n);
    });
  });

  describe("verify", () => {
    it("MANDATORY: returns true for the correct hash (✅)", async () => {
      const env = await deployAll();
      await makeProfessor(env, env.wallets.professor);
      const cHash = hashOf("payload");
      await env.contracts.announcementLog.write.publish(
        [cHash, "ipfs://x", GROUPS.A, CATEGORY_EXAM],
        { account: env.wallets.professor.account }
      );
      const ok = await env.contracts.announcementLog.read.verify([1n, cHash]);
      assert.equal(ok, true);
    });

    it("MANDATORY: returns false for a tampered hash (❌)", async () => {
      const env = await deployAll();
      await makeProfessor(env, env.wallets.professor);
      await env.contracts.announcementLog.write.publish(
        [hashOf("payload"), "ipfs://x", GROUPS.A, CATEGORY_EXAM],
        { account: env.wallets.professor.account }
      );
      const ok = await env.contracts.announcementLog.read.verify([
        1n,
        hashOf("tampered payload"),
      ]);
      assert.equal(ok, false);
    });

    it("returns false for unknown id", async () => {
      const env = await deployAll();
      const ok = await env.contracts.announcementLog.read.verify([
        999n,
        hashOf("x"),
      ]);
      assert.equal(ok, false);
    });
  });

  describe("getById / listByGroup / countByGroup", () => {
    it("getById(0) reverts UnknownAnnouncement", async () => {
      const env = await deployAll();
      await assert.rejects(
        env.contracts.announcementLog.read.getById([0n]),
        /UnknownAnnouncement/
      );
    });

    it("getById(unknown) reverts UnknownAnnouncement", async () => {
      const env = await deployAll();
      await assert.rejects(
        env.contracts.announcementLog.read.getById([42n]),
        /UnknownAnnouncement/
      );
    });

    it("listByGroup respects offset and limit, and clamps overshoot", async () => {
      const env = await deployAll();
      await makeProfessor(env, env.wallets.professor);
      for (let i = 0; i < 5; i++) {
        await env.contracts.announcementLog.write.publish(
          [hashOf(`p${i}`), `ipfs://${i}`, GROUPS.A, CATEGORY_EXAM],
          { account: env.wallets.professor.account }
        );
      }

      const count = await env.contracts.announcementLog.read.countByGroup([
        GROUPS.A,
      ]);
      assert.equal(count, 5n);

      const page = await env.contracts.announcementLog.read.listByGroup([
        GROUPS.A,
        1n,
        2n,
      ]);
      assert.deepEqual(page, [2n, 3n]);

      const tail = await env.contracts.announcementLog.read.listByGroup([
        GROUPS.A,
        3n,
        100n,
      ]);
      assert.deepEqual(tail, [4n, 5n]);

      const overshoot = await env.contracts.announcementLog.read.listByGroup([
        GROUPS.A,
        10n,
        5n,
      ]);
      assert.deepEqual(overshoot, []);
    });

    it("broadcast announcements live in the bytes32(0) bucket", async () => {
      const env = await deployAll();
      await makeProfessor(env, env.wallets.professor);
      await env.contracts.announcementLog.write.publish(
        [hashOf("b"), "ipfs://b", GROUPS.BROADCAST, CATEGORY_EXAM],
        { account: env.wallets.professor.account }
      );
      const ids = await env.contracts.announcementLog.read.listByGroup([
        GROUPS.BROADCAST,
        0n,
        10n,
      ]);
      assert.deepEqual(ids, [1n]);
    });
  });

  describe("revoke", () => {
    it("author can soft-revoke; the original announcement is preserved", async () => {
      const env = await deployAll();
      await makeProfessor(env, env.wallets.professor);
      const cHash = hashOf("p");
      await env.contracts.announcementLog.write.publish(
        [cHash, "ipfs://x", GROUPS.A, CATEGORY_EXAM],
        { account: env.wallets.professor.account }
      );
      await env.contracts.announcementLog.write.revoke(
        [1n, "Posted in error"],
        { account: env.wallets.professor.account }
      );

      const ann = await env.contracts.announcementLog.read.getById([1n]);
      assert.equal(ann.revoked, true);
      assert.equal(ann.contentHash, cHash); // body preserved
      assert.equal(ann.uri, "ipfs://x");

      const events =
        await env.contracts.announcementLog.getEvents.AnnouncementRevoked();
      assert.equal(events.length, 1);
      assert.equal(events[0].args.id, 1n);
      assert.equal(events[0].args.reason, "Posted in error");
    });

    it("non-author cannot revoke (NotAuthor)", async () => {
      const env = await deployAll();
      await makeProfessor(env, env.wallets.professor);
      await makeProfessor(env, env.wallets.professorB);
      await env.contracts.announcementLog.write.publish(
        [hashOf("p"), "ipfs://x", GROUPS.A, CATEGORY_EXAM],
        { account: env.wallets.professor.account }
      );
      await assert.rejects(
        env.contracts.announcementLog.write.revoke(
          [1n, "I want this gone"],
          { account: env.wallets.professorB.account }
        ),
        /NotAuthor/
      );
    });

    it("revoking twice fails with AlreadyRevoked", async () => {
      const env = await deployAll();
      await makeProfessor(env, env.wallets.professor);
      await env.contracts.announcementLog.write.publish(
        [hashOf("p"), "ipfs://x", GROUPS.A, CATEGORY_EXAM],
        { account: env.wallets.professor.account }
      );
      await env.contracts.announcementLog.write.revoke([1n, "first"], {
        account: env.wallets.professor.account,
      });
      await assert.rejects(
        env.contracts.announcementLog.write.revoke([1n, "second"], {
          account: env.wallets.professor.account,
        }),
        /AlreadyRevoked/
      );
    });

    it("verify returns false on a revoked announcement", async () => {
      const env = await deployAll();
      await makeProfessor(env, env.wallets.professor);
      const cHash = hashOf("p");
      await env.contracts.announcementLog.write.publish(
        [cHash, "ipfs://x", GROUPS.A, CATEGORY_EXAM],
        { account: env.wallets.professor.account }
      );
      await env.contracts.announcementLog.write.revoke([1n, "oops"], {
        account: env.wallets.professor.account,
      });
      const ok = await env.contracts.announcementLog.read.verify([1n, cHash]);
      assert.equal(ok, false);
    });
  });
});
