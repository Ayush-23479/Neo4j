FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
# Apply Debian security fixes that are newer than the base image (Trivy fails on fixable HIGHs).
RUN apt-get update \
 && apt-get upgrade -y --no-install-recommends \
 && rm -rf /var/lib/apt/lists/*
RUN useradd --create-home --uid 10001 appuser
WORKDIR /app
COPY pyproject.toml ./
COPY app ./app
RUN mkdir -p /app/data && chown appuser /app/data
RUN pip install --no-cache-dir --upgrade pip "setuptools>=78.1.1" && pip install --no-cache-dir .
USER appuser
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
