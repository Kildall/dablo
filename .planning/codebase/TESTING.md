# Testing Patterns

**Analysis Date:** 2026-02-23

## Test Framework

**Web - Unit Tests:**
- Runner: Vitest
- Config: `/home/pedro/projects/dablo/web/packages/client/vitest.config.ts`
- Assertion Library: Vitest built-in assertions
- Setup: `@testing-library/jest-dom`, `jsdom` environment, `@solidjs/testing-library`
- Test transform mode: web pooling with forks (isolated mode disabled)

**Web - E2E Tests:**
- Runner: Playwright
- Config: `/home/pedro/projects/dablo/web/packages/client/playwright.config.ts`
- Base URL: `http://localhost:4173` (production server build)
- Browsers: Chromium (Firefox commented out)
- Retries: 0 locally, 2 on CI
- Workers: Parallel locally, serial on CI

**Server - Unit/Integration Tests:**
- Runner: cargo-nextest
- Config: `/home/pedro/projects/dablo/server/.config/nextest.toml`
- Timeout: 5 seconds per test, terminate after 10 timeouts
- Database modes: `TEST_DB=REFERENCE` (no external deps), `TEST_DB=MONGODB` (requires services)

## Run Commands

**Web:**
```bash
pnpm test:typecheck     # TypeScript type checking
pnpm test:suite         # Vitest unit tests (watch mode)
pnpm test:coverage      # Coverage report
pnpm test:e2e           # Playwright E2E (requires built app on :4173)
pnpm test:e2e:report    # View HTML report
```

**Server (from `server/` directory):**
```bash
TEST_DB=REFERENCE cargo nextest run      # Run all tests with reference DB
TEST_DB=MONGODB cargo nextest run        # Run all tests with MongoDB
cargo nextest run test_name              # Run by substring match
cargo nextest run -p revolt-delta        # Run by crate
cargo nextest list                       # List all tests
```

## Test File Organization

**Web:**
- Location: Tests co-located with source (vitest supports `.test.tsx` alongside components)
- E2E: `/home/pedro/projects/dablo/web/packages/client/e2e/` directory
- Test directory: `/home/pedro/projects/dablo/web/packages/client/test/` (aliased as `@test`)
- Naming: `.spec.ts` for E2E tests (e.g., `it-works.spec.ts`)

**Server:**
- Location: Tests inline in modules using `#[test]` attribute
- Pattern: Functions marked with `#[test]` macro in the same file as implementation
- Example files:
  - `/home/pedro/projects/dablo/server/crates/core/result/src/lib.rs`
  - `/home/pedro/projects/dablo/server/crates/core/parser/src/lib.rs`
  - `/home/pedro/projects/dablo/server/crates/core/files/src/implementation/encryption_impl.rs`

## Test Structure

**Vitest Pattern:**
```typescript
import { expect, test } from "vitest";
import { render } from "@solidjs/testing-library";

test("description", () => {
  // Arrange
  // Act
  // Assert
  expect(value).toBe(expected);
});
```

**Playwright Pattern (E2E):**
```typescript
import { expect, test } from "@playwright/test";

test("shows a working login page", async ({ page }) => {
  await page.goto("");
  await expect(page).toHaveTitle(/Stoat/);

  const login = page.getByRole("button", { name: "Log In" });
  await expect(login).toBeVisible();
  await login.click();

  await expect(page.getByText(/Sign into Stoat/)).toBeVisible();
});
```

Example: `/home/pedro/projects/dablo/web/packages/client/e2e/it-works.spec.ts`

**Rust Test Pattern:**
```rust
#[test]
fn use_macro_to_construct_error() {
    let error = create_error!(LabelMe);
    assert!(matches!(error.error_type, ErrorType::LabelMe));
}
```

Examples: `/home/pedro/projects/dablo/server/crates/core/result/src/lib.rs`

## Mocking

**Web:**
- Framework: Vitest has built-in mocking via `vi` object
- Pattern: Use `@testing-library/jest-dom` for DOM assertions
- Testing-library provides user-centric query methods (`getByRole`, `getByText`, etc.)

**Server:**
- Approach: Tests use real database connections where needed
- `TEST_DB=REFERENCE` mode: Uses compiled-in test data
- `TEST_DB=MONGODB` mode: Connects to actual MongoDB instance
- No specialized mocking framework observed; tests use real dependencies

## Fixtures and Factories

**Web:**
- Test directory: `/home/pedro/projects/dablo/web/packages/client/test/`
- Path alias: `@test` for easy import
- Fixtures likely stored in `test/` directory though specific files not found in exploration

**Server:**
- Test setup embedded in test functions
- Database seeding via MongoDB when `TEST_DB=MONGODB`
- No separate factory files observed; tests construct objects inline

## Coverage

**Web:**
- Reporter: text, json, html (configured in `vitest.config.ts`)
- Run: `pnpm test:coverage`
- Coverage directory: generated in `coverage/` (ignored in git)

**Server:**
- No explicit coverage configuration found in nextest.toml
- Can be run with: `cargo tarpaulin` (standard Rust coverage tool, not configured)

## Test Types

**Unit Tests:**
- Web: Component behavior and state management via Vitest
- Server: Function and module logic via `#[test]` functions
- Scope: Individual functions, small components
- Approach: Test inputs and outputs in isolation

**Integration Tests:**
- Web: Via Vitest with `@testing-library/jest-dom` (DOM interactions)
- Server: Via nextest with MongoDB enabled for database interactions
- Scope: Component + state or module + database interactions
- Approach: Test realistic workflows

**E2E Tests:**
- Framework: Playwright
- Scope: Full user journeys (login, navigation, interactions)
- Approach: UI-driven testing via browser automation
- Example: `/home/pedro/projects/dablo/web/packages/client/e2e/it-works.spec.ts` tests login flow

## Async Testing

**Vitest Pattern:**
```typescript
test("async operation", async () => {
  const result = await asyncFunction();
  expect(result).toBe(expected);
});
```

**Playwright Pattern:**
```typescript
test("async page interaction", async ({ page }) => {
  await page.goto("");
  const button = page.getByRole("button", { name: "Log In" });
  await button.click();
  await expect(page).toHaveTitle(/expected/);
});
```

## Error Testing

**Rust Pattern:**
```rust
#[test]
fn error_construction() {
    let error = create_error!(SpecificError);
    assert!(matches!(error.error_type, ErrorType::SpecificError));
}
```

Tests use Rust's `assert!` and `matches!` macros for validation.

## DevTools Integration

**Vite:**
- `vite-plugin-inspect` for debugging build output
- Solid DevTools integration via `@solid-devtools/transform`
- Config: `/home/pedro/projects/dablo/web/packages/client/vite.config.ts`

**Rust:**
- Clippy for linting: `cargo clippy`
- Formatting check: `cargo fmt --check`
- Applied formatting: `cargo fmt`

## Common Test Patterns

**Vitest with Solid-JS:**
- Global test functions enabled: `globals: true`
- jsdom environment for DOM testing
- Isolated test pooling (forks with `isolate: false`)
- Exclude `solid-js` from optimizer to avoid issues

**Playwright:**
- Chromium + Firefox browsers
- Retry logic on CI (2 retries, 0 locally)
- Serial execution on CI to avoid resource contention
- HTML reporter for failed test analysis
- Base URL from Vite preview server

**Cargo Nextest:**
- Slow test timeout: 5 seconds per test
- Max 10 timeouts before terminating test process
- Supports filtering by test name (substring match)
- Supports filtering by crate with `-p` flag
- List all tests with `cargo nextest list`

---

*Testing analysis: 2026-02-23*
