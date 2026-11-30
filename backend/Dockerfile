# syntax=docker/dockerfile:1

FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /app

COPY mvnw pom.xml ./
COPY .mvn ./.mvn
RUN sed -i 's/\r$//' mvnw && chmod +x mvnw && ./mvnw dependency:go-offline -B

COPY src ./src
RUN ./mvnw package -DskipTests -B && rm -f target/*.jar.original

FROM eclipse-temurin:21-jre-alpine AS runtime
RUN addgroup -S somnisense && adduser -S -G somnisense somnisense
WORKDIR /app

COPY --from=build --chown=somnisense:somnisense /app/target/*.jar /app/app.jar
USER somnisense

EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=5s --start-period=45s --retries=6 \
  CMD wget -qO- http://127.0.0.1:8080/api/v1/health | grep -q '"UP"' || exit 1

ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
