# LegalSetu

LegalSetu helps people in India ask legal questions, understand a document, explore the Constitution, fill legal forms, and speak directly with an advocate. In AdvoTalk, clients and advocates can dictate messages, listen to replies or start a private audio call. These tools open as a guest. The sample workflows run on one application server with local files.

## Run with Docker

Install Docker with the Compose v2 plugin (Docker Desktop includes it), start its engine, then run:

```sh
git clone https://github.com/Immortal-CyberGuy/LEGALETU.git
cd LEGALETU
docker compose up --build
```

Open **http://localhost:3080**. The first build needs internet to install packages and Poppler. A new checkout can run the local workflows with no `.env`, accounts or cloud services. Form originals and completed PDFs live in the `uploads` Docker volume and survive `docker compose down` followed by `docker compose up`. [Round 2 checklist](SUBMISSION_CHECKLIST.md)

## A first visit

| Tool | Try it as a guest | With a server-side Gemini key |
| --- | --- | --- |
| AdvoTalk | An advocate registers and signs in to the Advocate Portal. A client chooses the online advocate in a second browser. Both can dictate, listen to replies or talk over a private audio call. | Socket.IO handles the connection independently of Gemini. |
| Legal chat | Ask “What does Article 14 say?” and read the matching provision from the bundled Constitution. | Ask open-ended questions in your selected language. |
| Document analysis and Q&A | Select **Try sample agreement**, open document chat and ask “How much written notice is required?” Compare the answer with the 30-day clause in **Read original PDF**. Uploads support PDF, DOCX, text and images. Local mode retrieves source passages. | Receive a generated summary, explanations of clauses, potential risks and answers in the selected language. |
| Constitution Explorer | Search an article such as **21A**, or a supported topic such as **शिक्षा**. Read the original article and follow the official source. | Additional translation where available. |
| Form Assistant | Select **Try a sample form**, analyze the selected PDF, enter a fictional name, age and college by voice or typing, select **Complete Form**, then preview or download the actual PDF. Upload your own fillable PDF, scan, PNG or JPG. For a missing field, place an answer on the page. | Vision can help detect fields on flat forms. |

The microphone and read-aloud controls use browser speech support. Allow microphone access when prompted. Available recognition languages, voices and any speech-service network access depend on the browser and device. Use localhost or HTTPS for a microphone demo. The local OCR model reads printed English. Use manual placement for missing form fields or labels in other scripts. The bundled Constitution is a reference dataset. Consult the [official Constitution](https://legislative.gov.in/constitution-of-india/) for the current text.

## Try AdvoTalk with two people

Use two browser profiles on the same computer for the simplest demo. Open **Talk to Lawyers** on the home screen. A fresh install has an empty advocate directory.

1. **Advocate:** select **Register as an advocate**, complete registration with fictional details for a demo, then sign in to **Advocate Portal**. Keep the portal open.
2. **Client:** open **Talk to Lawyers** in the other profile. Choose the online advocate and select **Chat Now**. The advocate opens the new consultation in the portal.
3. In either chat, select a **Speech language** and **Dictate message**. Say a sentence, check or correct the draft, then select **Send message**. For example, choose हिन्दी and ask “मेरे किराये के समझौते में नोटिस कितने दिन का है?” The other person can choose **Read message aloud** on the received message or enable **Read new replies aloud** for subsequent replies. Each person can dictate in their own selected language. Playback uses the language attached to the message. The text and call audio stay in the speaker’s own language.
4. With both people in the same active consultation, either can select **Start voice call** and allow microphone access. The other person selects **Answer call** or **Decline**. During the call use **Mute microphone**, **Unmute microphone**, or **End call**. Hanging up leaves the chat open. Ending the consultation closes it for both people.
5. Reopen the chat to review sent messages. LegalSetu stores the text of a dictated message after you send it. It does not record call audio.

Speech input and output offer English, Hindi, Bengali, Telugu, Tamil, Marathi, Gujarati, Kannada, Malayalam, Odia, Punjabi, Assamese and Urdu. For a recorded demo, use Chrome or Edge with microphone access and a voice installed for your chosen language. Recognition support varies by browser and language and may use the browser vendor’s online service. You can still type when dictation is unavailable or a microphone is denied. Use headphones to prevent feedback when demonstrating with two people in one room.

### Calls between devices

On a single computer, both profiles use the same `http://localhost:3080` address with no API keys. On separate devices, open the **same HTTPS deployment** on both. A plain HTTP LAN address can prevent browser microphone access. If using a reverse proxy, forward `/socket.io/` with WebSocket upgrade support alongside the web app and API.

Socket.IO carries invitations and connection setup. WebRTC carries live audio. For connections across different networks, supply your own STUN and TURN service as needed. STUN helps browsers find a direct path. TURN relays media when network restrictions prevent one. The application container exposes its HTTP port. The TURN service has its own listener and relay ports. [WebRTC TURN configuration](https://webrtc.org/getting-started/turn-server)

For a deployment using coturn shared-secret authentication, set these private, server-side variables in the environment or a root `.env` used by Compose. Replace the example host and secret with your relay settings:

```dotenv
ADVO_STUN_URLS=stun:relay.example.org:3478
ADVO_TURN_URLS=turn:relay.example.org:3478?transport=udp,turns:relay.example.org:5349?transport=tcp
ADVO_TURN_SECRET=<same private secret as the TURN service>
```

Enable `use-auth-secret` on coturn and match `static-auth-secret` to `ADVO_TURN_SECRET`. Run `docker compose up -d` after changing these settings. The app issues temporary relay credentials to the call participants. Keep the shared secret out of browser build settings and Git. Test one caller on mobile data before sharing a remote demo link.

The server uses Socket.IO for presence and message delivery. It stores account records, password hashes, private registration uploads and conversation history under `uploads/advotalk/`. Guests have a browser-specific client session. Signed-in clients can use the existing Firebase web project. Advocates use their own portal login. Registration records professional details supplied by the advocate. The listed fee is informational and the app does not collect payment.

The original public site included AdvoTalk in a newer deployment than the July source checkout. This version restores the client, registration and portal flows on the local server. The previous deployment’s accounts and conversations are separate.

## Optional configuration

For open-ended AI and generated explanations, set **`GEMINI_API_KEY`** in the local environment or in a private `.env` beside `docker-compose.yml`, then run `docker compose up -d`. The backend sends the relevant question or document content to Gemini for those operations. Provider availability and quota affect AI answers. The app can fall back to local source lookup. [Create or manage a Gemini key](https://aistudio.google.com/apikey)

| Optional setting | When to use it |
| --- | --- |
| `ADVO_CLIENT_ORIGIN` | When deploying the frontend on a different origin from the API, set its exact HTTP(S) origin for Socket.IO and configure `VITE_API_URL` for that API. Same-origin Docker and native builds work with the defaults. |
| `GEMINI_MODEL` | Choose another compatible text-and-image model available to the project. |
| Public `VITE_FIREBASE_*` web settings | Enable optional Firebase sign-in. Guests use every core tool. |
| `APP_PORT`, `PORT`, `VITE_API_URL` | Override the host port, server port or API origin for a split deployment. |

The templates list the remaining optional settings. Rebuild the frontend after changing a public `VITE_*` value. Server secrets belong only in the server environment. Guest form links are bearer links. Anyone who receives a valid link can open that file on the same server. Use fictional documents for a shared demo. [Root environment template](.env.example)

## Vercel deployment

Vercel runs the root Dockerfile in the Container runtime. The frontend, API, Socket.IO endpoint, Poppler and OCR tools ship in one image. `vercel.json` selects the container preset, port 4000 and the Mumbai region. Docker Compose continues to use its own local volume.

1. In Vercel, import this GitHub repository, or run `npx vercel link` from its root. Use a separate project if another deployment has its own accounts or documents.
2. Connect a **private Vercel Blob** store and **Upstash for Redis** from the Vercel Marketplace to the Production environment. Select Mumbai to match the app. Keep Redis eviction disabled so consultation history is retained. For a free demo database, disable automatic upgrades. Use separate stores if you enable hosted previews. A newly connected private Blob store can authenticate using the project's OIDC identity. A legacy store can use its server-side `BLOB_READ_WRITE_TOKEN`.
3. Set `PORT=4000` in project settings. The Redis integration supplies a TLS connection as `REDIS_URL` or `KV_URL`. For generated legal answers add `GEMINI_API_KEY` as a sensitive production variable. For optional Firebase sign-in add the public `VITE_FIREBASE_*` settings and allow your production domain under Firebase Authentication → Settings → Authorized domains.
4. Run `npx vercel deploy --prod` from the linked checkout, or push to the project's connected production branch. Open its production domain and visit `/health`. A hosted build reports `private-blob` storage and `directUploads: true`. Try the sample form and download the completed PDF; open a client and advocate consultation in separate browsers to check the WebSocket connection.

Forms, supporting documents, analyses and generated audio use private Blob objects. A form download link acts as a bearer link to that document. Larger uploads go directly to private Blob storage with a short-lived authorization; the server issues a single-use receipt. Redis retains accounts and messages and coordinates presence, invitations and calls between application instances. A platform restart can interrupt an active call. Reopen the consultation and redial. Configure a TURN relay if users on separate networks cannot connect directly. [Vercel container runtime](https://vercel.com/docs/functions/runtimes/container) · [Private Blob storage](https://vercel.com/docs/vercel-blob/private-storage)

## Run natively

Use Node.js 22 and npm. Install Poppler (`pdftoppm` and `pdftotext` on PATH) for scanned PDFs and PDF previews. From the root:

```sh
npm ci --legacy-peer-deps
npm ci --prefix server --omit=dev
npm run build
npm start
```

Open **http://localhost:4000**, or the configured `PORT`. The native server stores forms under `uploads/` in its working directory. `GET /health` reports the storage mode and which optional services have configuration.

## Verify a local build

After the native install and build above, run:

```sh
npm test --prefix server
npm run test:advotalk
npm run test:advotalk:voice
```

The guest test uploads the sample lease and reads the three saved answers back from the completed sample form. The AdvoTalk server test uses authenticated client and advocate sockets. The voice test requires an installed Google Chrome browser, or set `CHROME_BIN` to a Chromium executable. It opens two browser sessions against an isolated local server, exercises dictated drafts and read-aloud with controlled speech inputs, and checks that real WebRTC audio packets arrive in both directions using a synthetic microphone. For pronunciation and recognition quality, repeat the walkthrough with your device’s microphone and installed voices.

This repository builds on the [original LegalSetu project published in July 2025](https://github.com/Immortal-CyberGuy/legalsetu/commit/fbe931b). The hackathon version adds single-container packaging, guest access, local storage and source lookup, built-in examples, and a keyless end-to-end test.
