# Decentralised Academic Assistant

An immutable, intelligent academic communication platform combining blockchain, AI, and a Node.js backend.

## Overview

Decentralised Academic Assistant is a coursework project for the Blockchain module. It is designed to solve a common university problem: important academic information is scattered across many channels, difficult to verify, and easy to dispute later.

The platform allows professors to publish official announcements and documents, students to acknowledge them with cryptographic signatures, and everyone to verify that important academic information has not been silently modified.

An AI assistant sits on top of the system so students can ask natural-language questions such as:

- "What is due this week?"
- "When is the next exam?"
- "Did the professor change the deadline?"
- "Show me announcements for my group."

The blockchain provides trust. The AI provides usability.

## The Problem

University communication is often fragmented across email, WhatsApp, Discord, Moodle, classroom announcements, and printed boards.

This creates several problems:

- Students miss important updates.
- Professors repeat the same information many times.
- Announcements can be edited without a clear audit trail.
- Students can claim they were never informed.
- Documents such as deadlines, regulations, or grading rules may be difficult to verify.

There is no single trusted source of truth, and there is no cryptographic proof that information was officially published or acknowledged.

## The Idea

This project builds a platform where official academic communication is:

- **Immutable** — published announcements cannot be silently edited or deleted.
- **Verifiable** — documents can be checked against their on-chain hash.
- **Acknowledged** — students sign that they have read important announcements.
- **Role-based** — students, professors, and admins have different permissions.
- **Group-scoped** — announcements can target specific student groups.
- **Accessible** — students can ask an AI assistant instead of searching through long feeds.

The goal is not to replace all university systems. The goal is to provide a trusted layer for important academic communication.

## How It Works

1. **A professor publishes an announcement**

   The announcement content is hashed. The hash, author, group, timestamp, and metadata are recorded on-chain. The full text or attached file can be stored off-chain using an HTTPS or IPFS URI.

2. **Students see only what they are allowed to see**

   Each student belongs to a group. The system checks roles and group membership before showing announcements or returning AI answers.

3. **Students acknowledge announcements**

   When a student reads an important announcement, they sign an acknowledgment using their wallet. This creates a permanent proof that the student confirmed awareness of that announcement.

4. **The AI assistant answers questions**

   The AI uses a Retrieval-Augmented Generation pipeline. It retrieves only verified and permission-filtered announcements or documents, then answers the student's question in plain language.

5. **Documents can be verified**

   A user can upload or drop a document into the verification page. The system calculates its hash and checks whether it matches a registered on-chain document.

## Who It Is For

### Students

Students get one simple interface where they can read announcements, ask questions, verify documents, and acknowledge important updates.

### Professors

Professors can publish official announcements, upload documents, track acknowledgments, and reduce repeated questions.

### Administrators

Administrators can manage roles, assign groups, audit records, and resolve disputes using blockchain evidence.

## Why Blockchain?

This project uses blockchain because the problem requires trust, auditability, and tamper resistance.

A traditional database can be modified by an administrator. A blockchain-based record cannot be silently rewritten after publication. Every important action leaves a timestamped and verifiable trace.

Blockchain is used here for:

- announcement hashes;
- document hashes;
- timestamps;
- role-based access records;
- student acknowledgments;
- audit history.

This is not a cryptocurrency project. There is no token, no payment system, and no speculation.

## Why AI?

A blockchain is useful for trust, but it is not user-friendly.

Students should not have to read raw transaction logs or search manually through every announcement. The AI assistant provides a simple natural-language interface on top of the verified data.

The AI does not replace the blockchain. It helps users understand and access the information stored or verified by the blockchain.

## Core Features

- Professor announcement publishing
- On-chain announcement hash logging
- Document hash registration and verification
- Student acknowledgment using wallet signatures
- Role management for admins, professors, and students
- Group-based announcement visibility
- AI chatbot using RAG
- Student dashboard
- Professor dashboard
- Verification page
- Node.js / Express API
- Solidity smart contracts
- Hardhat and viem tests

## Tech Stack

### Blockchain

- Solidity
- Hardhat
- OpenZeppelin AccessControl
- viem
- MetaMask

### Backend

- Node.js
- Express
- TypeScript
- REST API
- Event indexing
- Hashing utilities
- RAG pipeline

### AI

- Retrieval-Augmented Generation
- Hosted or local LLM support
- OpenAI, Claude, or Ollama-compatible setup
- Vector store for announcements and documents

### Frontend

- HTML
- CSS
- JavaScript
- MetaMask wallet connection
- Student interface
- Professor interface
- Document verification interface

## Project Structure

```text
decentralised-academic-assistant/
├── contracts/
│   ├── contracts/
│   ├── scripts/
│   ├── test/
│   └── hardhat.config.ts
├── backend/
│   └── src/
├── frontend/
├── docs/
├── README.md
└── TECHNICAL.md