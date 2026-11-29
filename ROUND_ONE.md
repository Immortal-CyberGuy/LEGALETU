# LegalSetu · Round 1 writing drafts

These drafts follow the three activities in the participant brief. Your pasted dashboard shows an earlier Talim Saathi submission. Confirm with the organizer whether LegalSetu can be used for your entry. The pilot figures below are targets, not measured outcomes.

## Activity 1 · Idea

A tenant in Pune is handed an English rental agreement the evening before signing. She speaks Marathi and Hindi at home. She needs to know how much notice the agreement asks for, but neither “termination” nor “notice period” is a phrase she would think to type into a search box. This problem returns when she renews, moves out or receives a notice.

With LegalSetu, she opens the agreement on her phone and asks, “घर छोड़ने से कितने दिन पहले बताना होगा?” The document assistant retrieves the relevant passage. She can hear a response and open the original page to check the wording. If the passage leaves her unsure, she opens AdvoTalk, dictates her question, hears the advocate’s reply or starts a private voice call with their consent. If the next step involves paperwork, the Form Assistant asks for one field at a time and lets her speak her answers, review the result and download the filled PDF.

Speaking lets her ask the question in the everyday words she already uses. The document, the editable transcript and the final PDF give her places to check the exact words and numbers that matter.

## Activity 2 · AI builder prompt

Build LegalSetu as a mobile-friendly, voice-first legal help prototype for an Indian tenant reviewing a rental agreement and an advocate helping them. Use a Marathi- or Hindi-speaking tenant in Pune as the primary user. An advocate may reply in Hindi, English or another supported language. Build one complete path that works on a fresh checkout with fictional data.

1. Put a sample rental PDF on the home-to-document path. Let the tenant upload a PDF, scan, image or DOCX, see the extracted text, and open the original. In document chat let them ask “कितने दिन का notice देना है?” by microphone. In the sample, show the passage specifying 30 days. Let the user play the answer aloud and compare it with the PDF. When the source lacks an answer, say so. For an optional AI explanation, label the generated summary and keep the original passage available.
2. Offer Legal Chat for general questions and a Constitution Explorer for finding an article by number or topic. Keep these separate from questions about a tenant’s own lease. A user asking about Article 14 should be able to see its source.
3. In AdvoTalk, show advocates who have registered and are available. Open a private consultation between a guest client and the signed-in advocate. Give both a speech-language selector, dictation and an editable draft. Read a received message in its sender’s selected language on demand, or automatically if the recipient opts in. For a live conversation, one person selects Start voice call and the other chooses Answer or Decline. Include mute and hang-up. Return both people to their chat after the call.
4. Let the tenant open a sample practice form or upload a real form. Read each field prompt, accept a spoken or typed answer, and let them correct a name or number. Show the filled PDF before download. If a field on a scan is missed, let them position the answer themselves.
5. Offer English and the twelve Indian language choices in the app. Preserve a speaker’s phrasing, including familiar English words in a Hindi sentence. With an accent, noise or a misheard word, show the transcript for review and offer another attempt. After silence or denied microphone access, preserve the draft and offer typing. If a device lacks a matching playback voice, show the text and explain how to enable the voice. Pause dictation and read-aloud during live calls.
6. Package the frontend and API together with Docker Compose and a local volume. Acceptance test: two users on one host can open a consultation, correct and send a Hindi question, hear a reply in its original language, complete a two-way call, and download a filled practice form. The local path must work without an AI or storage account.

## Activity 3 · Impact

We would pilot LegalSetu with 20 tenants preparing to sign or renew an agreement in Pune and four advocates who already assist renters. These 24 people are a proposed pilot group. The tenant who benefits most is someone who can explain a concern aloud but struggles to find the clause in a long English PDF. The advocate benefits if the first conversation starts with the tenant’s actual question and the relevant wording.

Each tenant would use two short fictional leases with different notice periods. For one, they would use their usual way of reading the PDF or asking for help. For the other, they would use LegalSetu. Half would start with each method. We would ask them to give the notice period, point to the clause and complete two fields on a practice form. We would time them and have an advocate independently check the clause and entered values. If a term remains unclear, the tenant could dictate a follow-up or make a call to the pilot advocate.

Our target is for at least 16 of 20 tenants to give the correct period and identify its supporting clause without prompting, with a shorter median completion time than their usual method. We would separately count corrected transcripts, successful calls and forms downloaded with both fields correct.

The main risk is a confidently spoken error. A recognizer might turn “fifteen” into “fifty,” or a summary might omit a condition. We would count every such error, let the tenant inspect the source or draft, and check whether they caught it before sending the message or using the result.
