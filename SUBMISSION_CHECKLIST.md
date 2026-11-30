# LegalSetu Round 2 submission checklist

**Deadline — 30 November 2026 at 11:59 p.m. IST.** Suggested track: **Everyday access**. One team member can submit for the team. Check the live participant dashboard for any changes. [Organizer’s dashboard and Round 2 rules](https://hackos.scaler.com/wispr/dashboard.html)

The [Idea, builder prompt and Impact drafts](ROUND_ONE.md) use one rental-agreement example across all three Round 1 activities.

## 1. Reproduce the judge’s startup path

- [x] Guest startup and data storage use one server and a local volume. Optional Firebase, MySQL, AWS and Google speech credentials are unnecessary for the sample workflows.
- [x] The repeatable guest test opens the bundled Constitution, uploads the actual sample rental PDF, retrieves its 30-day notice clause, and downloads the completed sample PDF with name, age and college filled in.
- [x] Separate keyless checks exercised PNG and JPEG forms, two-page PDF placement and Hindi form text. The templates and Docker Compose configuration validate with the optional credentials empty.
- [x] A fresh Ubuntu runner built and started the Docker image from the public checkout with zero credentials. It checked the homepage and health endpoint, downloaded the sample PDF, uploaded it and retrieved the 30-day clause. A second container used separate client and advocate Socket.IO sessions to check live delivery and consultation privacy. [Passing Linux Docker run](https://github.com/Immortal-CyberGuy/LEGALETU/actions/runs/46299534516)
- [x] A guest Chrome session with Firebase and Gemini disabled completed the sample-document chat and Hindi Constitution search. A live Gemini request separately returned Hindi legal information and a Hindi summary of the sample lease.

To reproduce the judge’s startup path, open http://localhost:3080 after these commands:

```sh
git clone https://github.com/Immortal-CyberGuy/LEGALETU.git
cd LEGALETU
docker compose up --build
```

## Restored form and consultation checks

- [x] A credential-free browser test selected and analyzed a real PDF, played its field question, filled it with simulated dictation and typing, and checked both values in the downloadable PDF.
- [x] Two separate browser sessions registered an advocate, signed into the portal, displayed online presence, exchanged actual Socket.IO messages, showed typing, reopened the saved conversation, and ended the consultation.
- [x] Two independent Chrome sessions against the freshly built Linux container exchanged Hindi and Tamil messages, checked edited dictation and read-aloud, and completed a private call. The Docker test observed 12 inbound WebRTC audio packets on each side with synthetic microphones. The native Windows run also confirmed two-way audio. Speech recognition and synthesis used controlled fixtures. The same workflow checked the sample lease and private Socket.IO consultation. To reproduce locally with Chrome, run `npm run test:advotalk:voice` after the native install and build. [Passing Docker and voice checks](https://github.com/Immortal-CyberGuy/LEGALETU/actions/runs/46304172427)
- [ ] Check the device you will film using a real microphone, headphones and the selected system voice. If judging from different networks, serve the app over HTTPS, set up TURN if needed, and verify a two-way call with one person on mobile data. [Local and remote call setup](README.md#calls-between-devices)

## 2. Prepare the demo

A 60-second AdvoTalk segment can follow the lease walkthrough. Show the tenant selecting Hindi, dictating “किराये के समझौते में नोटिस कितने दिन का है?”, checking the draft and sending it. In the advocate’s portal, play the message aloud. Have your second participant dictate and send a reply, then let the tenant hear it. Finish by showing the incoming call, the advocate answering and both people speaking. Use the sample lease and fictional identities in the recording. Time the complete product video against the three-minute limit.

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
