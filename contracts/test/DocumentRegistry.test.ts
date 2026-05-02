import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  GROUPS,
  ZERO_BYTES32,
  hashOf,
  deployAll,
  makeProfessor,
} from "./helpers.js";

describe("DocumentRegistry", () => {
  it("a professor can register a document and emits DocumentRegistered", async () => {
    const env = await deployAll();
    await makeProfessor(env, env.wallets.professor);

    const dHash = hashOf("syllabus.pdf bytes");
    await env.contracts.documentRegistry.write.register(
      [dHash, "CS-401 Syllabus", "ipfs://Qm.../syllabus.pdf"],
      { account: env.wallets.professor.account }
    );

    const total = await env.contracts.documentRegistry.read.totalDocuments();
    assert.equal(total, 1n);

    const events =
      await env.contracts.documentRegistry.getEvents.DocumentRegistered();
    assert.equal(events.length, 1);
    assert.equal(events[0].args.sha256Hash, dHash);
    assert.equal(events[0].args.title, "CS-401 Syllabus");
    assert.equal(events[0].args.uri, "ipfs://Qm.../syllabus.pdf");
    assert.equal(
      events[0].args.registeredBy?.toLowerCase(),
      env.wallets.professor.account.address.toLowerCase()
    );
  });

  it("a student cannot register a document", async () => {
    const env = await deployAll();
    await env.contracts.roleManager.write.grantStudent(
      [env.wallets.studentA.account.address, GROUPS.A],
      { account: env.wallets.admin.account }
    );
    await assert.rejects(
      env.contracts.documentRegistry.write.register(
        [hashOf("x"), "Bad", "ipfs://x"],
        { account: env.wallets.studentA.account }
      ),
      /NotProfessor/
    );
  });

  it("rejects empty hash", async () => {
    const env = await deployAll();
    await makeProfessor(env, env.wallets.professor);
    await assert.rejects(
      env.contracts.documentRegistry.write.register(
        [ZERO_BYTES32, "Title", "ipfs://x"],
        { account: env.wallets.professor.account }
      ),
      /EmptyHash/
    );
  });

  it("rejects empty title", async () => {
    const env = await deployAll();
    await makeProfessor(env, env.wallets.professor);
    await assert.rejects(
      env.contracts.documentRegistry.write.register(
        [hashOf("x"), "", "ipfs://x"],
        { account: env.wallets.professor.account }
      ),
      /EmptyTitle/
    );
  });

  it("rejects duplicate hash", async () => {
    const env = await deployAll();
    await makeProfessor(env, env.wallets.professor);
    const h = hashOf("dup");
    await env.contracts.documentRegistry.write.register(
      [h, "First", "ipfs://1"],
      { account: env.wallets.professor.account }
    );
    await assert.rejects(
      env.contracts.documentRegistry.write.register(
        [h, "Second", "ipfs://2"],
        { account: env.wallets.professor.account }
      ),
      /DuplicateDocument/
    );
  });

  it("verify returns (true, registeredBy, registeredAt) for an existing document", async () => {
    const env = await deployAll();
    await makeProfessor(env, env.wallets.professor);
    const h = hashOf("doc");
    await env.contracts.documentRegistry.write.register(
      [h, "Doc", "ipfs://x"],
      { account: env.wallets.professor.account }
    );
    const [exists, by, at] =
      await env.contracts.documentRegistry.read.verify([h]);
    assert.equal(exists, true);
    assert.equal(
      by.toLowerCase(),
      env.wallets.professor.account.address.toLowerCase()
    );
    assert.ok(at > 0n);
  });

  it("verify returns (false, 0x0, 0) for an unknown document", async () => {
    const env = await deployAll();
    const [exists, by, at] =
      await env.contracts.documentRegistry.read.verify([hashOf("missing")]);
    assert.equal(exists, false);
    assert.equal(by, "0x0000000000000000000000000000000000000000");
    assert.equal(at, 0n);
  });

  it("verifyDocument returns true for an existing document and false otherwise", async () => {
    const env = await deployAll();
    await makeProfessor(env, env.wallets.professor);
    const h = hashOf("ok");
    await env.contracts.documentRegistry.write.register(
      [h, "Ok", "ipfs://ok"],
      { account: env.wallets.professor.account }
    );
    assert.equal(
      await env.contracts.documentRegistry.read.verifyDocument([h]),
      true
    );
    assert.equal(
      await env.contracts.documentRegistry.read.verifyDocument([
        hashOf("nope"),
      ]),
      false
    );
  });

  it("getByHash returns the full struct", async () => {
    const env = await deployAll();
    await makeProfessor(env, env.wallets.professor);
    const h = hashOf("doc");
    await env.contracts.documentRegistry.write.register(
      [h, "Doc Title", "ipfs://full"],
      { account: env.wallets.professor.account }
    );
    const d = await env.contracts.documentRegistry.read.getByHash([h]);
    assert.equal(d.sha256Hash, h);
    assert.equal(d.title, "Doc Title");
    assert.equal(d.uri, "ipfs://full");
    assert.equal(
      d.registeredBy.toLowerCase(),
      env.wallets.professor.account.address.toLowerCase()
    );
    assert.ok(d.registeredAt > 0n);
  });

  it("getByHash reverts UnknownDocument for missing hash", async () => {
    const env = await deployAll();
    await assert.rejects(
      env.contracts.documentRegistry.read.getByHash([hashOf("missing")]),
      /UnknownDocument/
    );
  });
});
