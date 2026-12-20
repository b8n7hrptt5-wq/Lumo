# Lumo, your study buddy

[简体中文](README.md)　·　[Build and verify](Docs/Build.md#verify)　·　[Discussions](https://github.com/b8n7hrptt5-wq/Lumo/discussions)　·　[Feedback](https://github.com/b8n7hrptt5-wq/Lumo/issues/new/choose)

[macOS 14+ · DMG](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v1.0.20/Lumo-Mac-1.0.20.dmg)　·　[iPhone · iOS 17+ · unsigned IPA](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v1.0.20/Lumo-Pocket-0.6.10-unsigned.ipa)　·　[SHA-256](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v1.0.20/SHA256SUMS-Apple.txt)

[Installation notes](Docs/Build.md#packages) · Mac is not notarized. Sign the iPhone app before installation.

**Relay preview**　[Windows x64 · ZIP](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v1.0.20/Lumo-Windows-x64-0.1.0.zip)　·　[Android 9+ · APK](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v1.0.20/Lumo-Android-0.1.0.apk)　·　[SHA-256](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v1.0.20/SHA256SUMS)

Walk six metres, turn around and walk back. How can you travel twelve metres and have zero displacement? Drag the blue dot in the physics lesson, then ask the little face in the margin to explain what changed.

[![A physics lesson on Mac and a study plan on iPhone](Docs/cover.png)](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v1.0.18/Lumo-en.mp4)

On Mac, Lumo can check today's plan, move a subject up the list and set a timer. Drag your companion out of the way as you read. Tap the little artist for a highlighter, save a sentence, then find it in your collection. When you take a break, try a different outfit or ask Lumo to dance.

## Why I made Lumo

I wanted a study buddy that could remember where I got stuck. When I return to a question the next day, I want to revisit the diagram, try something and answer again. I built the Mac and iPhone apps before publishing them here. The early experiments predate this repository.

The [course preparation instructions](Skills/luma-import/SKILL.md) ask for original question sources and checked answers. They forbid inventing questions or guessing grading criteria. Missing diagrams and conflicting answers go into a separate review file, `待核对.md`. The [study instructions](Skills/luma-study/SKILL.md) handle explanations, review and grading separately. Check important details against the originals.

Local reading needs no key. Optional cloud recognition on Mac asks before sending files. Keep student names out of submissions. The Apple interface supports Simplified and Traditional Chinese, English and Japanese.

## In this release

**Mac 1.0.20** asks about depth and layout in the course preparation prompt. Choose a regular handout, pick a few interactions, or let your agent build them wherever they help. For example, try changing a slope’s angle to see how the force components change. Your agent supplies the experiment as a separate lesson resource.

**iPhone 0.6.10** lets you select multiple sections. After you confirm the API cost, DeepSeek writes a recall sheet and checks for gaps. Return to a saved draft if interrupted. Finished sheets work offline, with key word masking and A4 printing. Practice pages are optional. [How it works](Docs/PocketRecitation.md)

## Pick your device

[Download all four source trees](https://github.com/b8n7hrptt5-wq/Lumo/archive/refs/heads/main.zip). The v1.0.18 tag and both films cover the Apple apps. [See what we tested](Docs/Validation.md).

| Device | Build from source | What you get |
| --- | --- | --- |
| [Mac](App) | [macOS 14+](Docs/Build.md#mac) · Run `bash build.sh release` to invoke swiftc | Desktop app and Relay |
| [iPhone](Family) | [iOS 17+](Docs/Build.md#iphone) · Sign with your own team in Xcode | Pocket, widgets, iCloud and Relay |
| [Windows](Portable/Windows) | [Windows x64](Docs/Windows.md) · Build a standalone EXE | Offline Relay preview |
| [Android](Portable/Android) | [Android 9+](Docs/Android.md) · Build a locally signed APK | Offline Relay preview |

Mac and iPhone can use iCloud. For mixed pairs, open [Relay on both devices](Docs/Relay.md), export on one and import on the other. Relay has its own library. Transfers are manual and replace the destination after confirmation. The Chinese-language preview includes lessons, an interactive motion demo, notes, bookmarks, practice, retries and outfits. AI chat, voice, scheduling and full exam papers are outside this preview.

## What's new on Mac

Preview a paper without starting the clock. Switch papers mid-test and return to your answers, flags and remaining time. With chat enabled, ask Lumo to pick an outfit or reorder today's tasks. Schedule changes wait for your confirmation. You can also choose the little artist separately in the reading settings.

[Build the current version](Docs/Build.md) · [中文宣传片](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v1.0.18/Lumo-zh.mp4) · [Watch in English · 1:24](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v1.0.18/Lumo-en.mp4)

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
