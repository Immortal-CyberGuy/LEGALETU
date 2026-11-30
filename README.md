# LegalSetu

LegalSetu is a voice-first legal assistant for India. You can ask what a clause means, hear it read aloud, fill a form by speaking, or bring a question to an advocate. The public demo includes a rental agreement and a practice form you can try as a guest. [Open LegalSetu](https://legalsetu-voice.vercel.app)

## Try the app

| Tool | What to try |
| --- | --- |
| Document Analysis | Select **Try sample agreement** and ask “How much written notice is required?” The sample specifies **30 days**. Choose **Read original PDF** to check the clause. You can also upload a PDF, DOCX, text file or image. |
| Form Assistant | Select **Try a sample form**, then analyze it. Speak or type a fictional name, age and college. Choose **Complete Form** to preview or download the PDF. One age answer fills both printed blanks. You can upload your own form and place a missed field on the page. |
| Legal Chat | Ask “What does Article 14 say?” The local version retrieves matching source text. Enable Gemini for open-ended questions and generated explanations. |
| Constitution | Speak a topic such as “right to education” or search for **21A** to read the article. Check the current wording in the [official Constitution](https://legislative.gov.in/constitution-of-india/). |
| AdvoTalk | Choose an online advocate to exchange messages or start a private audio call. Both participants can dictate a message, correct the transcript before sending, and hear replies read aloud. |

The language menu offers English, Hindi, Bengali, Telugu, Tamil, Marathi, Gujarati, Kannada, Malayalam, Odia, Punjabi, Assamese and Urdu. Dictation and read-aloud use the browser’s available speech services and voices. Allow microphone access on HTTPS or localhost. Typing is available throughout. The bundled OCR model reads printed English.

## Run locally with Docker

Install Docker with Compose v2, start the Docker engine, then run the following commands. The guest workflows run without an `.env` file or cloud account.

```sh
git clone https://github.com/Immortal-CyberGuy/LEGALETU.git
cd LEGALETU
docker compose up --build
```

Open [localhost:3080](http://localhost:3080). The first build downloads dependencies. Files and consultations persist in the named `uploads` volume when you stop the app with `docker compose down` and start it again.

### Try an AdvoTalk consultation

1. Open **AdvoTalk** in one browser profile, choose **Register as an advocate**, then sign in to the **Advocate Portal**. Keep the portal open so the advocate appears online. A fresh local install starts with an empty directory.
2. In a second browser profile, open **AdvoTalk** as a guest, select the online advocate and choose **Chat Now**. Open the consultation in the advocate’s portal.
3. Select a speech language, dictate a question and send it. The other person can read the message aloud or reply. To talk directly, choose **Start voice call** and have the other person select **Answer call**. Hanging up leaves the chat open.

Socket.IO delivers messages and call invitations. WebRTC carries call audio in the speakers’ own languages. For a two-device test, open the same HTTPS deployment on both devices. Some networks require a TURN relay.

## Settings and deployment

| Setting | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Enables generated legal answers, document explanations and visual form-field detection. The server sends the relevant content to Gemini. Set it in the root `.env` for Compose and run `docker compose up -d`. |
| `VITE_FIREBASE_*` | Enables optional client sign-in. Rebuild the Docker image after changing browser settings. Advocates use a separate portal login. |
| `ADVO_STUN_URLS`, `ADVO_TURN_URLS`, `ADVO_TURN_SECRET` | Configure call connectivity across networks. Set the same private shared secret on the server and your TURN relay. |
| `APP_PORT` | Changes the local port exposed by Docker Compose. The default is `3080`. |

See the [environment template](.env.example) for the remaining settings, including the API origin for a separately hosted frontend.

**Vercel.** Import the repository and connect a private Vercel Blob store for files and an Upstash Redis database for consultations, presence and call signaling. The server reads `REDIS_URL` or `KV_URL` and uses the connected Blob identity or `BLOB_READ_WRITE_TOKEN`. The checked-in configuration runs the Docker container on port `4000` in Mumbai. After deployment, open `/health`, complete the sample form, and download it to verify storage end to end. Anyone with a completed form’s download link can open it. [Deployment configuration](vercel.json)

## Run with Node.js

Install Node.js 22 and npm. Put Poppler’s `pdftoppm` and `pdftotext` on your `PATH` for PDF rendering and text extraction. From the repository root, run

```sh
npm ci --legacy-peer-deps
npm ci --prefix server --omit=dev
npm run build
npm start
```

Open [localhost:4000](http://localhost:4000). The native server stores local files in `uploads/` under its working directory.

## Verification

After the native install and build, run the guest workflow, consultation and browser voice tests.

```sh
npm test --prefix server
npm run test:advotalk
npm run test:advotalk:voice
```

The guest test checks the sample lease and the filled PDF. The browser test uses two sessions and synthetic microphones to verify that each caller receives audio packets. Install Chrome for that test or set `CHROME_BIN` to a Chromium executable. [Docker and browser checks](https://github.com/Immortal-CyberGuy/LEGALETU/actions/workflows/guest-docker.yml)

## Project history

This edition builds on the original LegalSetu project published in July 2025. The hackathon version added the single-container guest setup, local source lookup, sample workflows, and automated checks for forms and two-way calls. [Original LegalSetu revision](https://github.com/Immortal-CyberGuy/legalsetu/commit/fbe931b) · [Verified application revision](https://github.com/Immortal-CyberGuy/LEGALETU/commit/dd968e312673f90dc97c7c081635beed1f928977)
