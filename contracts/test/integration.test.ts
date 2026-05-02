import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  GROUPS,
  CATEGORY_EXAM,
  SIGNATURE_BYTES,
  hashOf,
  deployAll,
} from "./helpers.js";

describe("integration: end-to-end flow across all four contracts", () => {
  it("admin → professor → students → publish → ack → document verification", async () => {
    const env = await deployAll();

    // 1. admin grants PROFESSOR_ROLE
    await env.contracts.roleManager.write.grantProfessor(
      [env.wallets.professor.account.address],
      { account: env.wallets.admin.account }
    );

    // 2. professor enrolls two students in different groups
    await env.contracts.roleManager.write.grantStudent(
      [env.wallets.studentA.account.address, GROUPS.A],
      { account: env.wallets.professor.account }
    );
    await env.contracts.roleManager.write.grantStudent(
      [env.wallets.studentB.account.address, GROUPS.B],
      { account: env.wallets.professor.account }
    );

    // 3. professor publishes a Group-A-only announcement
    const cHash = hashOf("Lab cancelled this Friday");
    const uri = "ipfs://Qm.../lab-cancel.json";
    await env.contracts.announcementLog.write.publish(
      [cHash, uri, GROUPS.A, CATEGORY_EXAM],
      { account: env.wallets.professor.account }
    );

    // 4. correct-group student acknowledges → ✅
    await env.contracts.acknowledgmentLog.write.acknowledge(
      [1n, SIGNATURE_BYTES],
      { account: env.wallets.studentA.account }
    );
    const ackedA =
      await env.contracts.acknowledgmentLog.read.hasAcknowledged([
        1n,
        env.wallets.studentA.account.address,
      ]);
    assert.equal(ackedA, true);

    // 5. wrong-group student is rejected → ❌
    await assert.rejects(
      env.contracts.acknowledgmentLog.write.acknowledge(
        [1n, SIGNATURE_BYTES],
        { account: env.wallets.studentB.account }
      ),
      /WrongGroup/
    );

    // 6. professor registers a document
    const dHash = hashOf("syllabus.pdf canonical bytes");
    await env.contracts.documentRegistry.write.register(
      [dHash, "CS-401 Syllabus", "ipfs://Qm.../syllabus.pdf"],
      { account: env.wallets.professor.account }
    );

    // 7. document verification works (good + tampered)
    const okGood =
      await env.contracts.documentRegistry.read.verifyDocument([dHash]);
    assert.equal(okGood, true);
    const okBad =
      await env.contracts.documentRegistry.read.verifyDocument([
        hashOf("forged"),
      ]);
    assert.equal(okBad, false);

    // 8. announcement verification works (good + tampered)
    const okAnnGood =
      await env.contracts.announcementLog.read.verify([1n, cHash]);
    assert.equal(okAnnGood, true);
    const okAnnBad =
      await env.contracts.announcementLog.read.verify([
        1n,
        hashOf("changed"),
      ]);
    assert.equal(okAnnBad, false);
  });
});
