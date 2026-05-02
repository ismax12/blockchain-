# Decentralised Academic Assistant

> An immutable, intelligent academic communication platform combining blockchain, AI, and a Node.js backend.

## The Problem

University communication today is broken. Announcements are scattered across email, WhatsApp, Discord, Moodle, and printed boards. Students miss critical updates, then claim they "never received them." Professors have no provable record that an announcement was actually delivered or read. Administrative documents (deadlines, regulations, grade scales) can be silently edited after the fact, leaving no audit trail.

There is **no single source of truth**, and there is **no cryptographic proof** that information was published, received, or acknowledged.

## The Idea

Build a platform where every official academic communication is:

- **Immutable** — once posted, an announcement cannot be silently edited or erased.
- **Verifiable** — anyone can prove a document is authentic by checking its on-chain hash.
- **Acknowledged** — students cryptographically sign that they have read each announcement, producing non-repudiable proof of awareness.
- **Accessible** — instead of scrolling through endless feeds, students just *ask* a chatbot in plain language: *"What's due this week?"*, *"Did the professor change the exam date?"*, *"Show me announcements for Group B."*

Underneath the friendly chat interface, the system is reading directly from a blockchain. The AI agent translates natural-language questions into trusted, on-chain answers — filtered by who you are and which group you belong to.

## How It Works (in plain words)

1. **A professor publishes an announcement.** It is hashed and stored on-chain. The text and any attached PDF live off-chain, but their fingerprints are permanent.
2. **Targeted students see it.** The contract knows which group each student belongs to, so a "Group A only" announcement never leaks to Group B.
3. **Students acknowledge.** They sign a transaction confirming they have read the message. This signature is permanent proof — no more *"I never got the email."*
4. **Students ask questions.** A conversational AI agent answers using a Retrieval-Augmented Generation pipeline, but only retrieves records the student is allowed to see.
5. **Anyone can verify.** Drop a PDF onto the verification page — if its hash matches the on-chain record, it is genuine. Anyone can audit the chain.

## Who It's For

- **Students** — get one calm chat interface instead of five noisy apps.
- **Professors** — publish once, get cryptographic proof of delivery, stop chasing students.
- **Administrators** — audit everything on-chain, manage roles, settle disputes with math instead of memory.

## Why Blockchain

This is not blockchain for the sake of it. The properties that matter here — *no single party can rewrite history*, *signatures are tamper-evident*, *audit is public* — are exactly what a blockchain provides natively. A traditional database backed by a university would let that university quietly edit announcements after a complaint. The chain doesn't.

## Why an AI Agent

A blockchain is a great ledger and a terrible UI. Students should not have to read raw transaction logs. The AI agent is the friendly face on top: it knows how to query the chain, respects who is asking, and answers in natural language.

## Core Values

- **No central censor.** No university IT admin can rewrite a published announcement.
- **No silent edits.** Every change is a new on-chain event with a timestamp.
- **No "I didn't get it."** Acknowledgments are signed by the student's own wallet.
- **No tech overhead for users.** Students chat. Professors click "publish." The chain is invisible.

## What This Project Is Not

- Not a replacement for the university's grading system.
- Not a public social network — it is permissioned, role-based, and group-scoped.
- Not a token / cryptocurrency project — there is no coin, no speculation, no rewards.

## Glance at the Stack

- Smart contracts in Solidity (Hardhat + OpenZeppelin)
- Node.js / Express backend with `viem` for chain access
- A RAG pipeline calling a hosted LLM (Claude / OpenAI / Ollama)
- A no-framework HTML/CSS/JS frontend
- MetaMask as the only login

For deep technical details — architecture, contracts, endpoints, data flow, testing, and deployment — see [TECHNICAL.md](TECHNICAL.md).

## Status

Coursework project for the Blockchain module. Not production software. Treat as an academic prototype.
