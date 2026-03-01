# Deployment Guide

## Local Development

### Prerequisites
- Node.js 20+ (LTS)
- npm 10+

### Setup

```bash
# Install dependencies
npm install

# Copy and configure environment
cp .env.example .env
# Edit .env with your settings

# Seed sample data
npm run seed

# Start in development mode (with hot-reload)
npm run dev
```

### Building for Production

```bash
# Compile TypeScript
npm run build

# Start production server
NODE_ENV=production node dist/index.js
```

---

## Docker Deployment

### Build & Run

```bash
# Build the Docker image
docker build -t dataflow-mcp-server .

# Run with Docker Compose
docker-compose up -d

# Check status
docker-compose ps
docker-compose logs -f

# Stop
docker-compose down
```

### Environment Variables

Pass environment variables via Docker Compose or `docker run`:

```bash
docker run -d \
  -p 3000:3000 \
  -e NODE_ENV=production \
  -e API_KEYS=your_admin_key,your_support_key \
  -e ROLE_MAPPINGS=your_admin_key:admin,your_support_key:support \
  -v ./data:/app/data \
  -v ./logs:/app/logs \
  dataflow-mcp-server
```

---

## Production Checklist

### Security

- [ ] Generate strong API keys: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- [ ] Enable TLS (`TLS_ENABLED=true`) and provide valid certificates
- [ ] Set `NODE_ENV=production`
- [ ] Review rate limit settings for expected traffic
- [ ] Store API keys in a secrets manager (not in .env files on disk)
- [ ] Restrict health endpoint access if on a public network

### Performance

- [ ] Set `CACHE_TTL_SECONDS` based on data freshness requirements
- [ ] Set `CACHE_MAX_ENTRIES` based on available memory
- [ ] Configure rate limits: `RATE_LIMIT_MAX_REQUESTS` and `RATE_LIMIT_WINDOW_MS`
- [ ] Monitor cache hit rates via `/metrics`

### Monitoring

- [ ] Set up health check polling on `/health` endpoint
- [ ] Configure alerts for unhealthy status
- [ ] Set up log aggregation for `logs/` directory
- [ ] Monitor metrics via `/metrics` or `/dashboard`
- [ ] Set up audit log review process

### Backup

- [ ] Schedule regular backups of `data/dataflow.db`
- [ ] Archive audit logs periodically
- [ ] Test restore procedure

---

## TLS/SSL Setup

### Self-Signed Certificates (Development)

```bash
mkdir -p certs
openssl req -x509 -newkey rsa:4096 -keyout certs/server.key -out certs/server.crt \
  -days 365 -nodes -subj "/CN=localhost"
```

### Using Let's Encrypt (Production)

Place your cert and key files:
```
certs/server.crt  # Full chain certificate
certs/server.key  # Private key
```

Set in `.env`:
```
TLS_ENABLED=true
TLS_CERT_PATH=./certs/server.crt
TLS_KEY_PATH=./certs/server.key
```

---

## Kubernetes Deployment

Example deployment YAML:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: dataflow-mcp-server
spec:
  replicas: 1
  selector:
    matchLabels:
      app: dataflow-mcp-server
  template:
    metadata:
      labels:
        app: dataflow-mcp-server
    spec:
      containers:
      - name: mcp-server
        image: dataflow-mcp-server:latest
        ports:
        - containerPort: 3000
        env:
        - name: NODE_ENV
          value: "production"
        - name: API_KEYS
          valueFrom:
            secretKeyRef:
              name: mcp-secrets
              key: api-keys
        livenessProbe:
          httpGet:
            path: /health/live
            port: 3000
          initialDelaySeconds: 10
          periodSeconds: 30
        readinessProbe:
          httpGet:
            path: /health/ready
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 10
        resources:
          requests:
            cpu: 250m
            memory: 128Mi
          limits:
            cpu: "1"
            memory: 512Mi
        volumeMounts:
        - name: data
          mountPath: /app/data
      volumes:
      - name: data
        persistentVolumeClaim:
          claimName: mcp-data-pvc
```

---

## Disaster Recovery

### Database Backup

```bash
# Backup (while server is running - SQLite WAL is safe for this)
cp data/dataflow.db backups/dataflow-$(date +%Y%m%d-%H%M%S).db

# Automated backup script
0 */6 * * * cp /app/data/dataflow.db /backups/dataflow-$(date +\%Y\%m\%d-\%H\%M\%S).db
```

### Restore

```bash
# Stop the server
docker-compose down

# Replace database
cp backups/dataflow-YYYYMMDD-HHMMSS.db data/dataflow.db

# Restart
docker-compose up -d
```

### Log Rotation

Configure logrotate or use Docker's built-in log rotation:

```yaml
# In docker-compose.yml
logging:
  driver: json-file
  options:
    max-size: "10m"
    max-file: "3"
```
