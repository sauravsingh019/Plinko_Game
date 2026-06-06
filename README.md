# Plinko Lab – Provably Fair Replay Engine
Live URL: https://plinko-game-e5wz.onrender.com

A full-stack implementation of the Daphnis Labs take-home assignment featuring a deterministic Plinko engine, commit-reveal fairness, deterministic replay verification, round history logging, responsive canvas animations, audio feedback, and automated testing.

## Overview

This project implements a provably fair Plinko game in which every outcome can be independently verified and reproduced. The system combines cryptographic commit-reveal techniques with a deterministic replay engine to ensure transparency, reproducibility, and auditability.

Key features include:

* Deterministic Plinko simulation
* Commit-reveal fairness protocol
* Public verification system
* Persistent round history
* Responsive canvas-based visualization
* Keyboard accessibility controls
* Audio feedback with mute support
* Automated unit tests
* Zero external runtime dependencies

## Run Locally

### Prerequisites

* Node.js 18+ (or compatible version)

### Start the Application

```bash
node server.js
```

Open:

* Game Interface: `http://localhost:3000`
* Verifier Page: `http://localhost:3000/verify`

## Run Tests

```bash
node --test
```

The test suite validates:

* Seed combination logic
* SHA-256 commit generation
* xorshift32 PRNG output sequence
* Assignment reference vectors
* Replay determinism

---

## Architecture

```mermaid
flowchart TD
  subgraph Client
    A[Client Seed]
    B[Drop Settings]
    C[Game UI]
  end

  subgraph Server
    D[Commit-Reveal Protocol]
    E[Deterministic Engine]
    F[Verification Service]
  end

  subgraph Storage
    G[Round History JSON Store]
  end

  A --> D
  B --> D
  D --> E
  E --> G
  F --> E
  G --> F
  E --> C
```

---

## Fairness Specification

The implementation follows the assignment specification:

### Commit Phase

Before each round, the server generates:

* `serverSeed`
* `nonce`

The server publishes:

```text
commitHex = SHA256(serverSeed + ":" + nonce)
```

### Combined Seed

After receiving a user-provided `clientSeed`, the round seed is derived as:

```text
combinedSeed = SHA256(serverSeed + ":" + clientSeed + ":" + nonce)
```

### Deterministic PRNG

A xorshift32 pseudo-random number generator is seeded using the first four bytes of `combinedSeed` interpreted in big-endian order.

### Peg Map Generation

A deterministic peg map is generated for 12 rows.

For each peg:

```text
leftBias = 0.5 + (rand() - 0.5) * 0.2
```

Values are rounded to six decimal places to ensure stable hashing.

### Drop Resolution

For each row:

```text
adj = (dropColumn - 6) * 0.01
bias' = clamp(leftBias + adj, 0, 1)
```

The same PRNG stream is consumed first for peg-map generation and then for traversal decisions, guaranteeing deterministic replay.

### Verification

The verifier recomputes:

* commitHex
* combinedSeed
* pegMapHash
* path decisions
* final bin index

and confirms that the result matches the stored round data.

---

## Additional Features

Beyond the core assignment requirements, the project includes:

### Integrated Verification Workflow

* Standalone `/verify` page
* In-application verification modal
* Deterministic replay visualization
* Round consistency checks

### Enhanced Gameplay Controls

* Multiple risk profiles
* Adjustable drop speeds
* Quick-bet controls
* Session statistics dashboard

### History & Auditing

* Persistent round history
* Recent-round log
* CSV export functionality
* Peg map hashing for reproducibility

### User Experience Improvements

* Responsive desktop and mobile layout
* Keyboard shortcuts
* Reduced-motion support
* Procedural audio effects
* Visual replay animations

---

## AI Usage Disclosure

AI-assisted tools were used to accelerate development and reduce boilerplate implementation effort.

AI assistance was primarily used for:

* Initial project scaffolding
* UI layout generation
* Animation prototyping
* Utility function implementation
* Documentation drafting

All fairness-critical systems were implemented, reviewed, and validated manually, including:

* Commit-reveal protocol
* Seed derivation logic
* xorshift32 integration
* Deterministic replay generation
* Verification workflows
* Reference-vector compatibility testing

Maintaining direct control over these components ensured that the final implementation remains deterministic, reproducible, auditable, and aligned with the assignment requirements.

---

## Time Log

| Task                                     | Approx. Time |
| ---------------------------------------- | ------------ |
| Assignment review and engine design      | 45 min       |
| Commit-reveal and PRNG implementation    | 45 min       |
| Server routes and data storage           | 1 h          |
| Canvas rendering and replay animation    | 2 h          |
| Verification workflow and round logging  | 1.5 h        |
| Testing and documentation                | 1 h          |
| UI polish and accessibility improvements | 1 h          |

**Total:** ~7.5–8 hours

---

## Future Improvements

Given additional development time, the following enhancements would be considered:

* SQLite or PostgreSQL persistence layer
* End-to-end integration testing
* Structured application logging
* Advanced replay diagnostics
* Optional physics-based visual simulation while preserving deterministic outcomes
* Authentication and multi-session support

