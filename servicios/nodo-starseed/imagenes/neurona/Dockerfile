# Neurona virtual: un Linux pequeño con lo que usan los agentes y los programas de StarSeed.
FROM debian:trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git jq less nano nodejs npm procps python3 python3-pip python3-venv ripgrep unzip zip \
 && rm -rf /var/lib/apt/lists/* /usr/share/doc /usr/share/man /root/.cache
RUN useradd -u 1000 -d /datos -s /bin/bash semilla
ENV LANG=C.UTF-8 PATH=/datos/.local/bin:/usr/local/bin:/usr/bin:/bin NPM_CONFIG_PREFIX=/datos/.local PIP_BREAK_SYSTEM_PACKAGES=1 PIP_USER=1 PYTHONUNBUFFERED=1
# Los nodos virtuales: relé de estaciones y de encuentro, del mismo código abierto que se puede instalar en casa.
COPY estaciones-rele /opt/starseed/estaciones-rele
COPY nodo-encuentro /opt/starseed/nodo-encuentro
RUN for d in estaciones-rele nodo-encuentro; do (cd /opt/starseed/$d && npm install --omit=dev --no-audit --no-fund) || exit 1; done
USER 1000:1000
WORKDIR /datos
CMD ["sleep", "infinity"]
