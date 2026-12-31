# InclusiveID

### Inclusive Digital Identity and Trust Infrastructure for MSMEs

**Building more inclusive digital trust for underserved workers, entrepreneurs, and micro, small, and medium enterprises (MSMEs).**

InclusiveID is an early-stage software prototype exploring how digital identity records, business information, and ownership review workflows can help individuals and small businesses participate more confidently in the digital economy.

---

## The Mission

Millions of individuals and small businesses encounter barriers when accessing digital services because their identities, business activities, and ownership claims are difficult to establish or communicate across platforms.

InclusiveID explores a more inclusive approach to digital trust: helping individuals and businesses establish organized digital records while supporting transparency, accountability, and user control over information.

## Core Capabilities

The current prototype includes:

- Account registration and login
- Email and mobile contact verification workflows
- Identity record management
- MSME business registration records
- Business ownership claims
- Manual ownership review and approval workflows
- Role-based access controls
- Consent and trust-related workflows
- Audit-oriented record management

## Design Principles

**Inclusion**
Designed with underserved individuals, workers, entrepreneurs, and small businesses in mind.

**User Control**
Supports individual control over personal information and how it is shared.

**Transparency**
Promotes understandable verification and ownership review processes.

**Accountability**
Supports traceable review and record-management workflows.

**Privacy**
Uses permissions and access controls to help limit access to information.

## Technology Stack

| Layer | Technologies |
|---|---|
| Backend | Node.js, TypeScript, Express |
| Database | SQLite |
| Frontend | React, TypeScript, Vite |
| Development | npm, Git |

## Project Structure

```text
InclusiveID/
â”œâ”€â”€ frontend/
â”‚   â”œâ”€â”€ public/
â”‚   â””â”€â”€ src/
â”œâ”€â”€ src/
â”‚   â”œâ”€â”€ data/
â”‚   â”œâ”€â”€ middleware/
â”‚   â”œâ”€â”€ routes/
â”‚   â””â”€â”€ services/
â”œâ”€â”€ .env.example
â”œâ”€â”€ .gitignore
â”œâ”€â”€ package.json
â”œâ”€â”€ package-lock.json
â””â”€â”€ tsconfig.json
```

## Local Development

### Requirements

- Node.js
- npm

### 1. Clone the repository

```bash
git clone https://github.com/reinellcunanan1017-spec/InclusiveID.git
cd InclusiveID
```

### 2. Install backend dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy `.env.example` to `.env`.

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Configure the values in your local `.env` file.

**Never commit `.env` files, real credentials, or private configuration values.**

### 4. Start the backend

```bash
npm run dev
```

The default development port is `3001`.

### 5. Install frontend dependencies

Open another terminal:

```bash
cd frontend
npm install
```

### 6. Start the frontend

```bash
npm run dev
```

Vite will display the frontend development URL in the terminal.

## System Architecture

The following diagram illustrates the conceptual architecture of InclusiveID.

```mermaid
flowchart TB
    U["Users and MSME Owners"]
    A["React + TypeScript + Vite"]
    C["REST API"]
    D["Node.js + Express + TypeScript"]
    E["Authentication and Account Workflows"]
    F["Identity and Business Records"]
    G["Ownership Claims and Manual Review"]
    H[("SQLite Database")]

    U --> A
    A --> C
    C --> D
    D --> E
    D --> F
    D --> G
    E --> H
    F --> H
    G --> H

## Important Prototype Limitations

InclusiveID is an early-stage development prototype. It is not presented as production-ready identity infrastructure.

Important limitations include:

- Contact verification confirms control of a communication channel; it does not independently establish legal identity.
- Business ownership claims require review and are not automatically proof of legal ownership.
- Business information may include user-submitted declarations.
- Security, privacy, operational resilience, and regulatory compliance require further assessment before real-world deployment.

This prototype should not be used as the sole basis for legal identity, ownership, financial, or other high-impact decisions.

## Development Status

The project is actively evolving. Features, architecture, and documentation may change as development progresses.

## Vision

InclusiveID aims to explore a more accessible and accountable digital trust ecosystem where individuals and small businesses can participate in the digital economy without unnecessary barriers.

The long-term vision is to contribute to digital infrastructure that places inclusion, transparency, privacy, and user control at the center of trust.

---

**InclusiveID â€” Building digital trust through inclusion, transparency, and user control.**s
