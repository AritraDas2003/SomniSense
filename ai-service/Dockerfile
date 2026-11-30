# syntax=docker/dockerfile:1

FROM python:3.14-slim-trixie AS build
WORKDIR /build

RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

FROM python:3.14-slim-trixie AS runtime
RUN groupadd --system somnisense && useradd --system --gid somnisense --no-create-home somnisense
WORKDIR /app

ENV PATH="/opt/venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    AI_SERVICE_HOST=0.0.0.0 \
    AI_SERVICE_PORT=8090

COPY --from=build /opt/venv /opt/venv
COPY --chown=somnisense:somnisense app ./app
COPY --chown=somnisense:somnisense artifacts/model_c ./artifacts/model_c

# Fail the build if any frozen Model C v1.0.0 artifact is missing.
RUN for f in feature_schema.json inference.py model_c_pipeline.joblib model_manifest.json model_metadata.json; do \
      test -f "/app/artifacts/model_c/$f" || { echo "Missing frozen Model C artifact: $f" >&2; exit 1; }; \
    done

USER somnisense
EXPOSE 8090

HEALTHCHECK --interval=10s --timeout=4s --start-period=20s --retries=5 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8090/internal/ai/ready', timeout=3)" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8090"]
