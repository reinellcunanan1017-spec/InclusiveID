# InclusiveID

### Inclusive Digital Identity and Trust Infrastructure for MSMEs



InclusiveID is an early-stage software prototype exploring how inclusive digital identity and trust infrastructure can help underserved workers, entrepreneurs, and micro, small, and medium enterprises (MSMEs) participate in the digital economy.



## The Mission



Many workers and small businesses face barriers when accessing digital services because their identities, business activities, and ownership claims are difficult to establish or communicate across platforms.



InclusiveID explores a more inclusive approach: helping individuals and businesses establish digital records while maintaining control over how information is shared.



## Core Capabilities



The current prototype includes:



\- Account registration and login.

\- Email and mobile contact verification workflows.

\- Identity record management.

\- MSME business registration records.

\- Business ownership claims.

\- Manual ownership review and approval workflows.

\- Role-based access controls.

\- Consent and trust-related workflows.

\- Audit-oriented record management.



## Design Principles



\- **Inclusion:** Build with underserved individuals and small businesses in mind.

\- **User control:** Respect individual control over personal information.

\- **Transparency:** Make verification and ownership review processes understandable.

\- **Accountability:** Support traceable review and record-management workflows.

\- **Privacy:** Limit access to information according to permissions and purpose.



## Technology Stack



**Backend**

\- Node.js

\- TypeScript

\- Express

\- SQLite



**Frontend**

\- React

\- TypeScript

\- Vite



## Project Structure



&#x20;   InclusiveID/

&#x20;   â”œâ”€â”€ frontend/

&#x20;   â”œâ”€â”€ src/

&#x20;   â”‚   â”œâ”€â”€ data/

&#x20;   â”‚   â”œâ”€â”€ middleware/

&#x20;   â”‚   â”œâ”€â”€ routes/

&#x20;   â”‚   â””â”€â”€ services/

&#x20;   â”œâ”€â”€ .env.example

&#x20;   â”œâ”€â”€ .gitignore

&#x20;   â”œâ”€â”€ package.json

&#x20;   â””â”€â”€ tsconfig.json



## Local Development



### Requirements



\- Node.js

\- npm



### 1. Install backend dependencies



&#x20;   npm install



### 2. Configure environment variables



Copy `.env.example` to `.env` and configure your local environment.



Never commit `.env` or real credentials.



### 3. Start the backend



&#x20;   npm run dev



The default development port is 3001.



### 4. Install frontend dependencies



Open another terminal:



&#x20;   cd frontend

&#x20;   npm install



### 5. Start the frontend



&#x20;   npm run dev



Vite will display the local development URL in the terminal.



## Important Prototype Limitations



InclusiveID is a development prototype and is not presented as production-ready identity infrastructure.



\- Contact verification confirms control of a communication channel; it does not independently establish legal identity.

\- Business ownership claims require review and are not automatically proof of legal ownership.

\- Business information may include user-submitted declarations.

\- Security, privacy, operational resilience, and regulatory compliance require further assessment before real-world deployment.



Do not use this prototype as the sole basis for legal identity, ownership, financial, or other high-impact decisions.



## Development Status



This project is actively evolving. Features, architecture, and documentation may change as development progresses.



## Vision



InclusiveID aims to explore a more accessible and accountable digital trust ecosystem where individuals and small businesses can participate in the digital economy without unnecessary barriers.



\---



**InclusiveID - Building digital trust through inclusion, transparency, and user control.**



