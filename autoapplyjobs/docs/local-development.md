# Local Development

## Frontend

URL:

```text
http://localhost:3000
```

Commands:

```bash
cd autoapplyjobs/frontend
npm install
npm run dev
```

## Backend

URL:

```text
http://localhost:8081
```

Commands:

```bash
cd autoapplyjobs/backend
npm install
npm run dev
```

## Ports

If port `3000` or `8081` is already in use, check the existing process before starting duplicate development servers.

Useful checks:

```bash
lsof -nP -iTCP:3000 -sTCP:LISTEN
lsof -nP -iTCP:8081 -sTCP:LISTEN
```

