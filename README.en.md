# Lumo, your study buddy

[简体中文](README.md)　·　[Build and verify](Docs/Build.md#verify)　·　[Discussions](https://github.com/b8n7hrptt5-wq/Lumo/discussions)　·　[Feedback](https://github.com/b8n7hrptt5-wq/Lumo/issues/new/choose)

[**2.0.3 release notes**](https://github.com/b8n7hrptt5-wq/Lumo/releases/tag/v2.0.3)　·　[macOS 14+ · DMG](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.3/Lumo-Mac-2.0.3.dmg)　·　[iPhone · iOS 17+ · unsigned IPA](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.3/Lumo-Pocket-2.0.3-unsigned.ipa)　·　[SHA-256](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.3/SHA256SUMS)

[Installation notes](Docs/Build.md#packages) · Mac is not notarized. Sign the iPhone app before installation.

**Relay preview**　[Windows x64 · ZIP](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.0/Lumo-Windows-x64-0.2.0-preview.zip)　·　[Android 9+ · APK](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.0/Lumo-Android-0.2.0-test.apk)　·　[SHA-256](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.0/SHA256SUMS)

Walk six metres, turn around and walk back. How can you travel twelve metres and have zero displacement? Drag the blue dot in the physics lesson, then ask the little face in the margin to explain what changed.

[![Lumo 2.0 on Mac and iPhone · Mandarin walkthrough](Docs/cover.png)](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.0/Lumo-2.0-zh.mp4)

On Mac, Lumo can check today's plan, move a subject up the list and set a timer. Drag your companion out of the way as you read. Tap the little artist for a highlighter, save a sentence, then find it in your collection. When you take a break, try a different outfit or ask Lumo to dance.

## Why I made Lumo

I wanted a study buddy that could remember where I got stuck. When I return to a question the next day, I want to revisit the diagram, try something and answer again. I built the Mac and iPhone apps before publishing them here. The early experiments predate this repository.

The [course preparation instructions](Skills/luma-import/SKILL.md) ask for original question sources and checked answers. They forbid inventing questions or guessing grading criteria. Missing diagrams and conflicting answers go into a separate review file, `待核对.md`. The [study instructions](Skills/luma-study/SKILL.md) handle explanations, review and grading separately. Check important details against the originals.

Local reading needs no key. Optional cloud recognition on Mac asks before sending files. Keep student names out of submissions. The Apple interface supports Simplified and Traditional Chinese, English and Japanese.

## What's new in 2.0.3 for Mac and iPhone

- **Pick up where you left off.** Previewing a later chapter leaves unfinished sections in your study plan. Submit all the exercises in a section or mark it complete at the end of the text.
- **Start a lesson with a short request.** Lumo opens the next lesson when you ask to study. If it just showed a list of sections, you can ask for the second one without repeating its name.
- **Set a reading deadline for a paper book.** Give Lumo a subject and a date, then move it forward a few days before confirming. A reading deadline alone creates no exam or daily sessions.
- **Review changes before saving.** Check the proposed exam date or schedule, then confirm by voice or tap. Changing the subject or schedule invalidates an outdated proposal.

[Full release notes](https://github.com/b8n7hrptt5-wq/Lumo/releases/tag/v2.0.3) · [Test coverage](Docs/Validation.md)

## Also in 2.0

On Mac, mix multiple-choice, fill-in, written and experiment questions. When a type runs short, stick to local items or opt in to AI drafting or online research. Compare attempts after submission. Explore links across subjects and attach interactive examples to a paragraph.

On iPhone, take a chapter with you, recall it using flashcards and revisit the original lesson from a progress report. [Recall sheets and printing](Docs/PocketRecitation.md)

Android uses a test signature. Export your data before changing signing keys. Windows x64 requires WebView2 and ships without Authenticode signing. Both builds are previews without full on-device validation.

## Pick your device

[Download all four source trees](https://github.com/b8n7hrptt5-wq/Lumo/archive/refs/heads/main.zip). The 2.0 walkthrough shows the Mac and iPhone apps in Mandarin. [See what we tested](Docs/Validation.md).

| Device | Build from source | What you get |
| --- | --- | --- |
| [Mac](App) | [macOS 14+](Docs/Build.md#mac) · Run `bash build.sh release` to invoke swiftc | Desktop app and Relay |
| [iPhone](Family) | [iOS 17+](Docs/Build.md#iphone) · Sign with your own team in Xcode | Pocket, widgets, iCloud and Relay |
| [Windows](Portable/Windows) | [Windows x64](Docs/Windows.md) · Build a standalone EXE | Offline Relay preview |
| [Android](Portable/Android) | [Android 9+](Docs/Android.md) · Build a locally signed APK | Offline Relay preview |

Mac and iPhone can use iCloud. To switch platforms, [transfer a chapter](Docs/Relay.md) with its text, tables, reading position and bookmarks. Windows and Android can also transfer a full library manually. The Windows and Android 0.2.0 preview includes inline experiments, flashcards, progress reports and optional [DeepSeek chat](Docs/Models.md#coaching). It does not include voice, automatic scheduling or full exams.

## What's new on Mac

Preview a paper without starting the clock. Switch papers mid-test and return to your answers, flags and remaining time. With chat enabled, ask Lumo to pick an outfit or reorder today's tasks. Schedule changes wait for your confirmation. You can also choose the little artist separately in the reading settings.

[Build the current version](Docs/Build.md) · [中文宣传片](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.0/Lumo-2.0-zh.mp4) · [1.x English video · 1:24](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v1.0.18/Lumo-en.mp4)

## Try a lesson

1. [Build Lumo from source](Docs/Build.md) using the steps for your device. The Mac app requires macOS 14 or later. For iPhone and widgets, sign the iOS 17 project with your own development team.
2. Open [the sample course pack](Examples/课程.lumopack) from your local checkout. It includes elementary geometry, motion, calculus and a workplace data exercise. The examples are in Chinese. Changing the interface language keeps the original material intact.
3. On iPhone, open the matching folder in iCloud Drive after enabling sync on Mac. Some annotations and individual attempts stay on the device.

For your own material, open a PDF, image, Word document or Markdown file. To build a structured course, use the agent instructions in the course catalogue. Only run scripts you trust.

Local reading needs no API key. Standard dictation runs on your Mac. Optional AI recognition asks before sending recordings, images or scanned pages to SiliconFlow. Cloud explanations, grading and speech can incur charges and send selected content to a provider. Check important answers against the original material.

## Share feedback

Click **Star** at the top of the repository to bookmark Lumo. [Report a problem or suggest a change](https://github.com/b8n7hrptt5-wq/Lumo/issues/new/choose). Issues are public. Leave out keys, personal records and private coursework.

The [non-commercial licence](LICENSE) allows modification and non-commercial sharing with attribution and notices. Identify your changes and their dates. Commercial use requires separate permission.

Free non-commercial teaching and non-profit research are allowed. Paid training and internal use in a for-profit business require separate written permission. Check the rights for any course materials separately.

[Build checks](Docs/Build.md#verify) · [Contributing](CONTRIBUTING.md)
