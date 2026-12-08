# CarePoint Medical Centre — Hospital Website Demo

A responsive hospital website built with **HTML, CSS, browser JavaScript and Node.js**. The design and service categories are inspired by common hospital website features and publicly listed service areas at Quaid-e-Azam International Hospital (QIH).

> **Important:** CarePoint is an independent educational project. It is not the official website of Quaid-e-Azam International Hospital and is not affiliated with or endorsed by QIH. Service categories are illustrative. Verify actual services, clinicians, contact details, opening hours, patient pathways and approvals before publishing.

## Features

- Responsive landing page and mobile navigation.
- Hospital service and department overview, patient-first information and FAQs.
- Appointment request form with client-side and server-side validation.
- Node.js / Express API at `POST /api/appointments`.
- PostgreSQL persistence when `DATABASE_URL` is configured.
- Redis-backed rate limiting when `REDIS_URL` is configured.
- Security headers, compression, JSON request-size limit, health and readiness endpoints.
- Local demo mode without external services. Demo appointments are stored in process memory and are lost when the server restarts.

## Run locally

Requirements: Node.js 20 or later and npm.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

The form returns an appointment request reference code. It does **not** confirm an appointment. In local demo mode, submissions are stored only in the running process and are not suitable for real patients.

## Production configuration

For persistent appointment requests and shared rate limiting, configure managed PostgreSQL and Redis:

```bash
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE
REDIS_URL=redis://HOST:6379
PG_POOL_MAX=10
# Set only when behind exactly one trusted reverse proxy.
TRUST_PROXY=1
npm start
```

The app creates the `appointments` table at startup. Use managed database/cache services with authentication, private networking, TLS, backups, monitoring and appropriate access controls. Set `PGSSL=true` only when required by your database provider and its TLS configuration.

## About the 10 lakh user target

This repository is a **scalable starting point**, not a tested guarantee of one million users or one million simultaneous visitors. A million registered accounts is very different from a million people active at the same moment.

Before promising a capacity target:

1. Define expected peak concurrent users, requests per second, appointment volume and response-time goals.
2. Serve static assets through a CDN and place a web application firewall/load balancer in front of the application.
3. Run multiple stateless Node.js instances behind the load balancer.
4. Use managed PostgreSQL with connection pooling (for example PgBouncer), backups, monitoring and suitable scaling/read-replica strategy.
5. Use Redis as the shared rate-limit store across application instances.
6. Add structured logs, metrics, alerts, database migrations, recovery procedures and staged load testing (for example with k6).

Only publish a capacity claim after a production-like load test measures the deployed application and its database under realistic traffic. Infrastructure sizing and cost depend on actual traffic patterns and service-level goals.

## Privacy and safety

This is a website and appointment-request prototype, not a clinical records system. The form intentionally avoids diagnoses, prescriptions, medical report uploads and sensitive clinical details. Before handling real patient information, complete a privacy and security review, establish an approved retention policy, restrict staff access, secure backups and verify applicable legal/regulatory requirements. Do not use this demo as an emergency service.

## Project structure

```text
Hospital-Management-System/
├── public/
│   ├── app.js
│   ├── index.html
│   └── styles.css
├── package.json
├── server.js
└── README.md
```

## Reference

The hospital service categories were informed by publicly available QIH pages:

- https://www.qih.com.pk/
- https://www.qih.com.pk/about-us/9-basic-pages/8-services

The website uses its own CarePoint name, layout and copy. It does not reproduce QIH's official identity.
