# Build the front end
FROM node:22-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Run Flask, which also serves the built front end
FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
COPY --from=frontend /frontend/dist ./frontend/dist
CMD ["sh", "-c", "exec gunicorn flask_app:app --bind 0.0.0.0:${PORT:-8080} --timeout 120"]
