# Cyanate Selenium: Generic Ingestion Platform With SOLID + DDD

## Summary
Build `cyanate.selenium` as a new standalone ingestion platform with:

- generic source ingestion across websites, Yelp, LinkedIn, PDFs, and images
- selective LLM usage only for ambiguous structuring tasks
- a first-class validation-and-repair harness around every LLM stage
- a design that follows SOLID and domain-driven design from the start

Menus remain the first delivered domain, but the architecture must support additional domains without rewriting the core.

## DDD Structure
Organize the repo by bounded contexts, not by technical layers alone.

Recommended bounded contexts:

- `ingestion`
  - job intake, source registration, acquisition orchestration
- `extraction`
  - deterministic extraction from HTML, PDF, OCR, APIs, and source pages
- `llm-harness`
  - stage contracts, validation, repair loop, escalation
- `normalization`
  - mapping extracted artifacts into domain snapshots
- `export`
  - Sonic payloads and downstream snapshot payloads
- `review`
  - human-review tickets, unresolved issues, audit history

Initial domain subdomains:

- `restaurant`
- `company-profile`
- `professional-profile`

Keep infrastructure isolated from domain logic:
- Playwright, OCR providers, LLM clients, storage, and HTTP clients live in infrastructure adapters
- business rules and domain models stay in domain/application layers

## SOLID Application
### Single Responsibility Principle
Each component should do one job only.

Examples:
- source adapter fetches source material, nothing else
- extractor turns source material into raw artifacts, nothing else
- normalizer maps artifacts into domain objects, nothing else
- evaluator validates stage output, nothing else
- repair loop coordinates retries, nothing else

Do not create “god services” that fetch, parse, infer, validate, and export in one class.

### Open/Closed Principle
The platform must be open for new source types and new domains without modifying core orchestration.

Examples:
- add `TripAdvisorAdapter` later without rewriting ingestion core
- add `event-venue` domain later without changing restaurant logic
- add a new validator rule set by registration, not switch-case sprawl in core services

Use interfaces and registries for:
- source adapters
- extractors
- domain normalizers
- evaluators
- exporters

### Liskov Substitution Principle
All implementations of a contract must behave consistently.

Examples:
- every `SourceAdapter` must return a valid acquisition result with provenance metadata
- every `DomainNormalizer<T>` must either return a valid `DomainSnapshot<T>` or structured failures
- every `StageEvaluator` must produce machine-readable issues in the same format

Do not let one adapter return ad hoc shapes that bypass the shared contracts.

### Interface Segregation Principle
Use small interfaces with narrow responsibilities.

Prefer:
- `SourceFetcher`
- `ArtifactExtractor`
- `LLMStageRunner`
- `StageEvaluator`
- `RepairPlanner`
- `SnapshotExporter`

Avoid large interfaces like:
- `UniversalProcessingService` with 12 unrelated methods

### Dependency Inversion Principle
Core domain/application code depends on abstractions, not vendor SDKs or framework details.

Examples:
- domain services depend on `LLMClient`, not a concrete Anthropic/OpenAI SDK
- extraction orchestration depends on `OCRService`, not a specific OCR vendor
- persistence depends on repository interfaces, not filesystem/DB directly

This keeps the domain testable and avoids vendor lock-in inside core logic.

## Architectural Shape
Use a layered DDD structure:

- `domain/`
  - entities, value objects, domain services, business rules
- `application/`
  - use cases, orchestration, commands, stage workflows
- `infrastructure/`
  - Playwright, OCR, LLM clients, storage, queueing, external APIs
- `interfaces/`
  - CLI, HTTP endpoints, background job handlers

Suggested top-level repo shape:

- `src/ingestion`
- `src/extraction`
- `src/llm-harness`
- `src/normalization`
- `src/export`
- `src/review`
- `src/shared`

Within each bounded context, keep:
- `domain`
- `application`
- `infrastructure`
- `interfaces` where needed

## LLM Harness
### Bounded context
Treat `llm-harness` as its own bounded context, not a utility folder.

Its responsibility:
- run LLM stages under contract
- validate results
- generate repair instructions
- control retry budgets
- escalate unresolved outputs

### Stage contract
Every LLM-assisted stage must define:

- exact stage purpose
- bounded input shape
- strict output schema
- allowed transformations
- prohibited behaviors
  - no unsupported field invention
  - no silent overwrite of high-confidence deterministic values
- retry budget
- escalation condition

### Validation model
Primary validation is programmatic:

1. schema validity
2. provenance checks
3. confidence thresholds
4. evidence consistency
5. business rules

Optional LLM critic is allowed only as a narrow collaborator for unresolved semantic ambiguity, never as the primary judge.

### Provenance model
Every field produced by an LLM stage must carry evidence metadata such as:

- source type
  - `html`, `ocr`, `pdf`, `api`, `llm_inferred`
- locator
  - selector, line range, page number, bbox, URL fragment, source record id
- supporting snippet
- extraction method
  - `rule`, `ocr`, `llm_map`, `llm_infer`

Policy:
- critical fields require direct provenance
- inferred fields may be accepted only when marked and when domain rules allow it

### Confidence model
Confidence is programmatic and compositional:

- source confidence
  - quality of OCR/DOM/source extraction
- mapping confidence
  - quality of match between evidence and target field
- overall confidence
  - combined score used for gatekeeping

Threshold policy:
- critical fields use stricter thresholds
  - item name, price, phone, address, URL
- soft fields use looser thresholds
  - summaries, marketing copy, descriptive tags

Outcomes:
- above threshold: accept
- borderline: accept with warning or send to repair
- below threshold: reject or escalate

### Evidence consistency
Implement rule-based consistency checks such as:

- string/value alignment with source snippets
- numeric agreement for prices, ratings, counts, dates
- section/item locality
- page/region containment
- source precedence
  - deterministic evidence wins unless an explicit override rule exists

Examples:
- OCR says `$6.50`, model says `$16.50` -> reject
- DOM heading says `Appetizers`, model maps nearby items to `Mains` -> reject
- LinkedIn shows `Head of Product`, model outputs `CEO` -> reject

### Repair loop
When validation fails:

1. collect machine-readable failure reasons
2. generate a repair payload that includes:
   - failed fields
   - reason codes
   - conflicting evidence
   - allowed scope of correction
3. ask the generator model to revise only failed fields
4. re-run validation
5. stop after a fixed retry budget
6. create a human review ticket if still failing

Do not regenerate the entire object unless the stage contract explicitly allows it.

### Human review
When retries are exhausted or confidence remains too low, create a review artifact with:

- ingestion job id
- failed stage
- field paths affected
- failure codes
- evidence snippets/locators
- model output
- recommended review action

## Domain Model
### Core platform concepts
Define explicit domain concepts:

- `IngestionJob`
- `SourceDocument`
- `RawExtractionArtifact`
- `NormalizationReport`
- `ValidationIssue`
- `RepairRequest`
- `HumanReviewTicket`
- `DomainSnapshot<T>`

### Value objects
Use value objects for fields with rules:

- `SourceLocator`
- `EvidenceRef`
- `ConfidenceScore`
- `Money`
- `Url`
- `PhoneNumber`
- `OpeningHours`
- `FieldPath`

Do not leave these as loose strings everywhere.

### Aggregates
Initial aggregates should be small and explicit.

Examples:
- `IngestionJob` aggregate
  - job lifecycle, stage status, retries, escalation state
- `RestaurantSnapshot` aggregate
  - restaurant + menus + sections + items consistency rules
- `HumanReviewTicket` aggregate
  - issue set, evidence refs, resolution status

## First Delivered Domain
### Restaurant
Menus remain the first domain implementation.

Domain model:
- `Restaurant`
- `Menu`
- `MenuSection`
- `MenuItem`
- optional flexible `LandingSection`

Source support:
- HTML menu pages
- PDF menus
- image-based menus

Rules:
- structured menu entities are domain objects
- marketing/landing content can remain flexible
- extraction evidence must survive through normalization and import

## Downstream Integration
### Sonic
Sonic is a downstream system, not part of Selenium domain core.

Create an anti-corruption layer for Sonic export:
- map internal domain snapshots to Sonic draft-import payloads
- include provenance, confidence, warnings, and review state
- keep Sonic-specific schema outside core restaurant domain rules

### Mercury
Mercury also gets an anti-corruption/export layer:
- export deterministic site snapshot from reviewed CMS state
- Mercury consumes snapshot contracts, not raw ingestion artifacts

## Test Plan
### Domain tests
- entities enforce invariants
- value objects reject invalid states
- aggregates maintain consistency

### Application tests
- ingestion job lifecycle
- retry and escalation workflows
- stage orchestration across deterministic + LLM-assisted steps

### Contract tests
- every adapter satisfies shared interfaces
- every evaluator produces standard issue shapes
- every exporter preserves required fields and evidence

### Harness tests
- invalid LLM output is rejected
- repair loop only updates failed fields
- retries stop at configured budget
- unresolved failures create review tickets

### Domain end-to-end tests
- restaurant/menu from HTML
- restaurant/menu from PDF
- restaurant/menu from image
- Yelp business ingestion
- LinkedIn company/profile ingestion

## Assumptions
- `cyanate.selenium` is a new standalone repo.
- Architecture is bounded-context driven, not a generic utility blob.
- SOLID applies at the service/interface level; DDD applies at the model and module boundary level.
- LLM usage is selective and always wrapped by the harness.
- Programmatic validation is the primary acceptance gate.
- Sonic and Mercury integrations are anti-corruption/export layers, not core domain logic.
