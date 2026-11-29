# 🇮🇳 LegalSetu – India’s AI-Powered Multilingual Legal Assistant 🤖📚⚖️

This version packages the [original LegalSetu application](https://github.com/Immortal-CyberGuy/legalsetu/commit/fbe931b) from 29 July 2025. The submission work adds Docker packaging, startup without credentials and configurable providers.

See the [Round 2 submission checklist](SUBMISSION_CHECKLIST.md) for the verified checks, remaining voice-demo work and required deliverables.

## Run with Docker

From the repository root, run:

```sh
docker compose up --build
```

Open **http://localhost:3080** for LegalSetu. The React interface and Express API run in one container. The first build downloads the Node image, locked npm packages and the Poppler PDF utilities. No `.env`, account or cloud credentials are required to start the app and open the landing page. Sign-in and provider-backed tools require the settings below. `GET /health` reports server liveness and which integrations have configuration. It does not contact external providers.

To stop the app, run `docker compose down`. The named `uploads` volume keeps newly generated files across restarts.

### Optional environment configuration

Copy the root `.env.example` to `.env` beside `docker-compose.yml` and fill in only the integrations you use. On Windows PowerShell, use `Copy-Item .env.example .env`. For a native API run from `server/`, use `server/.env.example` there. The example files intentionally leave credential values blank.

| Settings | Used for |
| --- | --- |
| `APP_PORT`, `PORT`, `NODE_ENV` | Host port (default 3080), container listener (default 4000) and server environment (production by default in Compose). |
| `VITE_API_URL` | Optional API origin for separate frontend hosting. Leave empty for the same-origin Docker app. |
| `VITE_FIREBASE_API`, `VITE_FIREBASE_AUTH`, `VITE_FIREBASE_ID`, `VITE_FIREBASE_APP_ID` | Firebase web app configuration for authentication. Enable the desired email/password and Google sign-in providers and authorize the frontend hostname in Firebase. |
| `VITE_FIREBASE_BUCKET`, `VITE_FIREBASE_SENDER`, `VITE_FIREBASE_MEASURE` | Additional public Firebase web config from the same project, as applicable. |
| `VITE_LAWYER_API_KEY`, `LAWYER_API_KEY` | Separate keys for the browser Maps JavaScript API and server-side Places lookup. Restrict each key to its intended APIs and allowed callers. |
| `GEMINI_MODEL` | Optional Gemini model for text and vision. The default is `gemini-3.1-flash-lite`. Choose a model available to your API project. |
| `GEMINI_API_KEY`, `GOOGLE_API_KEY` | Server credentials for Gemini and Google translation/speech services, respectively. Enable the relevant APIs on your provider project. |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL_CA` | An existing MySQL server for database-backed operations. Use a database host reachable from the container. On Docker Desktop use `host.docker.internal` for a database running on the host. |
| `AWS_REGION`, `AWS_S3_BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN` | Existing S3 bucket for file operations. Supply scoped AWS credentials or an appropriate runtime role. Use the session token when using temporary AWS credentials. |
| `JWT_SECRET` | Server-side signing secret for the repository's JWT-based authentication code. Keep it independent of Firebase browser settings. |

For MySQL TLS with a custom CA, mount the certificate read-only using a local Compose override, for example `./certs/mysql-ca.pem:/run/certs/mysql-ca.pem:ro` under the `legalsetu` service's `volumes`, and set `DB_SSL_CA=/run/certs/mysql-ca.pem`. Leave the variable empty if no custom CA path is needed.

Vite embeds all `VITE_*` values in the browser bundle. Only public browser settings belong there. Compose passes private provider and database settings to the server at runtime. Run `docker compose up --build -d` after changing browser settings or `docker compose up -d` after changing server settings. Keep real environment files, credentials and user uploads out of source control and image builds.


**LegalSetu** is a groundbreaking AI platform crafted for the unique needs of the Indian legal landscape. It empowers citizens to navigate laws, analyze legal documents, understand the Constitution, and fill legal forms — all in **their preferred Indian language**, via **voice or text**.

This is not just a tool — it’s a **mission to make legal help accessible, understandable, and inclusive for every Indian**, from metro cities to remote villages.

---

## 🌟 Why LegalSetu?

- 🇮🇳 **Made for Indian Law & Citizens**
- 🌐 **Multilingual Everything**: Interface, chat, voice, input, and output — all in **10+ Indian languages**
- 🗣️ **Ask in your voice, get answers in your language**
- ⚡ **Powered by AI** for instant results and smart analysis

---

## 🚀 Key Features – Explained with Use Cases

---

### 🧠 AI Legal Advisor (Chatbot)

> Your personal lawyer in your pocket — available in your own language.

**How it works**:
- Open the chat interface
- 🗣️ Ask any legal doubt via **text or voice**, in your **regional language**
- 🤖 AI instantly replies with simple, localized explanations

**Example Use Case**:  
"मुझे बिना नोटिस के निकाला गया, क्या ये लीगल है?"  
→ Instant reply in Hindi with section references from Indian law.

---

### 📄 Document Analyzer + Smart Chat

> Understand any legal document — even if it’s complex or not in your language.

**How it works**:
1. 📤 Upload a document (PDF, image, etc.)
2. 🧠 LegalSetu analyzes clauses, detects risks, and summarizes key info
3. 💬 Chat with the document — ask "What does Clause 5 mean?" in **your language**
4. 🔍 Get answers, interpretations, and even cross-check legality

**Example Use Case**:  
Upload a rental agreement → Ask in Tamil → Get reply in Tamil: "This clause violates standard tenant rights."

---

### 📜 Constitution Explorer

> Explore the Indian Constitution like never before — smart, searchable, and regionalized.

**How it works**:
- Type or speak any keyword or doubt (e.g., "right to education")  
- LegalSetu finds the **most relevant Article(s)**  
- Get **summarized explanations** in your language

**Example Use Case**:  
Ask in Marathi: "महिलांसाठी कोणते अधिकार आहेत?"  
→ Get Article 15, 39A, etc., explained in Marathi with context.

---

### 📝 Smart AI Form Filler (For-milling)

> Filling complex government forms? Let AI handle it — with your guidance, in your language.

**How it works**:
1. 📤 Upload a scanned/digital form (like income, caste, PAN, etc.)
2. 🧠 AI extracts the fields that need to be filled
3. 💬 It asks you questions — one by one — **in your language**
4. You respond via **text or speech**
5. 📝 AI fills the form, lets you preview, and finally —  
6. 📥 **Download your fully filled form**

**Example Use Case**:  
Upload Income Certificate form → Answer prompts in Bengali → Form auto-filled → Download PDF.

---

## 🌐 Languages Supported

LegalSetu works entirely in:

- 🇮🇳 Hindi  
- 📿 Bengali  
- 🛕 Tamil  
- 🎶 Telugu  
- 🎨 Marathi  
- 🥁 Kannada  
- 🌺 Malayalam  
- 🥻 Gujarati  
- 🕌 Urdu  
- 🏔️ Punjabi  
_(More coming soon)_

✅ Regional Language UI  
✅ Regional Language Chat  
✅ Voice Input & Output in all supported languages  
✅ No need to switch to English at any step!

---

## 🔐 Security & Authentication

- Firebase Authentication (Email & Google Sign-In)  
- Secure sessions  
- Encrypted file handling  
- Document storage on **AWS S3**

---

## 🛠️ Technology Stack

| Layer        | Tech Used |
|--------------|-----------|
| 💻 Frontend  | Vite + React, Tailwind CSS, Framer Motion |
| 🔐 Auth      | Firebase Authentication |
| ☁️ Storage   | AWS S3 + MySQL Database |
| 🧠 AI Models | Gemini + Google Translate (India-tuned) |
| 🗣️ Voice     | Google Cloud Text to Speech  (Text ↔ Speech, multilingual) |
| 📦 OCR       | AI-based image & PDF parsing |

---

## 💼 Real-Life Use Cases

| Persona          | Use Case Description |
|------------------|----------------------|
| 👨‍🌾 *Rural Citizen* | Speak in Bhojpuri to get legal advice on property disputes |
| 👩‍💼 *Tenant*        | Upload rent agreement → chat in Hindi → understand every clause |
| 👩‍🎓 *Student*       | Ask in Marathi: "What are my fundamental rights?" → Constitution Explorer finds it |
| 🧓 *Senior Citizen* | Use voice to fill pension form in Kannada → download prefilled form |
| 👩‍🦰 *Working Woman* | Get legal protection info against workplace harassment in regional language |

---

## 🔮 What’s Coming Soon

- 🧾 Audio summaries for long documents  
- 🗓️ Legal expert integrations (consultations)  
- 📱 Android/iOS App  
- 📢 WhatsApp chatbot  
- 🗣️ Expansion to **20+ Indian languages**

---

> ⚖️ **LegalSetu is not just software — it’s a legal revolution for Bharat.** Now, legal help doesn’t need to be confusing, English-only, or lawyer-dependent. It’s just a few taps and one voice away — in your language.
