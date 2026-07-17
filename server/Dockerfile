FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

EXPOSE 8000

# Requires DATABASE_URL (and JWT_SECRET) supplied via environment/.env at
# runtime, pointing at the host's existing Postgres instance.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
