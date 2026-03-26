
# Cybership Carrier Integration Service 

A shipping carrier integration service built in TypeScript. Wraps the UPS Rating API behind a clean, carrier-agnostic interface — designed so adding FedEx, USPS, or DHL never touches a single line of UPS code.

---

## Quick Start

```bash
# Install dependencies
bun install

# Copy env and fill in your UPS credentials
cp .env.example .env

# Run tests
bun test

# Build
bun run build
```

No UPS API key needed to run the test suite — HTTP is fully stubbed with realistic payloads from the UPS docs.

---

## Architecture

```
src/
├── core/                    # Framework — carrier-agnostic
│   ├── shipping-service.ts  # Facade. Single entry point for all operations.
│   ├── carrier-registry.ts  # Registry pattern. Carriers register at bootstrap.
│   └── http-client.ts       # Axios wrapper with retry, backoff, error normalization.
│
├── domain/                  # Pure domain — no carrier knowledge
│   ├── models/              # Address, Package, RateRequest, RateQuote (Zod schemas)
│   ├── interfaces/          # CarrierProvider contract
│   └── errors/              # CarrierError — structured, typed, serializable
│
├── carriers/
│   └── ups/                 # UPS-specific — fully isolated
│       ├── auth/            # OAuth 2.0 client-credentials with token caching
│       ├── mappers/         # Domain ↔ UPS API shape translation
│       ├── operations/      # One class per API operation (RateOperation, etc.)
│       └── types/           # Raw UPS API request/response types
│
└── index.ts                 # Public API surface
```

### Key Design Decisions

**1. Registry + Provider Pattern**

Every carrier implements `CarrierProvider` — a simple interface with `carrierId`, `carrierName`, and operation methods like `getRates()`. Carriers register themselves into a `CarrierRegistry` at bootstrap. The `ShippingService` facade resolves carriers by ID at runtime.

Adding FedEx means creating `src/carriers/fedex/`, implementing `CarrierProvider`, and registering it. Zero changes to existing code.

**2. Mapper Layer (Domain ↔ API Boundary)**

Domain models (`RateRequest`, `RateQuote`) are completely decoupled from carrier API shapes. Each carrier owns its own mappers that translate between the two. This means:

- The caller never sees UPS-specific fields like `ShipperNumber` or `RatedShipment`.
- Each carrier can evolve its API types independently.
- Mappers are pure functions — easy to test in isolation.

**3. Operation Classes**

Each API operation (rating, tracking, label purchase) gets its own class. `RateOperation` handles the UPS Rating API call, including auth header injection and the retry-on-401 flow. Adding a `TrackOperation` or `LabelOperation` follows the same shape without touching the rate logic.

**4. Auth Lifecycle**

`UpsAuthManager` handles the full OAuth 2.0 client-credentials flow:

- Acquires tokens on first use.
- Caches and reuses tokens across calls.
- Detects expiry via a 5-minute buffer window (avoids race conditions).
- `refreshToken()` clears cache and forces a fresh round-trip.
- `RateOperation` automatically retries once with a fresh token on `AUTH_FAILURE`.

All of this is invisible to the caller.

**5. Structured Error Handling**

Every error surfaces as a `CarrierError` with:

- `type` — `AUTH_FAILURE`, `RATE_LIMIT`, `NETWORK_TIMEOUT`, `VALIDATION_ERROR`, `PARSE_ERROR`, etc.
- `carrier` — which carrier produced it.
- `retryable` — whether the caller should retry.
- `httpStatus` — when applicable.
- `toJSON()` — safe for structured logging.

The HTTP client normalizes Axios errors into `CarrierError` at the boundary. No raw exceptions leak to the caller.

**6. Input Validation at the Gate**

Zod schemas validate every `RateRequest` before it hits the network. Invalid payloads fail fast with a `VALIDATION_ERROR` that lists exactly which fields are wrong. Carriers always receive clean, validated data.

---

## Usage

```typescript
import { ShippingService, UpsProvider, loadConfig } from './src/index.js';

const config = loadConfig();

const service = new ShippingService();
service.registerCarrier(new UpsProvider(config.ups));

// Shop rates across all UPS services
const rates = await service.getRates('ups', {
  origin: {
    name: 'Warehouse',
    addressLines: ['123 Main St'],
    city: 'New York',
    stateProvince: 'NY',
    postalCode: '10001',
    countryCode: 'US',
  },
  destination: {
    name: 'Customer',
    addressLines: ['456 Oak Ave'],
    city: 'Los Angeles',
    stateProvince: 'CA',
    postalCode: '90001',
    countryCode: 'US',
    isResidential: true,
  },
  packages: [
    {
      weight: 5,
      weightUnit: 'LBS',
      dimensions: { length: 12, width: 10, height: 8, unit: 'IN' },
    },
  ],
});

// Shop across ALL registered carriers at once
const allCarrierRates = await service.shopRates(request);
```

---

## Tests

```bash
# Run all tests
bun test

# Watch mode
bun run test:watch

# With coverage
bun run test:coverage
```

### Test Coverage

The test suite stubs the HTTP layer and exercises the full pipeline:

| Suite | What It Proves |
|---|---|
| **Auth Lifecycle** | Token acquisition via client-credentials grant, Basic auth header construction, token caching/reuse across calls, expiry detection, forced refresh, and failure modes (401, missing token). |
| **Rate Shopping** | Shop mode (multi-service) and Rate mode (single-service) response parsing, domain model normalization, surcharge flattening, request payload shaping, Bearer token injection, and OAuth reuse across sequential calls. |
| **Error Handling** | HTTP status mapping (400, 401, 429, 500), network timeouts, parse failures (malformed body, missing envelope), input validation rejections, CarrierError JSON serialization, and the retry-on-auth-failure flow. |

---

## What I'd Improve With More Time

**Rate Limiting & Circuit Breaker** — Add a circuit breaker around each carrier's HTTP calls. After N consecutive failures, short-circuit for a cooldown period instead of hammering a degraded API.

**Request/Response Logging** — Structured request/response logging with sensitive field redaction (tokens, account numbers). Critical for debugging production carrier issues.

**Additional Operations** — `LabelOperation` (label purchase), `TrackOperation` (shipment tracking), `AddressValidationOperation`. The architecture already supports this — each is a new class following the same pattern.

**Negotiated Rates** — The UPS API supports `NegotiatedRatesIndicator` for account-specific pricing. The types are already defined (`NegotiatedRateCharges` in `UpsRatedShipment`), just needs to be wired through the mapper.

**Caching Layer** — Cache rate quotes with a short TTL (e.g., 5 minutes). Same origin/destination/package combo rarely changes prices within that window, and it dramatically reduces API calls during checkout flows.

**Webhook Support** — For tracking operations, support push-based updates via carrier webhooks instead of polling.

---

## Environment Variables

See `.env.example` for the full list:

| Variable | Description | Default |
|---|---|---|
| `UPS_CLIENT_ID` | UPS OAuth client ID | — |
| `UPS_CLIENT_SECRET` | UPS OAuth client secret | — |
| `UPS_ACCOUNT_NUMBER` | UPS shipper account number | — |
| `UPS_BASE_URL` | UPS API base URL | `https://wwwcie.ups.com` |
| `HTTP_TIMEOUT_MS` | HTTP request timeout in ms | `10000` |
| `HTTP_MAX_RETRIES` | Max retry attempts for transient failures | `3` |
| `LOG_LEVEL` | Logging level | `info` |

---

## Tech Stack

- **TypeScript** — strict mode, no implicit any
- **Zod** — runtime validation for all domain models
- **Axios** — HTTP client with interceptor support
- **Vitest** — test runner with native TypeScript support
- **Winston** — structured logging
- **Bun** — package manager and runtime