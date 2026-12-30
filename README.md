> "शोर बहुत है मगर सुनाई नहीं देगा, दर्द दिल का अब चेहरे पर दिखाई नहीं देगा ||एक तुमसे बनाने के लिए मैंने बिगाड़ ली सबसे ,सो मेरे हक में भी कोई गंवाई नहीं देगा ||"

# Self-Attendance Pro (`Kgshankar Attendance Card`)

[![Live Demo](https://img.shields.io/badge/Live_Demo-Open_App-2ea44f?style=for-the-badge&logo=githubpages&logoColor=white)](https://kgshankar876-ops.github.io/Self-attendance-pro-/)
[![AI Studio Live](https://img.shields.io/badge/AI_Studio_Live-Open_App-1a73e8?style=for-the-badge&logo=google&logoColor=white)](https://kgshankar-attendance-card.ai.studio)
[![Version](https://img.shields.io/badge/Version-v5.0-0f172a?style=for-the-badge&logo=semanticrelease&logoColor=white)](#features)
[![Owner](https://img.shields.io/badge/Owner-kgshankar876--ops-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/kgshankar876-ops)
[![PWA](https://img.shields.io/badge/PWA-Offline_Ready-5a0fc8?style=for-the-badge&logo=pwa&logoColor=white)](#features)
[![Punch IST](https://img.shields.io/badge/Punch_In%2FOut-IST_12h%2F24h-9f1239?style=for-the-badge&logo=clockify&logoColor=white)](#punch-in--punch-out-ist)
[![All Workers Report](https://img.shields.io/badge/All_Workers-Salary_Report-0d9488?style=for-the-badge&logo=googleanalytics&logoColor=white)](#all-workers-report)
[![PDF Export](https://img.shields.io/badge/PDF-Print_%26_Export-d93025?style=for-the-badge&logo=adobeacrobatreader&logoColor=white)](#pdf-report)
[![Cloud Sync](https://img.shields.io/badge/Cloud_Sync-Firebase_%26_Drive-f59e0b?style=for-the-badge&logo=firebase&logoColor=white)](#cloud-sync--security)
[![App Lock](https://img.shields.io/badge/App_Lock-PIN_%7C_Pattern_%7C_Bio-334155?style=for-the-badge&logo=auth0&logoColor=white)](#cloud-sync--security)
[![Contact](https://img.shields.io/badge/Gmail-gkatara220%40gmail.com-ea4335?style=for-the-badge&logo=gmail&logoColor=white)](mailto:gkatara220@gmail.com)

A fast, clean, and offline-ready **Progressive Web App (PWA)** to manage daily worker attendance, Punch In/Out time logs (IST), overtime, half-day calculations, advances, monthly salary reports, and PDF exports.

---

## Live Demo

- **Web App (GitHub Pages):** [https://kgshankar876-ops.github.io/Self-Attendance-pro/](https://kgshankar876-ops.github.io/Self-attendance-pro-/)
- **AI Studio Live:** [![AI Studio Live](https://img.shields.io/badge/AI_Studio_Live-Open_App-1a73e8?style=flat-square&logo=google&logoColor=white)](https://kgshankar-attendance-card.ai.studio) — [https://kgshankar-attendance-card.ai.studio](https://kgshankar-attendance-card.ai.studio)

---

## Screenshots

| App Interface | All Workers Report |
| :---: | :---: |
| ![App Interface](./screenshot/app-interface.png) | ![All Workers Report](./screenshot/all-workers-report.png) |

| PDF Report | Features Overview |
| :---: | :---: |
| ![PDF Report](./screenshot/pdf-report.png) | ![Features Overview](./screenshot/features.png) |

---

## Features

- **Attendance Card:** Daily 1–31 attendance tracking with Present (`P`), Half Day (`½`), and Absent (`A`) status.
- **Half Day (`½`) in All Time:** Supports `½` / `1/2` entries in the All Time column with automatic `0.5 × daily rate` salary calculation across card totals, monthly reports, and PDF exports.
- **Multiple Workers & Months:** Add, edit, delete, and switch between multiple workers and monthly records seamlessly.
- **Professional Sidebar & Calendar:** Clean slide-over menu featuring an interactive monthly calendar with live P / ½ / A counts, month navigation, Today jump, and tap-to-jump row highlighting, plus quick display toggles and direct navigation shortcuts.
- **Punch In / Punch Out (IST):** Dedicated screen with Indian Standard Time (`Asia/Kolkata`, UTC+5:30), `12h / 24h` format toggle, live session timer, manual entry option, worker summary tiles, and full data report.
- **All Workers Report:** Consolidated monthly salary sheet showing rate, present/half/absent counts, effective days, overtime, gross salary, advance, and net payable salary.
- **PDF & Print Export:** Export clean A4 portrait attendance cards, landscape all-workers salary sheets, and Punch In/Out reports directly to PDF or print.
- **WhatsApp Share:** Share attendance card snapshots directly on WhatsApp.
- **Gmail Cloud Sync & Drive Backup:** Separate private data per user via Google sign-in (Firebase Firestore), plus optional Google Drive auto backup.
- **App Lock:** Protect local access with **4-digit PIN**, **3×3 Pattern**, or **Fingerprint / Biometric** (WebAuthn on supported HTTPS devices, with PIN/Pattern backup), including auto-lock on open and background return.
- **Local JSON Backup & Restore:** Download and restore complete backups anytime, including attendance and punch logs.
- **Profile & About:** Custom profile photo, account controls, and a clickable **About** modal displaying version (`v5.0`), publisher details, contact Gmail, and usage guide.
- **Offline-Ready PWA:** Installable on Android, iOS, and desktop with Service Worker offline caching.

---

## Punch In / Punch Out (IST)

- Live digital clock locked to **Indian Standard Time (IST • UTC+5:30)**
- Instant switch between **12-hour** and **24-hour** formats
- Running session duration timer and manual punch log entry
- Dedicated **All Data Report** with worker & month filters
- Syncs automatically with Firebase Cloud, Google Drive backup, and local JSON backup

---

## All Workers Report

View every worker's monthly payroll summary in one table—including daily rate, Present / Half / Absent days, effective days, overtime, gross salary, advance, and final net salary—ready to review, print, or export as PDF.

---

## PDF Report

- **Attendance Card PDF:** Individual monthly card with totals and signature lines.
- **Monthly Salary Sheet PDF:** Landscape summary for all workers.
- **Punch Log & Report PDF:** Time-tracking cards and filtered full-data reports.

---

## Cloud Sync & Security

- **Per-Account Privacy:** Signing in with a Gmail account stores each user's data separately under their own Firebase Auth UID (`users/{uid}`).
- **Offline Safe:** Changes are always saved locally first and automatically sync when the connection is restored.
- **Device App Lock:** Supports 4-digit PIN, 3×3 Pattern, and platform Biometric/Fingerprint unlock.

---

## Technology Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES Modules)
- **PWA:** Web App Manifest + Service Worker (`network-first` scripts, offline fallback)
- **Cloud & Auth:** Firebase Authentication (Google Sign-In) & Cloud Firestore
- **Backup & Export:** Google Drive API (OAuth), JSON Backup/Restore, Canvas-based pure-JS A4 PDF generator
- **Security:** Web Crypto SHA-256 salted hashing & WebAuthn platform biometrics

---

## How to Use

1. Open the app and enter your company name, address, and worker details.
2. Mark daily attendance (`P`, `½`, `A`), overtime, `½` All Time entries, or advances.
3. Open the **sidebar menu** to browse the calendar, launch **Punch In / Out (IST)**, toggle card sections, or open **All Workers Report**.
4. Use **Print / PDF** or **WhatsApp Share** to export and share monthly records.
5. Open **Profile & Settings** to sign in with Gmail for Cloud Sync, set up Google Drive Backup, enable **App Lock**, or tap **About** for app details.

---

## Publisher & Contact

- **App Name:** Kgshankar Attendance Card (`Self-Attendance Pro`)
- **Version:** `v5.0`
- **Publisher:** `Kgshankar`
- **GitHub:** [kgshankar876-ops](https://github.com/kgshankar876-ops)
- **Live App:** [kgshankar876-ops.github.io/Self-Attendance-pro](https://kgshankar876-ops.github.io/Self-Attendance-pro/)
- **Email:** [gkatara220@gmail.com](mailto:gkatara220@gmail.com)

---

<p align="center">Built with care for simple, reliable daily attendance & salary management.</p>
