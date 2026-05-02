import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  GROUPS,
  CATEGORY_EXAM,
  SIGNATURE_BYTES,
  hashOf,
  deployAll,
  makeProfessor,
  enrollStudent,
} from "./helpers.js";

async function bootstrap() {
  const env = await deployAll();
  await makeProfessor(env, env.wallets.professor);
  await enrollStudent(env, env.wallets.studentA, GROUPS.A);
  await enrollStudent(env, env.wallets.studentB, GROUPS.B);
  return env;
}

async function publishGroupA(
  env: Awaited<ReturnType<typeof bootstrap>>
) {
  await env.contracts.announcementLog.write.publish(
    [hashOf("p"), "ipfs://x", GROUPS.A, CATEGORY_EXAM],
    { account: env.wallets.professor.account }
  );
}

async function publishBroadcast(
  env: Awaited<ReturnType<typeof bootstrap>>
) {
  await env.contracts.announcementLog.write.publish(
    [hashOf("b"), "ipfs://b", GROUPS.BROADCAST, CATEGORY_EXAM],
    { account: env.wallets.professor.account }
  );
}

describe("AcknowledgmentLog", () => {
  it("MANDATORY: a student in the right group can acknowledge (✅) and emits AcknowledgmentRecorded", async () => {
    const env = await bootstrap();
    await publishGroupA(env);

    await env.contracts.acknowledgmentLog.write.acknowledge(
      [1n, SIGNATURE_BYTES],
      { account: env.wallets.studentA.account }
    );

    const has = await env.contracts.acknowledgmentLog.read.hasAcknowledged([
      1n,
      env.wallets.studentA.account.address,
    ]);
    assert.equal(has, true);

    const events =
      await env.contracts.acknowledgmentLog.getEvents.AcknowledgmentRecorded();
    assert.equal(events.length, 1);
    assert.equal(events[0].args.announcementId, 1n);
    assert.equal(
      events[0].args.student?.toLowerCase(),
      env.wallets.studentA.account.address.toLowerCase()
    );
    assert.ok((events[0].args.timestamp ?? 0n) > 0n);
  });

  it("MANDATORY: a student in the wrong group is rejected (❌)", async () => {
    const env = await bootstrap();
    await publishGroupA(env);
    await assert.rejects(
      env.contracts.acknowledgmentLog.write.acknowledge(
        [1n, SIGNATURE_BYTES],
        { account: env.wallets.studentB.account }
      ),
      /WrongGroup/
    );
  });

  it("non-students cannot acknowledge (NotStudent)", async () => {
    const env = await bootstrap();
    await publishGroupA(env);
    await assert.rejects(
      env.contracts.acknowledgmentLog.write.acknowledge(
        [1n, SIGNATURE_BYTES],
        { account: env.wallets.nonStudent.account }
      ),
      /NotStudent/
    );
  });

  it("duplicate acknowledgment is rejected (AlreadyAcknowledged)", async () => {
    const env = await bootstrap();
    await publishGroupA(env);
    await env.contracts.acknowledgmentLog.write.acknowledge(
      [1n, SIGNATURE_BYTES],
      { account: env.wallets.studentA.account }
    );
    await assert.rejects(
      env.contracts.acknowledgmentLog.write.acknowledge(
        [1n, SIGNATURE_BYTES],
        { account: env.wallets.studentA.account }
      ),
      /AlreadyAcknowledged/
    );
  });

  it("a broadcast announcement (groupId == 0x0) can be acknowledged by any student", async () => {
    const env = await bootstrap();
    await publishBroadcast(env);
    await env.contracts.acknowledgmentLog.write.acknowledge(
      [1n, SIGNATURE_BYTES],
      { account: env.wallets.studentA.account }
    );
    await env.contracts.acknowledgmentLog.write.acknowledge(
      [1n, SIGNATURE_BYTES],
      { account: env.wallets.studentB.account }
    );
    const total =
      await env.contracts.acknowledgmentLog.read.totalAcknowledgments();
    assert.equal(total, 2n);
  });

  it("empty signature is rejected (EmptySignature)", async () => {
    const env = await bootstrap();
    await publishGroupA(env);
    await assert.rejects(
      env.contracts.acknowledgmentLog.write.acknowledge([1n, "0x"], {
        account: env.wallets.studentA.account,
      }),
      /EmptySignature/
    );
  });

  it("unknown announcement id is rejected (UnknownAnnouncement)", async () => {
    const env = await bootstrap();
    // no publish first
    await assert.rejects(
      env.contracts.acknowledgmentLog.write.acknowledge(
        [99n, SIGNATURE_BYTES],
        { account: env.wallets.studentA.account }
      ),
      /UnknownAnnouncement/
    );
    await assert.rejects(
      env.contracts.acknowledgmentLog.write.acknowledge(
        [0n, SIGNATURE_BYTES],
        { account: env.wallets.studentA.account }
      ),
      /UnknownAnnouncement/
    );
  });

  it("listForAnnouncement and listForStudent are accurate", async () => {
    const env = await bootstrap();
    await publishGroupA(env);
    await publishBroadcast(env);

    await env.contracts.acknowledgmentLog.write.acknowledge(
      [1n, SIGNATURE_BYTES],
      { account: env.wallets.studentA.account }
    );
    await env.contracts.acknowledgmentLog.write.acknowledge(
      [2n, SIGNATURE_BYTES],
      { account: env.wallets.studentA.account }
    );
    await env.contracts.acknowledgmentLog.write.acknowledge(
      [2n, SIGNATURE_BYTES],
      { account: env.wallets.studentB.account }
    );

    const acksOn1 =
      await env.contracts.acknowledgmentLog.read.listForAnnouncement([1n]);
    assert.equal(acksOn1.length, 1);
    assert.equal(
      acksOn1[0].student.toLowerCase(),
      env.wallets.studentA.account.address.toLowerCase()
    );
    assert.equal(acksOn1[0].announcementId, 1n);

    const acksOn2 =
      await env.contracts.acknowledgmentLog.read.listForAnnouncement([2n]);
    assert.equal(acksOn2.length, 2);

    const idsForA =
      await env.contracts.acknowledgmentLog.read.listForStudent([
        env.wallets.studentA.account.address,
      ]);
    assert.deepEqual(idsForA, [1n, 2n]);

    const idsForB =
      await env.contracts.acknowledgmentLog.read.listForStudent([
        env.wallets.studentB.account.address,
      ]);
    assert.deepEqual(idsForB, [2n]);

    const total =
      await env.contracts.acknowledgmentLog.read.totalAcknowledgments();
    assert.equal(total, 3n);
  });
});
