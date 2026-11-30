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
    SIM_WORKER_HOST=0.0.0.0 \
    SIM_WORKER_PORT=8095 \
    BACKEND_BASE_URL=http://backend:8080

COPY --from=build /opt/venv /opt/venv
COPY --chown=somnisense:somnisense app ./app

USER somnisense
EXPOSE 8095

HEALTHCHECK --interval=10s --timeout=4s --start-period=15s --retries=5 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8095/internal/sim/ready', timeout=3)" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8095"]
