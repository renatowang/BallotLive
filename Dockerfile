# Etapa 1: Compilação (Java 17 JDK)
FROM eclipse-temurin:17-jdk-alpine AS builder
WORKDIR /build
COPY server/VotingServer.java server/VotingServer.java
RUN javac -encoding UTF-8 -d server/out server/VotingServer.java

# Etapa 2: Runtime enxuto (Java 17 JRE)
FROM eclipse-temurin:17-jre-alpine
WORKDIR /app

# Cria usuário sem privilégios de root e pasta de dados persistentes
RUN addgroup -S ballot && adduser -S ballot -G ballot \
    && mkdir -p /app/data \
    && chown -R ballot:ballot /app

COPY --from=builder --chown=ballot:ballot /build/server/out ./server/out
COPY --chown=ballot:ballot public ./public

ENV PORT=8080
ENV DATA_DIR=/app/data

EXPOSE 8080
VOLUME ["/app/data"]

USER ballot

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" || exit 1

CMD ["java", "-cp", "server/out", "VotingServer"]
