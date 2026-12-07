# docker/

Dablo's own image builds. CI runs them; the compose files pull the result.

- `server.Dockerfile`, `docker-bake.hcl`: the server images (`ghcr.io/kildall/dablo-{api,events,autumn,january,gifbox,crond,pushd,voice-ingress}`). Workflow: `.github/workflows/docker-server.yml`.
- `web.Dockerfile`, `web.Dockerfile.dockerignore`: the web image (`ghcr.io/kildall/dablo-web`). Workflow: `.github/workflows/docker-web.yml`.

## The web image

The build context is the repo root, not `web/`. `web.Dockerfile` is `web/Dockerfile` with two differences:

1. `COPY` sources read from `web/` carry a `web/` prefix.
2. After the `COPY patches/` line it copies `brand/` and runs `node /brand/apply.mjs /build`. This is the brand layer: it renames and rewords a copy of `web/` before the build. See `brand/README.md`.

`tests/brand/dockerfile-drift.bats` fails when `web/Dockerfile` changes without the same change here. After an upstream import, mirror the change.

The ignore file is `web.Dockerfile.dockerignore`, because the context is the repo root.

A web build fails if a brand rule no longer matches upstream. That is intended. To check without a build, run `scripts/dev/pi-brand.sh check`.
