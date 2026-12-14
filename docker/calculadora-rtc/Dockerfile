# Calculadora oficial da Receita (regime regular), como serviço separado do eFis.
# Fonte: https://github.com/ReceitaFederal/calculadora-rtc-regime-regular
# A primeira imagem baixa o Maven e gera o banco SQLite. Não embute certificado nem dado de cliente.
FROM eclipse-temurin:25-jdk-noble

RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates curl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /calculadora

ARG REPO=https://github.com/ReceitaFederal/calculadora-rtc-regime-regular.git
RUN git clone --depth 1 "${REPO}" .

RUN chmod +x mvnw \
  && mkdir -p ./calculadora/db \
  && ./mvnw flyway:migrate -Dflyway.configFiles=./flyway/flyway-pro.conf --batch-mode --errors \
  && ./mvnw -DskipTests package

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=5 \
  CMD curl -s -o /dev/null --max-time 5 http://127.0.0.1:8080/api/calculadora || exit 1

CMD ["java", "-Dspring.profiles.active=offline", "-jar", "target/api-regime-geral.jar"]
