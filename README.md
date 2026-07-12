# Distributed Job Scheduler

This is a production-inspired distributed job scheduling platform capable of reliably executing asynchronous background jobs across multiple workers. It demonstrates backend engineering, database design, concurrency, reliability, and full-stack implementation.

---

## 1. Setup Instructions

### Prerequisites
- Node.js (v18+)
- npm

### Installation
1. Clone the repository and navigate into the root directory:
   ```bash
   git clone <repository_url>
   cd codity
   ```
2. Install root dependencies:
   ```bash
   npm install
   ```
3. Install dashboard dependencies:
   ```bash
   cd dashboard
   npm install
   cd ..
   ```

### Database Setup
We use SQLite in WAL mode. To initialize the database schemas for both development and testing:
```bash
npx prisma db push
```
*(Note: With Prisma 7, the `DATABASE_URL` is parsed dynamically through `prisma.config.ts` and `src/shared/db.ts` using `@prisma/adapter-better-sqlite3`)*

### Running the Application
Open two terminal instances in the root of the project:

**Terminal 1 (Backend API & Worker):**
```bash
npm run dev:server
```
*API will run on http://localhost:3000*

**Terminal 2 (Frontend Dashboard):**
```bash
npm run dev:dashboard
```
*Dashboard will run on http://localhost:5173*

---

## 2. Architecture Diagram

The system operates on a monolithic-style node setup utilizing SQLite in WAL (Write-Ahead Logging) mode to safely handle distributed concurrent worker claims.

```mermaid
graph TD
    UI[Frontend Dashboard (React/Vite)] -->|HTTP REST & SSE| API[API Server (Express)]
    Worker[Worker Pool / Runner] -->|Polls Queue| API
    Worker -->|Sends Heartbeats| API
    
    subgraph Backend Core
        API --> DB[(SQLite + WAL)]
        Cron[Cron Scheduler] -->|Spawns Cron Jobs| DB
        Heartbeat[Heartbeat Monitor] -->|Recovers Stale Jobs| DB
    end
```

---

## 3. ER Diagram

The database structure relies on organizations owning projects, and projects owning job queues.

```mermaid
erDiagram
    ORGANIZATION ||--o{ PROJECT : contains
    PROJECT ||--o{ QUEUE : manages
    QUEUE ||--o{ JOB : holds
    QUEUE ||--o{ WORKER : assigns
    QUEUE ||--o{ SCHEDULEDJOB : schedules

    JOB {
        String id PK
        String name
        String status "Queued, Running, Completed, Failed, Retrying"
        Int priority
        Int retries
        String workerId FK
    }

    QUEUE {
        String id PK
        String name
        Int concurrency
    }

    WORKER {
        String id PK
        String status "Idle, Busy, Offline"
        DateTime lastHeartbeat
    }
```

---

## 4. API Documentation

The REST API exposes the full lifecycle of the job scheduling platform.

### Job Management
- `POST /api/v1/projects/:projectId/queues/:queueId/jobs` - Create a new immediate or delayed job.
- `GET /api/v1/projects/:projectId/queues/:queueId/jobs/:jobId` - Fetch job status.
- `POST /api/v1/projects/:projectId/queues/:queueId/jobs/batch` - Create multiple jobs in a single atomic transaction.

### Worker & Claiming
- `POST /api/v1/workers/:workerId/claim` - Atomically claim the next highest-priority job from a specific queue.
- `POST /api/v1/workers/:workerId/heartbeat` - Register worker liveness.
- `POST /api/v1/workers/:workerId/jobs/:jobId/complete` - Mark a job as completed.
- `POST /api/v1/workers/:workerId/jobs/:jobId/fail` - Mark a job as failed (triggers retry policy or moves to Dead Letter Queue).

### Monitoring
- `GET /api/v1/metrics` - Fetch throughput, queue depths, and worker statuses.
- `GET /api/v1/sse/queues/:queueId` - Server-Sent Events stream for real-time job state changes in a queue.

---

## 5. Design Decisions & Trade-offs

### 1. Database Choice & Concurrency
**Decision:** Used **SQLite** with **WAL (Write-Ahead Logging)** mode via `better-sqlite3`.
**Trade-off:** Distributed job schedulers traditionally require Redis or PostgreSQL to manage highly concurrent locks (e.g., `SELECT FOR UPDATE SKIP LOCKED`). However, using SQLite in WAL mode allows concurrent reads and atomic writes on a single node without complex infrastructure overhead. Atomic job claiming is handled via Prisma raw SQL updates returning the claimed row, avoiding race conditions entirely.

### 2. Job Polling vs. Push Events
**Decision:** Workers poll the API via `POST /claim` rather than keeping persistent WebSockets.
**Trade-off:** Polling adds slight latency to job execution compared to active pushes, but it vastly simplifies the system. If a worker disconnects, we don't have to manage socket drops. The API acts as a stateless coordinator.

### 3. Graceful Recovery & Heartbeats
**Decision:** A background `HeartbeatMonitor` interval runs on the server.
**Trade-off:** Workers must ping the API periodically. If a worker abruptly crashes, the heartbeat monitor detects stale workers (missed heartbeats), releases their assigned jobs back into the `Queued` state, and marks the worker as Offline. This guarantees no job is lost to zombie processes.

### 4. Prisma 7 Modernization
**Decision:** Upgraded strictly to Prisma 7 paradigms.
**Trade-off:** Dropped standard string connection URLs from `schema.prisma` to fully support modern Driver Adapters (`@prisma/adapter-better-sqlite3`). This enables significantly faster in-memory/in-process bridging.

---

## 6. Automated Tests

We utilize **Vitest** for testing critical functionality. Tests run against a separate database (`test.db`).

### Running the Tests
```bash
npm run test
```

### Coverage
- **Atomic Claiming Integration:** Ensures that even with high concurrency, multiple workers cannot claim the exact same job ID.
- **Retry Policies Unit Tests:** Validates exponential backoff logic, verifying that failed jobs correctly increment retry counters and correctly compute delay timeouts before their next execution attempt.
