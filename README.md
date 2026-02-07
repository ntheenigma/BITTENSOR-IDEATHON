# GLUE - Universal Bittensor Subnet Adapter

> The universal adapter layer for all Bittensor subnets, powered by OpenServ BRAID reasoning.
> One chat interface. 100+ subnets. Seamless combinations.

## What is GLUE?

GLUE connects every Bittensor subnet through a single conversational interface. Instead of integrating with each subnet's API individually, users interact through natural language — and GLUE's BRAID orchestration engine figures out which subnets to invoke, in what order, and how to combine their outputs.

**The problem:** Bittensor has 100+ subnets spanning compute, AI, trading, storage, data, and more. Each has its own auth method, API format, and integration requirements. Using multiple subnets together requires manual orchestration.

**GLUE's solution:** A chat-first adapter layer on OpenServ that:
- Abstracts away all subnet authentication and API differences
- Uses BRAID reasoning to intelligently combine subnet outputs
- Lets users toggle subnets on/off and configure them through conversation
- Provides pre-built combination templates for powerful multi-subnet workflows

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        GLUE Platform                            │
│                                                                 │
│  ┌──────────┐    ┌──────────────┐    ┌────────────────────┐    │
│  │   Chat    │───▶│    Intent    │───▶│       BRAID        │    │
│  │ Interface │    │    Parser    │    │   Orchestrator     │    │
│  └──────────┘    └──────────────┘    │                    │    │
│                                       │  ┌──────────────┐ │    │
│                                       │  │  Sequential   │ │    │
│                                       │  │  Parallel     │ │    │
│  ┌──────────┐                        │  │  Pipeline     │ │    │
│  │  Wallet  │                        │  │  Aggregation  │ │    │
│  │ Manager  │                        │  │  Conditional  │ │    │
│  └────┬─────┘                        │  └──────────────┘ │    │
│       │                               └────────┬───────────┘    │
│       │                                        │                │
│       ▼                                        ▼                │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │                   Adapter Manager                        │   │
│  │  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐      │   │
│  │  │ Chutes  │ │Macrocosm│ │Nineteen │ │  Lium   │ ...  │   │
│  │  │  SN64   │ │  SN13   │ │  SN19   │ │  SN51   │      │   │
│  │  └─────────┘ └─────────┘ └─────────┘ └─────────┘      │   │
│  └─────────────────────────────────────────────────────────┘   │
│                                                                 │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │                  OpenServ Platform                       │   │
│  │  Webhook Trigger → Workflow → REST API Callback          │   │
│  │  BRAID Reasoning (70x cost reduction)                    │   │
│  └─────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
```

## Supported Subnets

### Auto-Key Generation (10 subnets)
Connect your wallet and GLUE automatically generates API keys:

| SN | Name | Ecosystem | Capabilities |
|----|------|-----------|-------------|
| 64 | Chutes | Chutes | GPU compute, model inference |
| 62 | Ridges | Chutes | Code generation, code review |
| 56 | Gradients | Chutes | Model training, fine-tuning |
| 13 | Data Universe | Macrocosmos | Data retrieval, indexing |
| 1 | Apex | Macrocosmos | Text generation, reasoning |
| 9 | Iota | Macrocosmos | Pre-training data sourcing |
| 25 | Bitcast | Macrocosmos | Data broadcasting |
| 37 | Finetuning | Macrocosmos | Model fine-tuning |
| 19 | Nineteen | Independent | Image gen, embeddings |
| 51 | Lium | Independent | GPU marketplace |

### Manual Configuration (90+ subnets)
Toggle and configure through chat or API — trading, storage, media, finance, health, climate, and more.

## Combination Templates

GLUE ships with pre-built multi-subnet workflows:

**Research Pipeline** — Data Universe → OpenKaito → Desearch → Apex
Gather data, search & index, add social context, generate report.

**Trading Intelligence** — Taoshi + Sigma Arena + S&P 500 Oracle + Candles
Combine trading signals, strategy competition, stock predictions, and candle analysis.

**Full-Stack AI Builder** — Chutes → Ridges → Gen42 → Hippius
Provision compute, generate code, code assistance, store assets.

**Multi-Modal Content Studio** — Apex + Nineteen + LPT + Audio Generation
Generate text, images, video, and audio simultaneously.

**Model Training Pipeline** — Data Universe → AIT → Chutes → Finetuning
Source data, label it, train a model, and fine-tune.

**Security & Privacy Suite** — BitAudit → LogicNet → ZkTensor
Audit code, execute tests, verify privacy.

## Quick Start

### 1. Install

```bash
npm install
```

### 2. Configure

```bash
cp .env.example .env
# Edit .env with your OpenServ API key and wallet details
```

### 3. Run

```bash
npm run dev
```

### 4. Connect Wallet

```bash
curl -X POST http://localhost:3001/wallet/connect \
  -H "Content-Type: application/json" \
  -d '{"address": "your_bittensor_wallet_address"}'
```

### 5. Chat

```bash
curl -X POST http://localhost:3001/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "help"}'
```

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/chat` | Main chat interface |
| `POST` | `/webhook` | OpenServ webhook trigger |
| `POST` | `/wallet/connect` | Connect wallet + auto-generate keys |
| `POST` | `/keys/set` | Manually set an API key |
| `GET` | `/subnets` | List all subnets and status |
| `POST` | `/subnets/:id/toggle` | Toggle a subnet on/off |
| `GET` | `/health` | Health check |
| `POST` | `/api/callback` | OpenServ REST API callback |

## Chat Interface Examples

```
> help
Shows all commands and available templates

> status
Dashboard showing enabled subnets, configured keys, categories

> enable Chutes
Enables SN64 Chutes for use

> toggle SN75
Toggles Hippius storage on/off

> Search for AI research using Data Universe and OpenKaito
BRAID orchestrates a pipeline: fetch data → search & index → combined result

> Generate an image with Nineteen then store it on Hippius
Sequential: Nineteen generates image → Hippius stores it

> Trading intelligence report
Auto-matches template: Taoshi + Sigma Arena + S&P 500 Oracle + Candles

> Research pipeline on quantum computing
Runs the full research template with "quantum computing" as the query
```

## OpenServ Integration

GLUE runs as an OpenServ custom agent:

1. **Deploy** the server (Railway, AWS, GCP, or locally via ngrok)
2. **Register** as a custom agent in OpenServ with your endpoint URL
3. **Create a workflow** with a Webhook or Telegram trigger
4. **Add GLUE** as a task assignee
5. **Configure** task description: "Process the user's message through GLUE subnet adapter"
6. **Add REST API agent** for callback to return results to the frontend

### OpenServ Workflow Pattern

```
Trigger (Webhook/Telegram)
    ↓
GLUE Agent (this server)
    ↓
[BRAID orchestrates across subnets]
    ↓
REST API Agent → Callback to frontend
```

## BRAID Reasoning Strategies

| Strategy | Description | Use Case |
|----------|-------------|----------|
| Sequential | Output N feeds into N+1 | "Generate code then audit it" |
| Parallel | All steps run concurrently | "Get weather and traffic data" |
| Pipeline | Transform data through chain | "Source → label → train → deploy" |
| Aggregation | Collect all, produce summary | "Compare predictions from 3 subnets" |
| Conditional | Branch on intermediate results | "If audit passes, deploy" |

## Project Structure

```
src/
├── index.ts                  # Express server & OpenServ agent entry point
├── config/index.ts           # Environment configuration
├── types/index.ts            # TypeScript type definitions
├── subnets/registry.ts       # All 100+ subnet configurations
├── adapters/
│   ├── base-adapter.ts       # Base subnet adapter (auth, request, response)
│   └── adapter-manager.ts    # Adapter lifecycle & credential management
├── braid/
│   └── orchestrator.ts       # BRAID multi-subnet reasoning engine
├── chat/
│   ├── intent-parser.ts      # Natural language → structured intent
│   └── handler.ts            # Chat session & response formatting
└── wallet/
    └── manager.ts            # Wallet connection & key auto-generation
```

## Tech Stack

- **Runtime**: Node.js + TypeScript
- **Platform**: OpenServ (BUILD pillar)
- **Reasoning**: BRAID framework (70x cost reduction)
- **API**: Express.js
- **Auth**: ethers.js (wallet signatures), dotenv (secrets)
- **HTTP**: Axios (subnet API calls)
- **Validation**: Zod (schema validation)

## License

MIT
