# LegalSetu

LegalSetu helps people in India ask legal questions, understand a document, explore the Constitution, fill a form and find legal help. All five tools open as a guest. The sample workflows run on one application server with local files.

## Run with Docker

From the repository root:

```sh
docker compose up --build
```

Open **http://localhost:3080**. The first build needs internet to install packages and Poppler. A new checkout can run the local workflows with no `.env`, accounts or cloud services. Form originals and completed PDFs live in the `uploads` Docker volume and survive `docker compose down` followed by `docker compose up`. [Round 2 checklist](SUBMISSION_CHECKLIST.md)

## A first visit

| Tool | Try it as a guest | With a server-side Gemini key |
| --- | --- | --- |
| Legal chat | Ask “What does Article 14 say?” and read the matching provision from the bundled Constitution. | Ask open-ended questions in your selected language. |
| Document analysis and Q&A | Select **Try sample agreement**, open document chat and ask “How much written notice is required?” Compare the answer with the 30-day clause in **Read original PDF**. Uploads support PDF, DOCX, text and images. Local mode retrieves source passages. | Receive a generated summary, explanations of clauses, potential risks and answers in the selected language. |
| Constitution Explorer | Search an article such as **21A**, or a supported topic such as **शिक्षा**. Read the original article and follow the official source. | Additional translation where available. |
| Form Assistant | Select **Try a sample form**, enter a fictional full name and district, select **Complete form**, then preview or download the actual PDF. Upload your own fillable PDF, scan, PNG or JPG. For a missing field, place an answer on the page. | Vision can help detect fields on flat forms. |
| Find an Advocate | Search an area in Google Maps or open the National Legal Services Authority directory. These links open an external site. | Optional integrated nearby listings use Google Places separately. |

The microphone and read-aloud controls use browser speech support. Allow microphone access when prompted. Available recognition languages, voices and any speech-service network access depend on the browser and device. Use localhost or HTTPS for a microphone demo. The local OCR model reads printed English. Use manual placement for missing form fields or labels in other scripts. The bundled Constitution is a reference dataset. Consult the [official Constitution](https://legislative.gov.in/constitution-of-india/) for the current text.

## Optional configuration

For open-ended AI and generated explanations, set **`GEMINI_API_KEY`** in the local environment or in a private `.env` beside `docker-compose.yml`, then run `docker compose up -d`. The backend sends the relevant question or document content to Gemini for those operations. Provider availability and quota affect AI answers. The app can fall back to local source lookup. [Create or manage a Gemini key](https://aistudio.google.com/apikey)

| Optional setting | When to use it |
| --- | --- |
| `GEMINI_MODEL` | Choose another compatible text-and-image model available to the project. |
| Public `VITE_FIREBASE_*` web settings | Enable optional Firebase sign-in. Guests use every core tool. |
| `LAWYER_API_KEY`, `VITE_LAWYER_API_KEY` | Add server-side Google Places listings and, optionally, an embedded map. |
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

Open **http://localhost:4000**, or the configured `PORT`. The native server stores forms under `uploads/` in its working directory. `GET /health` reports the storage mode and which optional services have configuration. `npm test --prefix server` runs a guest test in a temporary directory. It uploads the sample lease, checks its notice period, fills a sample form and reads both saved answers back from the downloaded PDF.

This repository builds on the [original LegalSetu project published in July 2025](https://github.com/Immortal-CyberGuy/legalsetu/commit/fbe931b). The hackathon version adds single-container packaging, guest access, local storage and source lookup, built-in examples, and a keyless end-to-end test.
