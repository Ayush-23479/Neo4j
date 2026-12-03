FROM python:3.15-slim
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
# pip is not needed at runtime. Removing it keeps the image small and drops pip's vendored
# packages (its SBOM lists setuptools 70.3.0 for pkg_resources, which Trivy flags).
RUN pip install --no-cache-dir . && pip uninstall -y pip
USER appuser
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
