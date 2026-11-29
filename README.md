# LegalSetu

LegalSetu helps people in India ask legal questions, understand a document, explore the Constitution, fill legal forms, and chat directly with an advocate. These tools open as a guest. The sample workflows run on one application server with local files.

## Run with Docker

From the repository root:

```sh
docker compose up --build
```

Open **http://localhost:3080**. The first build needs internet to install packages and Poppler. A new checkout can run the local workflows with no `.env`, accounts or cloud services. Form originals and completed PDFs live in the `uploads` Docker volume and survive `docker compose down` followed by `docker compose up`. [Round 2 checklist](SUBMISSION_CHECKLIST.md)

## A first visit

| Tool | Try it as a guest | With a server-side Gemini key |
| --- | --- | --- |
| AdvoTalk | An advocate registers and signs in to the Advocate Portal. A client opens AdvoTalk in another browser, chooses the advocate and starts a private live consultation. | Socket.IO handles the connection independently of Gemini. |
| Legal chat | Ask “What does Article 14 say?” and read the matching provision from the bundled Constitution. | Ask open-ended questions in your selected language. |
| Document analysis and Q&A | Select **Try sample agreement**, open document chat and ask “How much written notice is required?” Compare the answer with the 30-day clause in **Read original PDF**. Uploads support PDF, DOCX, text and images. Local mode retrieves source passages. | Receive a generated summary, explanations of clauses, potential risks and answers in the selected language. |
| Constitution Explorer | Search an article such as **21A**, or a supported topic such as **शिक्षा**. Read the original article and follow the official source. | Additional translation where available. |
| Form Assistant | Select **Try a sample form**, analyze the selected PDF, enter a fictional full name and district by voice or typing, select **Complete Form**, then preview or download the actual PDF. Upload your own fillable PDF, scan, PNG or JPG. For a missing field, place an answer on the page. | Vision can help detect fields on flat forms. |

The microphone and read-aloud controls use browser speech support. Allow microphone access when prompted. Available recognition languages, voices and any speech-service network access depend on the browser and device. Use localhost or HTTPS for a microphone demo. The local OCR model reads printed English. Use manual placement for missing form fields or labels in other scripts. The bundled Constitution is a reference dataset. Consult the [official Constitution](https://legislative.gov.in/constitution-of-india/) for the current text.

## Try AdvoTalk with two people

1. In the first browser, open **AdvoTalk → Register as an advocate**. Complete the registration steps and sign in to **Advocate Portal**. Keep the portal open so the advocate appears online. Use fictional details for a demonstration.
2. In a separate browser or profile on the same server, open **AdvoTalk**. Select the registered advocate and start a chat. The advocate receives the consultation in the portal. Both participants can exchange messages and see when the other person is typing.
3. Reopen the conversation to read its history. Ending the consultation closes it for both participants. A client can review a completed session.

The server uses Socket.IO for presence and message delivery. It stores account records, password hashes, private registration uploads and conversation history under `uploads/advotalk/`. Guests have a browser-specific client session. Signed-in clients can use the existing Firebase web project. Advocates use their own portal login. A fresh installation starts with an empty roster. Registration records professional details supplied by the advocate. The listed fee is informational and the app does not collect payment.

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

## Run natively

Use Node.js 22 and npm. Install Poppler (`pdftoppm` and `pdftotext` on PATH) for scanned PDFs and PDF previews. From the root:

```sh
npm ci --legacy-peer-deps
npm ci --prefix server --omit=dev
npm run build
npm start
```

Open **http://localhost:4000**, or the configured `PORT`. The native server stores forms under `uploads/` in its working directory. `GET /health` reports the storage mode and which optional services have configuration. `npm test --prefix server` runs a guest test in a temporary directory. Run `npm run test:advotalk` from the root after installing both project package sets for a separate two-participant Socket.IO test. It uploads the sample lease, checks its notice period, fills a sample form and reads both saved answers back from the downloaded PDF.

This repository builds on the [original LegalSetu project published in July 2025](https://github.com/Immortal-CyberGuy/legalsetu/commit/fbe931b). The hackathon version adds single-container packaging, guest access, local storage and source lookup, built-in examples, and a keyless end-to-end test.
