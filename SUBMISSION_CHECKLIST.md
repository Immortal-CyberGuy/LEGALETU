# LegalSetu Round 2 submission checklist

**Deadline — 30 November 2026 at 11:59 p.m. IST.** Suggested track: **Everyday access**. One team member can submit for the team. Check the live participant dashboard for any changes. [Organizer’s dashboard and Round 2 rules](https://hackos.scaler.com/wispr/dashboard.html)

## 1. Reproduce the judge’s startup path

- [x] Production frontend built and rendered in Chromium without a Firebase account, provider keys or a project `.env`.
- [x] The real Express entry point served the compiled homepage, JS, CSS and `/health`. Key-dependent API routes returned configuration feedback with credentials absent.
- [x] The Docker CLI validated the root `docker-compose.yml`. Compose maps host port **3080** to the application. Environment templates document browser settings and private server settings. [Setup guide](README.md#run-with-docker) · [Root environment template](.env.example)
- [ ] **Run a clean Linux container build and startup.** The Windows verification machine requires a restart to activate WSL 2. After restarting, open Docker Desktop, wait for its Linux engine, and run the commands below from a new directory. Leave `.env` absent. In a second terminal, run `docker compose ps` in the clone. Confirm a healthy service, a rendered homepage at `http://localhost:3080`, and HTTP 200 at `http://localhost:3080/health`.

```sh
git clone https://github.com/Immortal-CyberGuy/LEGALETU.git
cd LEGALETU
docker compose up
```

## 2. Close the remaining code and demo gaps

- [x] Mock provider tests passed for the default model, an environment override, text extraction and vision model selection.
- [ ] **Verify the provider-backed paths.** Set `GEMINI_API_KEY` privately and choose a model available to the team’s API project using `GEMINI_MODEL`. Check one text answer, one document question and one form image. Check translation and spoken playback with `GOOGLE_API_KEY` if they appear in the demo. Resolve any failures before recording. Use fictional documents.
- [ ] **Demonstrate real voice input.** Configure the demo account’s Firebase sign-in. In a microphone-enabled browser, open a sample rental agreement, ask aloud in Hindi or Hinglish how much notice it requires, and check the answer against the original clause. Use the playback control to hear it. Record the actual interaction on the version linked in the submission.
- [ ] **Choose which voice promises to demonstrate.** Today the tools open on separate screens. Document chat submits the current question and document text. Spoken playback takes a tap. Constitution search accepts an article number or terms in the English source. Continuous voice navigation between tools, remembered document follow-ups, automatic reply playback and natural Hindi topic routing need implementation and testing if included in the pitch.
- [ ] **Document original hackathon work.** LegalSetu was already public in July 2025. Identify the event-period work the entrants personally designed, wrote and tested. Keep dated evidence and identify reused code. The organizer asks for entrants’ own code during the event and gives roughly 300 lines as guidance. The team still needs to substantiate its contribution and add original work if necessary. [Original project](https://github.com/Immortal-CyberGuy/legalsetu/commit/fbe931b) · [Build rules](https://hackos.scaler.com/wispr/dashboard.html)

## 3. Prepare and submit the required items

| Item | Acceptance check |
| --- | --- |
| Public GitHub repo | Use [Immortal-CyberGuy/LEGALETU](https://github.com/Immortal-CyberGuy/LEGALETU). Check the default branch and README signed out. Keep it public through Round 2 results, or through Round 3 if shortlisted. |
| YouTube demo | Upload a **public or unlisted video of at most 3 minutes**. Show someone giving real voice input and the working product’s response. Check the link signed out. |
| Idea deck | Upload a **text-readable PDF of at most 30 pages and 10 MB**. Cover the problem and solution, addressable market, external dependencies with cost or availability risks, and go-to-market plan. Confirm the exported text is selectable. |

- [ ] Collect the final repo URL, YouTube URL and deck PDF. If including an **optional live URL**, verify that it is public, runs the same prototype and stays reachable during evaluation.
- [ ] Submit from the dashboard before the deadline and check the verification result. Fix anything returned for correction while the submission window is open. Keep the verified confirmation. [Participant dashboard](https://hackos.scaler.com/wispr/dashboard.html)
