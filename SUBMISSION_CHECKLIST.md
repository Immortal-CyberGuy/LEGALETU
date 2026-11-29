# LegalSetu Round 2 submission checklist

**Deadline — 30 November 2026 at 11:59 p.m. IST.** Suggested track: **Everyday access**. One team member can submit for the team. Check the live participant dashboard for any changes. [Organizer’s dashboard and Round 2 rules](https://hackos.scaler.com/wispr/dashboard.html)

## 1. Reproduce the judge’s startup path

- [x] Guest startup and data storage use one server and a local volume. Optional Firebase, MySQL, AWS, Google speech and Places credentials are unnecessary for the sample workflows.
- [x] The repeatable guest test opens the bundled Constitution, uploads the actual sample rental PDF, retrieves its 30-day notice clause, and downloads a completed practice PDF with the two entered answers.
- [x] Separate keyless checks exercised PNG and JPEG forms, two-page PDF placement and Hindi form text. The templates and Docker Compose configuration validate with the optional credentials empty.
- [ ] Confirm a clean Linux container build and startup on a machine with a working Docker engine. From a fresh clone run the commands below. Check the homepage and `/health` at http://localhost:3080, then use the sample lease and form. Stop and start Compose and reopen the filled form link.

```sh
git clone https://github.com/Immortal-CyberGuy/LEGALETU.git
cd LEGALETU
docker compose up --build
```

## 2. Prepare the demo

- [ ] Record a real microphone interaction in the browser and listen to the result on the device that will be filmed. For example, open the sample lease and ask about the notice period. Confirm that recognition heard the question accurately and compare the answer to the original PDF.
- [ ] For a generated Hindi explanation, check live provider quota and `GEMINI_API_KEY` before recording. Keyless mode retrieves original passages and labels them. Use the app in guest mode for the demo.
- [ ] Confirm in the signed-in event dashboard that the team can submit LegalSetu for its entry if the Round 1 activities were submitted as Talim Saathi.
- [ ] **Document original hackathon work.** LegalSetu was already public in July 2025. Identify the event-period work the entrants personally designed, wrote and tested. Keep dated evidence and identify reused code. The organizer asks for entrants’ own code during the event and gives roughly 300 lines as guidance. The team still needs to substantiate its contribution and add original work if necessary. [Original project](https://github.com/Immortal-CyberGuy/legalsetu/commit/fbe931b) · [Build rules](https://hackos.scaler.com/wispr/dashboard.html)

## 3. Prepare and submit the required items

| Item | Acceptance check |
| --- | --- |
| Public GitHub repo | Use [Immortal-CyberGuy/LEGALETU](https://github.com/Immortal-CyberGuy/LEGALETU). Check the default branch and README signed out. Keep it public through Round 2 results, or through Round 3 if shortlisted. |
| YouTube demo | Upload a **public or unlisted video of at most 3 minutes**. Show someone giving real voice input and the working product’s response. Check the link signed out. |
| Idea deck | Upload a **text-readable PDF of at most 30 pages and 10 MB**. Cover the problem and solution, addressable market, external dependencies with cost or availability risks, and go-to-market plan. Confirm the exported text is selectable. |

- [ ] Collect the final repo URL, YouTube URL and deck PDF. If including an **optional live URL**, verify that it is public, runs the same prototype and stays reachable during evaluation.
- [ ] Submit from the dashboard before the deadline and check the verification result. Fix anything returned for correction while the submission window is open. Keep the verified confirmation. [Participant dashboard](https://hackos.scaler.com/wispr/dashboard.html)
