# 🕵️ Anonymous Opinion

A real-time opinion-sharing platform where employees can share workplace stories without attaching a public profile. Posts are queued for AI moderation before publishing, and all new posts and replies appear instantly via WebSockets.

---

## ✨ Features

- 🔒 **Publicly anonymous** — no accounts or public profiles. Submission rate limits use a temporary identifier derived from the client IP address. Groq receives submission text for moderation, including text that is never published.
- ⚡ **Real-time feed** — new posts appear instantly via WebSocket (Django Channels)
- 💬 **Real-time replies** — comments on each post broadcast live to all viewers
- 🤖 **AI content moderation** — Groq LLM checks every post for hate, threats, spam, and personal info before publishing
- 📊 **Sentiment analysis** — each post is labelled Positive / Mixed / Negative on the frontend
- 📜 **Terms agreement** — users must accept terms before posting

---

## 🏗️ Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, react-use-websocket, Bootstrap, SweetAlert2 |
| Backend | Django 5, Django REST Framework |
| Real-time | Django Channels 4, Daphne, Redis |
| AI Moderation | Groq SDK (`openai/gpt-oss-20b`) |
| Database | SQLite (dev) / PostgreSQL (prod) |

---

## 📁 Project Structure

```
Anonymous-opinion/
├── backend/                  # Django project
│   ├── api/                  # Posts & Comments app
│   │   ├── models.py         # Post, Comment models
│   │   ├── serializer.py     # DRF serializers
│   │   ├── views.py          # REST API views
│   │   ├── consumers.py      # WebSocket consumers
│   │   ├── signals.py        # Broadcast signals (post/comment save)
│   │   └── urls.py           # API URL patterns
│   ├── genai/                # AI moderation app
│   │   ├── helpers.py        # Groq API call & system prompt
│   │   ├── views.py          # Content-check endpoint
│   │   └── urls.py
│   ├── core/                 # Django project settings
│   │   ├── settings.py
│   │   ├── asgi.py           # ASGI entry point (Channels)
│   │   └── routing.py        # WebSocket URL routing
│   ├── .env                  # 🔒 Secret keys (never commit)
│   ├── .env.example          # ✅ Safe template to copy
│   └── requirements.txt
│
└── frontend/                 # React app
    └── src/
        ├── components/
        │   ├── Post/
        │   │   ├── AllPosts.jsx      # Live post feed (WS homepage)
        │   │   ├── Posts.jsx         # Single post wrapper + sentiment
        │   │   ├── PostCard.jsx      # Post card shell
        │   │   ├── PostCardBody.jsx  # Post content + timestamp
        │   │   ├── PostCardReply.jsx # Real-time replies (WS per-post)
        │   │   └── CreatePost.jsx    # Create post form + AI check
        │   ├── NavBar/               # Navigation bar
        │   ├── Agreement/            # Terms modal
        │   └── AboutUs/              # About page
        └── api/axios.js              # Axios base config
```

---

## 🚀 Getting Started

### Prerequisites

- Python 3.11+
- Node.js 18+
- Access to the configured Redis server

### 1. Clone the Repository

```bash
git clone https://github.com/your-username/Annynomous-opinion.git
cd Annynomous-opinion
```

### 2. Backend Setup

```bash
cd backend

# Create and activate a virtual environment
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Configure environment variables
cp .env.example .env
# Add a Groq API key to .env to enable posting and replies

# Run migrations
python manage.py migrate

# Start the development server
daphne -b 127.0.0.1 -p 8000 core.asgi:application
```

> The backend runs at **http://127.0.0.1:8000**

### 3. Frontend Setup

```bash
cd frontend
npm ci
npm start
```

> The frontend runs at **http://localhost:3000**

### 4. Start the moderation worker

In a separate terminal, activate the backend virtual environment and run:

```bash
cd backend
python manage.py run_post_worker
```

Submitting a post returns immediately. The form shows that the review is pending, then displays the approval, rejection, or failure. Approved posts appear on the public wall.

### Redis and database settings

The local backend defaults to SQLite and uses the Redis host configured in `backend/.env.example`. If your provider supplies a connection URL with a different port, TLS, or credentials, set `REDIS_URL` in `backend/.env` to that URL. Use `redis://127.0.0.1:6379/0` for a local Redis instance, or set `REDIS_URL=` to use an in-memory channel layer for WebSocket-only development. The moderation queue requires Redis.

To use PostgreSQL, set `DATABASE_URL` to your provider's connection URL. Include any TLS options supplied by the provider. The individual `POSTGRES_*` settings are also supported when `DATABASE_URL` is unset.

### Production deployment

Serve the React build and Django from the same public HTTPS origin. Route `/api/`, `/genai/`, and `/ws/` to Daphne, forwarding WebSocket upgrade headers and preserving the public host. Serve the React build for other frontend routes. React's development server proxies these same API and WebSocket paths to local Daphne.

Set `DJANGO_DEBUG=0`, set a unique `DJANGO_SECRET_KEY`, and list the public hostname in `DJANGO_ALLOWED_HOSTS`. CORS is closed by default. Set `DJANGO_CORS_ALLOWED_ORIGINS` and `DJANGO_CSRF_TRUSTED_ORIGINS` only if you need trusted cross-origin access. If an isolated TLS-terminating proxy overwrites the relevant forwarding headers, set `DJANGO_TRUST_PROXY_HTTPS=1` and set `DJANGO_NUM_PROXIES` to the number of trusted proxies so submission throttling can identify clients accurately. Rotate any credentials previously used from the old settings before deployment.

Provision PostgreSQL for production and set the same `DATABASE_URL` in the Django web service and moderation worker. Keep the URL in server-side environment variables. Run migrations against that database. Configure the same Redis service for both processes using `REDIS_URL`.

---

## 🌐 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/posts/` | List up to 20 posts, with a cursor in `next` |
| `POST` | `/api/posts/` | Queue a post for moderation and return a submission ID |
| `GET` | `/api/posts/submissions/<uuid>/` | Check the moderation result |
| `GET` | `/api/comments/<id>/` | Get comments for a post |
| `POST` | `/api/comments/add/` | Moderate and add a comment or one-level reply |
| `POST` | `/genai/post/checker/` | AI content moderation check |

## 🔌 WebSocket Endpoints

| URL | Consumer | Purpose |
|-----|----------|---------|
| `ws/homepage/` | `HomeConsumer` | Broadcasts new posts to all clients |
| `ws/post/<post_id>/` | `PostDetailConsumer` | Broadcasts new replies to a specific post |

---

## 🔑 Environment Variables

Copy `backend/.env.example` to `backend/.env` and fill in the values:

```env
DJANGO_DEBUG=1
REDIS_URL=redis://127.0.0.1:6379/0
GROQ_API_KEY=
```

> **🔴 Important:** Never commit your `.env` file. It is listed in `.gitignore`.  
> If you accidentally committed it, rotate your API key immediately at [console.groq.com](https://console.groq.com).

---

## 🤖 AI Content Moderation

The moderation worker checks posts before publishing them. Readers can report an opinion or comment from the public wall. Staff review Content Reports in Django admin and can remove the linked content. The comment write endpoint checks comments and replies before saving them. The preview endpoint is also available at `/genai/post/checker/`. The Groq LLM (`openai/gpt-oss-20b`) evaluates it against these rules:

| Rule | Description |
|------|-------------|
| 🔒 Personal Info | Rejects real names, addresses, phone/email, social handles |
| 🚫 Hate / Abuse | Rejects attacks on any group or person |
| ⚖️ Illegal Content | Rejects CSAM, piracy, threats, drug/weapon deals |
| 📢 Spam | Rejects repetitive, bot, or gibberish text |
| ⚠️ Threats | Rejects any threat of violence |

The API returns `{"accepted": 1/0, "sentiment": "positive"/"mixed"/"negative"}`.

---

## ⚡ How Real-Time Works

```
User submits post/reply
       │
       ▼
REST API saves to DB → Django signal fires
       │
       ▼
channel_layer.group_send(...)
       │
       ▼
WebSocket Consumer broadcasts to group
       │
       ▼
All connected React clients receive message → state updated instantly
```

---

## 📄 License

MIT — free to use, modify, and distribute.
