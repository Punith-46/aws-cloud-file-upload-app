# AWS Cloud File Upload App

A complete frontend + backend file upload project built for a simple AWS-style upload workflow.

## Features
- Modern cloud upload dashboard UI
- Drag-and-drop file upload experience
- Presigned AWS S3 upload endpoint support
- Local fallback upload mode for demo/testing

## Run locally

### 1. Install Python dependencies

```bash
pip install -r requirements.txt
```

### 2. Configure environment

Copy `.env.example` to `.env` and add your AWS values:

```bash
copy .env.example .env
```

### 3. Start the backend

```bash
python server.py
```

### 4. Open the app

Visit:

```text
http://localhost:8000/index1.html
```

## Notes
- The backend runs on port `3000`.
- The static page is served on port `8000` using Python's built-in HTTP server.
- If AWS credentials are not configured yet, the app will still run in a local demo mode.
