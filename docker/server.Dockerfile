# syntax=docker/dockerfile:1

# ===== Base Stage: Install build tools =====
FROM --platform="${BUILDPLATFORM}" rust:1.92.0-slim-trixie AS chef
USER 0:0
WORKDIR /home/rust/src

ARG TARGETARCH
ARG BUILDPLATFORM
ARG TARGETPLATFORM

# Install OS-level build dependencies
# Install native libssl-dev first (needed for build-platform tools),
# then the target-arch libssl-dev (same for libdav1d-dev, needed by AVIF decoding) for cross-compiling the project
RUN dpkg --add-architecture "${TARGETARCH}" && \
    apt-get update && \
    apt-get install -y \
      make \
      pkg-config \
      libssl-dev \
      libssl-dev:"${TARGETARCH}" \
      libdav1d-dev \
      libdav1d-dev:"${TARGETARCH}"

# Install cross-compilation toolchain if needed
RUN if [ "${BUILDPLATFORM}" != "${TARGETPLATFORM}" ]; then \
      case "${TARGETARCH}" in \
        "amd64") \
          apt-get install -y gcc-x86-64-linux-gnu ;; \
        "arm64") \
          apt-get install -y gcc-aarch64-linux-gnu ;; \
      esac; \
    fi

# Add Rust target for cross-compilation
RUN case "${TARGETARCH}" in \
      "amd64") rustup target add x86_64-unknown-linux-gnu ;; \
      "arm64") rustup target add aarch64-unknown-linux-gnu ;; \
    esac

# Install cargo-chef
RUN cargo install cargo-chef --locked --version 0.1.78

# Set cross-compilation environment
RUN case "${TARGETARCH}" in \
      "amd64") \
        echo 'x86_64-unknown-linux-gnu' > /tmp/build_target && \
        echo 'x86_64-linux-gnu-gcc' > /tmp/linker_name ;; \
      "arm64") \
        echo 'aarch64-unknown-linux-gnu' > /tmp/build_target && \
        echo 'aarch64-linux-gnu-gcc' > /tmp/linker_name ;; \
    esac

# ===== Planner Stage: Generate dependency recipe =====
FROM chef AS planner
COPY . .
RUN cargo chef prepare --recipe-path recipe.json

# ===== Builder Stage: Compile dependencies then application =====
FROM chef AS builder

ARG TARGETARCH
ARG BUILDPLATFORM
ARG TARGETPLATFORM

# Set environment for cross-compilation
ENV PKG_CONFIG_ALLOW_CROSS="1"
ENV PKG_CONFIG_PATH="/usr/lib/pkgconfig:/usr/lib/aarch64-linux-gnu/pkgconfig:/usr/lib/x86_64-linux-gnu/pkgconfig"

# Cook dependencies (cached unless Cargo.toml/Cargo.lock change)
COPY --from=planner /home/rust/src/recipe.json recipe.json
ARG CARGO_BUILD_JOBS

RUN --mount=type=cache,target=/usr/local/cargo/registry,id=cargo-registry-${TARGETARCH} \
    --mount=type=cache,target=/usr/local/cargo/git,id=cargo-git-${TARGETARCH} \
    if [ -z "${CARGO_BUILD_JOBS}" ]; then unset CARGO_BUILD_JOBS; fi && \
    BUILD_TARGET=$(cat /tmp/build_target) && \
    if [ "${BUILDPLATFORM}" != "${TARGETPLATFORM}" ]; then \
      LINKER_NAME=$(cat /tmp/linker_name) && \
      export RUSTFLAGS="-C linker=${LINKER_NAME}"; \
    fi && \
    cargo chef cook --release --recipe-path recipe.json --target "${BUILD_TARGET}"

# Build all binaries
COPY . .
RUN --mount=type=cache,target=/usr/local/cargo/registry,id=cargo-registry-${TARGETARCH} \
    --mount=type=cache,target=/usr/local/cargo/git,id=cargo-git-${TARGETARCH} \
    if [ -z "${CARGO_BUILD_JOBS}" ]; then unset CARGO_BUILD_JOBS; fi && \
    BUILD_TARGET=$(cat /tmp/build_target) && \
    if [ "${BUILDPLATFORM}" != "${TARGETPLATFORM}" ]; then \
      LINKER_NAME=$(cat /tmp/linker_name) && \
      export RUSTFLAGS="-C linker=${LINKER_NAME}"; \
    fi && \
    cargo build --release --locked --target "${BUILD_TARGET}" && \
    # Copy binaries to standard location (--target puts them under target/<triple>/release/)
    mkdir -p target/release && \
    cp target/"${BUILD_TARGET}"/release/revolt-* target/release/

# ===== Runtime Targets =====
FROM debian:13 AS debian

# libdav1d is linked dynamically (image "avif-native" via dav1d-sys). Upstream copies it into autumn and january; dablo's crond also links it through revolt-files, so it gets it too.
FROM debian:13 AS dav1d
RUN apt-get update && \
    apt-get install -y --no-install-recommends libdav1d7 && \
    mkdir -p /runtime-libs && \
    for library in /usr/lib/*-linux-gnu/libdav1d.so.7*; do \
        cp -a --parents "$library" /runtime-libs; \
    done

FROM gcr.io/distroless/cc-debian13:nonroot AS api
LABEL org.opencontainers.image.source=https://github.com/Kildall/dablo
COPY --from=builder /home/rust/src/target/release/revolt-delta ./
COPY --from=debian /usr/bin/uname /usr/bin/uname
EXPOSE 14702
ENV ROCKET_ADDRESS=0.0.0.0
USER nonroot
CMD ["./revolt-delta"]

FROM gcr.io/distroless/cc-debian13:nonroot AS events
LABEL org.opencontainers.image.source=https://github.com/Kildall/dablo
COPY --from=builder /home/rust/src/target/release/revolt-bonfire ./
COPY --from=debian /usr/bin/uname /usr/bin/uname
EXPOSE 14703
USER nonroot
CMD ["./revolt-bonfire"]

FROM gcr.io/distroless/cc-debian13:nonroot AS autumn
LABEL org.opencontainers.image.source=https://github.com/Kildall/dablo
COPY --from=builder /home/rust/src/target/release/revolt-autumn ./
COPY --from=dav1d /runtime-libs/ /
COPY --from=mwader/static-ffmpeg:7.1.1 /ffmpeg /usr/local/bin/
COPY --from=mwader/static-ffmpeg:7.1.1 /ffprobe /usr/local/bin/
COPY --from=debian /usr/bin/uname /usr/bin/uname
EXPOSE 14704
USER nonroot
CMD ["./revolt-autumn"]

FROM gcr.io/distroless/cc-debian13:nonroot AS january
LABEL org.opencontainers.image.source=https://github.com/Kildall/dablo
COPY --from=builder /home/rust/src/target/release/revolt-january ./
COPY --from=dav1d /runtime-libs/ /
COPY --from=mwader/static-ffmpeg:7.1.1 /ffmpeg /usr/local/bin/
COPY --from=mwader/static-ffmpeg:7.1.1 /ffprobe /usr/local/bin/
COPY --from=debian /usr/bin/uname /usr/bin/uname
EXPOSE 14705
USER nonroot
CMD ["./revolt-january"]

FROM gcr.io/distroless/cc-debian13:nonroot AS gifbox
LABEL org.opencontainers.image.source=https://github.com/Kildall/dablo
COPY --from=builder /home/rust/src/target/release/revolt-gifbox ./
EXPOSE 14706
USER nonroot
CMD ["./revolt-gifbox"]

FROM gcr.io/distroless/cc-debian13:nonroot AS crond
LABEL org.opencontainers.image.source=https://github.com/Kildall/dablo
COPY --from=builder /home/rust/src/target/release/revolt-crond ./
COPY --from=dav1d /runtime-libs/ /
COPY --from=debian /usr/bin/uname /usr/bin/uname
USER nonroot
CMD ["./revolt-crond"]

FROM gcr.io/distroless/cc-debian13:nonroot AS pushd
LABEL org.opencontainers.image.source=https://github.com/Kildall/dablo
COPY --from=builder /home/rust/src/target/release/revolt-pushd ./
COPY --from=debian /usr/bin/uname /usr/bin/uname
USER nonroot
CMD ["./revolt-pushd"]

FROM gcr.io/distroless/cc-debian13:nonroot AS voice-ingress
LABEL org.opencontainers.image.source=https://github.com/Kildall/dablo
COPY --from=builder /home/rust/src/target/release/revolt-voice-ingress ./
COPY --from=debian /usr/bin/uname /usr/bin/uname
USER nonroot
CMD ["./revolt-voice-ingress"]
