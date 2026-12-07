# Dev image for Evolix: Ubuntu 24.04 + Tauri 2 Linux deps + Rust + Node.
# Host Ubuntu 20.04 lacks webkit2gtk-4.1, so we build and run `tauri dev` here
# and show the window on the host X server.
FROM ubuntu:24.04

ARG UID=1000
ARG GID=1000
ARG NODE_MAJOR=22
ENV DEBIAN_FRONTEND=noninteractive \
    RUSTUP_HOME=/opt/rustup \
    CARGO_HOME=/opt/cargo \
    PATH=/opt/cargo/bin:$PATH

RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential pkg-config curl wget file ca-certificates git openssh-client sudo \
      libwebkit2gtk-4.1-dev libxdo-dev libssl-dev \
      libayatana-appindicator3-dev librsvg2-dev \
      fonts-dejavu-core fonts-noto-core dbus-x11 libgl1 \
 && curl -fsSL https://deb.nodesource.com/setup_${NODE_MAJOR}.x | bash - \
 && apt-get install -y --no-install-recommends nodejs \
 && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal \
      --component clippy,rustfmt --default-toolchain stable \
 && chmod -R a+rwX /opt/rustup /opt/cargo

# Match host user so files created in the bind mount keep host ownership.
RUN (getent group ${GID} || groupadd -g ${GID} dev) \
 && (id -u ${UID} >/dev/null 2>&1 && userdel -r $(id -nu ${UID}) || true) \
 && useradd -m -u ${UID} -g ${GID} -s /bin/bash dev \
 && echo 'dev ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/dev \
 && mkdir -p /cache/target /opt/cargo/registry \
 && chown -R ${UID}:${GID} /cache /opt/cargo/registry

USER dev
WORKDIR /work
