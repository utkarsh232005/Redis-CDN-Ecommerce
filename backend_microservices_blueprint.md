# MediCore HMS Backend Blueprint & Architecture Specification

This document provides a comprehensive blueprint of the backend architecture for the MediCore Hospital Management System (HMS), details how JWT authentication operates across the services, maps the database models, and provides configurations to resolve the docker-compose mismatch.

---

## 1. Architectural Overview

The backend is built as a split **Microservices Architecture** using **Spring Boot 3.x** and **Java 17**, connected to a shared **MySQL database**, orchestrated locally via **Docker Compose**, and discoverable via **Netflix Eureka**.

```mermaid
graph TD
    subgraph Client Tier
        FE[frontend: Port 3000<br>SPA: HTML/CSS/JS]
    end

    subgraph Service Tier
        Core[core-service: Port 8080<br>Eureka Server + Business Logic]
        Appt[appointment-service: Port 8081<br>Eureka Client + Appointments]
    end

    subgraph Data Tier
        DB[(MySQL: Port 3306<br>hospital_db)]
    end

    %% Client Interactions
    FE -->|HTTP: Auth, Patients, Doctors| Core
    FE -->|HTTP: Appointments| Appt

    %% Service Discoverability
    Appt -.->|Registers with| Core

    %% Database Connectivity
    Core -->|JPA/JDBC| DB
    Appt -->|JPA/JDBC| DB
```

### Components

1. **Client Interface (`frontend`)**:
   - A single-page application served via Nginx (port `3000`).
   - Maintains application state and triggers API requests directly to both endpoints.
   - Stores the JSON Web Token (JWT) in local storage and attaches it to request headers.

2. **Core Service (`core-service`)**:
   - **Service Port**: `8080`
   - **Service Discovery**: Runs an embedded **Eureka Server** (`@EnableEurekaServer`).
   - **Responsibilities**:
     - User registration and login validation.
     - Issuance and verification of JWTs.
     - CRUD operations for **Patients** and **Doctors**.
   - **Security Policy**: Spring Security secures all endpoints except `/api/auth/**` and `/eureka/**`.

3. **Appointment Service (`appointment-service`)**:
   - **Service Port**: `8081`
   - **Service Discovery**: Eureka Client (`@EnableDiscoveryClient`) that registers with the server at `http://localhost:8080/eureka/`.
   - **Responsibilities**:
     - CRUD operations for **Appointments**.
   - **Security Policy**: Open REST endpoint (the frontend sends JWT headers, but the service operates without boundary validation).

---

## 2. JWT Authentication & Authorization Flow

Authentication uses stateless JSON Web Tokens signed with an HMAC SHA-256 key.

### Authentication Flow (Login & Token Generation)

```mermaid
sequenceDiagram
    autonumber
    actor User as Client (Frontend)
    participant Auth as AuthController (core-service)
    participant Manager as AuthenticationManager
    participant DB as User Database (MySQL)
    participant Util as JwtUtil

    User->>Auth: POST /api/auth/login {username, password}
    Auth->>Manager: authenticate(UsernamePasswordAuthenticationToken)
    Manager->>DB: Fetch user record (CustomUserDetailsService)
    DB-->>Manager: Return UserEntity (hashed password & role)
    Manager-->>Auth: Authentication Successful
    Auth->>Util: generateToken(userDetails)
    Note over Util: Creates Claims (sub: username, role: userRole)<br>Signs with secret key
    Util-->>Auth: JWT String (Header.Payload.Signature)
    Auth-->>User: HTTP 200 {token, username, role}
    Note over User: Saves token to localStorage
```

### Authorization Flow (Accessing Protected Endpoints)

Every request to a protected endpoint in `core-service` (such as `GET /api/patients`) undergoes token validation:

```mermaid
sequenceDiagram
    autonumber
    actor User as Client (Frontend)
    participant Filter as JwtFilter (core-service)
    participant Util as JwtUtil
    participant Context as SecurityContextHolder
    participant Endpoint as PatientsController

    User->>Filter: GET /api/patients [Authorization: Bearer <token>]
    Note over Filter: Extract token from header
    Filter->>Util: extractUsername(token)
    Util-->>Filter: Username (e.g. admin)
    Filter->>Util: validateToken(token, userDetails)
    Note over Util: Checks signature & checks expiration
    Util-->>Filter: Token Valid (true)
    Filter->>Context: Set Authentication object
    Filter->>Endpoint: Proceed with FilterChain
    Endpoint-->>User: HTTP 200 [List of Patients]
```

### Key Security Classes

* **`JwtUtil.java`**: Handles token construction, signing, and parsing.
  - **Secret Key**: Defined via `jwt.secret` (environment variable or fallback).
  - **Payload Claims**:
    - `sub`: Username.
    - `role`: Prefixed with `ROLE_` (e.g., `ROLE_ADMIN`).
  - **Signature Algorithm**: HMAC SHA-256 (`SignatureAlgorithm.HS256`).
* **`JwtFilter.java`**: Extends `OncePerRequestFilter`. Intercepts incoming requests, extracts the `Authorization: Bearer <token>` header, parses out the claims, validates the signature/expiration, and loads user context into Spring's security context.
* **`SecurityConfig.java`**: Disables CSRF (stateless context), configures CORS to accept all origins, opens the authentication paths (`/api/auth/**`), and secures all other endpoints under `/api/**`.

---

## 3. Database Schema & Data Models

Both microservices leverage Hibernate to auto-create and update schemas on startup inside the `hospital_db` database.

### 1. `users` Table (Managed by `core-service`)
*Used to store authentication credentials and authorization roles.*

| Column | Data Type | Key / Constraint | Description |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | Primary Key, Auto-Increment | Internal user ID |
| `username` | `VARCHAR(255)` | Unique, Not Null | Account username |
| `password` | `VARCHAR(255)` | Not Null | BCrypt-encoded password hash |
| `role` | `VARCHAR(255)` | | User role (e.g. `ROLE_ADMIN`) |

### 2. `patients` Table (Managed by `core-service`)
*Maintains clinical records of patients admitted to the hospital.*

| Column | Data Type | Key / Constraint | Description |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | Primary Key | Patient ID (provided by client/reception) |
| `name` | `VARCHAR(255)` | | Full Name |
| `age` | `INTEGER` | | Patient's age |
| `ward` | `VARCHAR(255)` | | Ward name (Cardiology, ICU, General, etc.) |
| `diagnosis` | `VARCHAR(1024)` | | Clinical diagnosis summary |
| `status` | `VARCHAR(255)` | | Status pill (`ADMITTED`, `CRITICAL`, `SURGERY`, `DISCHARGED`) |
| `doctor` | `VARCHAR(255)` | | Attending doctor's name |
| `admission_date` | `VARCHAR(255)` | | Date of admission (YYYY-MM-DD) |

### 3. `doctors` Table (Managed by `core-service`)
*Stores hospital staff details and department information.*

| Column | Data Type | Key / Constraint | Description |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | Primary Key | Doctor ID |
| `name` | `VARCHAR(255)` | | Full Name |
| `specialization` | `VARCHAR(255)` | | Medical specialty / department |
| `phone` | `VARCHAR(255)` | | Contact number |
| `email` | `VARCHAR(255)` | | Email address |
| `patients_count` | `INTEGER` | | Count of active patients assigned |
| `availability` | `VARCHAR(255)` | | Schedule details (e.g. "Mon-Fri") |

### 4. `appointments` Table (Managed by `appointment-service`)
*Schedules outpatient consultations and links patient names to doctors.*

| Column | Data Type | Key / Constraint | Description |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | Primary Key | Appointment Reference ID |
| `patient_name` | `VARCHAR(255)` | | Patient's full name |
| `doctor_name` | `VARCHAR(255)` | | Assigned doctor's name |
| `department` | `VARCHAR(255)` | | Clinic department |
| `date` | `VARCHAR(255)` | | Appointment date (YYYY-MM-DD) |
| `time` | `VARCHAR(255)` | | Appointment time (HH:MM) |
| `status` | `VARCHAR(255)` | | Status (`SCHEDULED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`) |

---

## 4. REST API Endpoint Catalog

### Authentication Endpoints (`core-service`)
* **`POST /api/auth/register`**: Registers a new user. Default role is assigned as `ROLE_ADMIN` (for easy demo bootstrapping).
* **`POST /api/auth/login`**: Authenticates user credentials. Returns a JSON payload containing the JWT token, username, and role.

### Patient Endpoints (`core-service`)
*Requires `Authorization: Bearer <token>` header*
* **`GET /api/patients`**: Retrieve list of all patient records.
* **`GET /api/patients/{id}`**: Get specific patient detail by ID.
* **`POST /api/patients`**: Create a new patient record.
* **`PUT /api/patients/{id}`**: Update an existing patient record.
* **`DELETE /api/patients/{id}`**: Delete a patient record.

### Doctor Endpoints (`core-service`)
*Requires `Authorization: Bearer <token>` header*
* **`GET /api/doctors`**: Retrieve list of all doctor records.
* **`GET /api/doctors/{id}`**: Get specific doctor detail.
* **`POST /api/doctors`**: Create a new doctor record.
* **`PUT /api/doctors/{id}`**: Update an existing doctor record.
* **`DELETE /api/doctors/{id}`**: Delete a doctor record.

### Appointment Endpoints (`appointment-service`)
* **`GET /api/appointments`**: Retrieve all appointments.
* **`GET /api/appointments/{id}`**: Get specific appointment.
* **`POST /api/appointments`**: Create a new appointment.
* **`PUT /api/appointments/{id}`**: Update an existing appointment.
* **`DELETE /api/appointments/{id}`**: Delete an appointment.

---

## 5. Resolving the Docker Compose Build Failure

The build failure:
```bash
unable to prepare context: path "/Users/utkarshpatrikar/Code Files/HMS-Hospital-Management-System-/backend" not found
```
occurs because the current `docker-compose.yml` attempts to build from a `./backend` folder, which was split into separate microservices (`core-service` and `appointment-service`).

To fix the deployment, replace the root [docker-compose.yml](file:///Users/utkarshpatrikar/Code%20Files/HMS-Hospital-Management-System-/docker-compose.yml) with the following updated orchestration setup.

### Updated `docker-compose.yml`

```yaml
services:
  db:
    image: mysql:8.0
    restart: unless-stopped
    environment:
      MYSQL_ROOT_PASSWORD: "2005"
      MYSQL_DATABASE: "hospital_db"
    volumes:
      - db_data:/var/lib/mysql
    ports:
      - "3306:3306"
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost", "-u", "root", "-p2005"]
      timeout: 20s
      retries: 10

  core-service:
    build: ./core-service
    ports:
      - "8080:8080"
    environment:
      SPRING_DATASOURCE_URL: "jdbc:mysql://db:3306/hospital_db?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC"
      SPRING_DATASOURCE_USERNAME: "root"
      SPRING_DATASOURCE_PASSWORD: "2005"
      SPRING_JPA_HIBERNATE_DDL_AUTO: "update"
      JWT_SECRET: "mySecureAndVeryLongSecretKeyForHMCSignatures1234567890!"
      JWT_EXPIRATION: "86400000"
    depends_on:
      db:
        condition: service_healthy

  appointment-service:
    build: ./appointment-service
    ports:
      - "8081:8081"
    environment:
      SPRING_DATASOURCE_URL: "jdbc:mysql://db:3306/hospital_db?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC"
      SPRING_DATASOURCE_USERNAME: "root"
      SPRING_DATASOURCE_PASSWORD: "2005"
      SPRING_JPA_HIBERNATE_DDL_AUTO: "update"
      EUREKA_SERVER_HOSTPORT: "core-service:8080"
    depends_on:
      db:
        condition: service_healthy
      core-service:
        condition: service_started

  frontend:
    build: ./frontend
    ports:
      - "3000:80"
    depends_on:
      - core-service
      - appointment-service

volumes:
  db_data:
```

### Steps to Run Successfully
1. Save the updated `docker-compose.yml` to the root workspace.
2. In the terminal, run:
   ```bash
   docker compose up --build
   ```
3. The services will startup in sequence: database healthcheck -> core-service initialization (starts port 8080 & Eureka server) -> appointment-service initialization (starts port 8081 & registers to core) -> frontend dashboard.
4. Visit `http://localhost:3000` to interact with the system.
