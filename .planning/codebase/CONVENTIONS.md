# Coding Conventions

**Analysis Date:** 2026-02-23

## Naming Patterns

**Files:**
- TypeScript/SolidJS components: PascalCase (e.g., `SyncWorker.tsx`, `Development.tsx`)
- Rust source files: snake_case (e.g., `server_delete.rs`, `group_remove_member.rs`)
- Service/store files: PascalCase (e.g., `Draft.ts`, `Settings.ts`)
- Route files: snake_case with verb_noun pattern (e.g., `invite_create.rs`, `invite_delete.rs`)

**Functions:**
- TypeScript/SolidJS: camelCase (e.g., `handleEvent`, `initialSync`, `consumeEvent`)
- Rust: snake_case (e.g., `delete`, `create`, `remove`)
- SolidJS component functions: PascalCase (e.g., `function SyncWorker()`)
- Event handlers: prefix with `handle` + PascalCase (e.g., `handleEvent`)

**Variables:**
- TypeScript: camelCase (e.g., `shouldSync`, `client`, `state`)
- Rust: snake_case (e.g., `server`, `member`, `channel_id`)
- React/SolidJS props: camelCase

**Types:**
- TypeScript interfaces/types: PascalCase (e.g., `ProtocolV1`)
- Rust enums: PascalCase (e.g., `ErrorType`)
- TypeScript enum values: PascalCase (e.g., `UserSettingsUpdate`)

## Code Style

**Formatting:**
- Tool: Prettier (web), Rustfmt (server)
- Web config: `/home/pedro/projects/dablo/web/.prettierrc`
  - Tab width: 2 spaces
  - No tabs
  - Plugins: `@pandabox/prettier-plugin`, `prettier-plugin-organize-imports`
  - Import order: organized by `organizeImportsTypeOrder: "first"`
- Desktop config: `/home/pedro/projects/dablo/desktop/.prettierrc`
  - Tab width: 2 spaces
  - Import sorting: `<THIRD_PARTY_MODULES>`, `^electron`, `^\\.\\..`, `^[./]`

**Linting:**
- Tool: ESLint with TypeScript and SolidJS support
- Config: `/home/pedro/projects/dablo/web/eslint.config.mjs`
  - ESLint recommended rules
  - TypeScript ESLint recommended config
  - SolidJS TypeScript config
  - Prettier plugin for formatting
  - Custom rules:
    - `@typescript-eslint/no-unused-vars`: warn on unused variables (ignores underscore-prefixed)
    - `solid/jsx-no-undef`: off
    - `prettier/prettier`: warn

**Rust Linting:**
- Clippy configuration: `/home/pedro/projects/dablo/server/clippy.toml`
- Follows Rust standard conventions

## Import Organization

**Order (TypeScript/SolidJS):**
1. Solid-js core imports (e.g., `import { createEffect, on, onCleanup } from "solid-js"`)
2. Third-party library imports (e.g., `import { ProtocolV1 } from "stoat.js/lib/events/v1"`)
3. PandaCSS/styled-system imports
4. Internal path alias imports (e.g., `import { useClient } from "@revolt/client"`)
5. Relative imports (e.g., `import { useState } from "."`)

**Path Aliases (Web):**
- `@revolt/app` → `components/app`
- `@revolt/auth` → `components/auth`
- `@revolt/client` → `components/client`
- `@revolt/common` → `components/common`
- `@revolt/i18n` → `components/i18n`
- `@revolt/keybinds` → `components/keybinds`
- `@revolt/markdown` → `components/markdown`
- `@revolt/modal` → `components/modal`
- `@revolt/routing` → `components/routing`
- `@revolt/rtc` → `components/rtc`
- `@revolt/state` → `components/state`
- `@revolt/ui` → `components/ui`
- `@test` → `test`
- `styled-system` → `styled-system`

**Rust Imports:**
- Standard library imports first
- External crate imports organized logically
- Internal module imports at the bottom

## Error Handling

**Patterns:**

**TypeScript/Web:**
- Uses try/catch for async operations
- Console logging with `console.info()`, `console.log()`, `console.debug()`
- Example pattern: Functions that call async operations catch errors and log them

**Rust:**
- Uses custom `Result<T, E = Error>` type from `revolt_result` crate
- Custom error types defined in `ErrorType` enum
- Error creation via macros: `create_error!(ErrorType)`, `create_database_error!(operation, collection)`
- Error tracking with `Location::caller()` for source location
- Error conversion via `ToRevoltError` trait for converting external errors
- Integration with Sentry for error reporting (`#[cfg(feature = "sentry")]`)
- File: `server/crates/core/result/src/lib.rs`

**Error Location Tracking:**
```rust
pub struct Error {
    pub error_type: ErrorType,
    pub location: String,  // format!("{}:{}:{}", file!(), line!(), column!())
}
```

## Logging

**Framework:**
- Rust: `log` crate with levels info, debug, error
- Web: `console` object methods (console.info, console.debug, console.log)

**Patterns:**

**Rust:**
- `log::info!("message")` - informational messages
- `log::debug!("message")` - debug-level details
- `log::error!("message")` - error reporting
- Example: `/home/pedro/projects/dablo/server/crates/delta/src/main.rs:40` - `log::info!("database_here {db:?}")`
- Example: `/home/pedro/projects/dablo/server/crates/delta/src/routes/channels/voice_join.rs` - `log::debug!("Created room {}", room.name)`

**Web:**
- `console.info()` - informational messages with bracket notation `[namespace]`
- `console.debug()` - debug details
- Examples:
  - `/home/pedro/projects/dablo/web/packages/client/components/state/stores/Draft.ts`: `console.info("[draft] cleared!")`
  - `/home/pedro/projects/dablo/web/packages/client/components/state/stores/Sync.ts`: `console.info("[sync] merge ${key} at ${ts} with", data)`
  - `/home/pedro/projects/dablo/web/packages/client/components/state/index.tsx`: `console.info("[store.save] Wrote state to disk.")`

## Comments

**When to Comment:**
- Document complex logic or non-obvious algorithm choices
- Document public function intentions and parameters
- Mark TODO/FIXME items with reasoning

**JSDoc/TSDoc:**
- Rust: Doc comments with `///` for public items
- Example from `server/crates/core/result/src/lib.rs`:
  ```rust
  /// Error information
  #[derive(Debug, Clone)]
  pub struct Error { ... }

  /// Possible error types
  #[derive(Debug, Clone)]
  pub enum ErrorType { ... }
  ```

**TODO/FIXME Pattern:**
- Use `// TODO:` for features/improvements
- Use `// FIXME:` for known bugs/incomplete implementations
- Include context about what needs to be done
- Examples:
  - Web: `/home/pedro/projects/dablo/web/packages/client/components/state/stores/Draft.ts` - `// TODO: support storing unsent files in local storage`
  - Rust: `/home/pedro/projects/dablo/server/crates/delta/src/routes/channels/group_remove_member.rs` - `// FIXME: finish impl`

## Function Design

**Size:**
- Keep functions focused on single responsibility
- SolidJS components typically 20-50 lines
- Route handlers in Rust: 20-40 lines with clear database/business logic flow

**Parameters:**
- TypeScript: Use destructuring for props, but use `splitProps` in SolidJS components to avoid reactivity issues
- Rust: Use explicit parameters with type annotations

**Return Values:**
- TypeScript: Return JSX.Element for components, Promise<T> for async functions
- Rust: Return `Result<T>` for fallible operations, explicit types for routes
- Components return `null` when used as managers (e.g., `SyncWorker.tsx`)

## Module Design

**Exports:**

**TypeScript/SolidJS:**
- Barrel files at index.tsx for re-exporting directory contents
- Example: `/home/pedro/projects/dablo/web/packages/client/components/ui/index.tsx`
  ```typescript
  export * from "./components";
  export { LoadTheme } from "./themes";
  ```

**Rust:**
- Modules declared with `pub mod` for public visibility
- Routes collected in `mod.rs` files that group related functionality

**Barrel Files:**
- Web uses barrel files to simplify imports
- Reduces import path complexity for consumers
- Located at `index.tsx` in feature directories

## Indentation and Spacing

- TypeScript/Web: 2 spaces
- Rust: 4 spaces (standard Rust convention)
- No tabs

---

*Convention analysis: 2026-02-23*
