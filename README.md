# Stockfish 19 Pro

Try asking Claude how to compile it into an APK, I can't upload the APK because it's too big


An offline Android chess analysis and playing application powered by the **Stockfish 19 Native C++ (ARM64)** engine and a Grandmaster-level opening database.

## Key Features

* **Native ARM64 Engine:** Powered by the C++ Stockfish 19 binary (`libstockfish.so`) with a full NNUE neural network (109 MB / `SFNNv16`) delivering 3600+ Elo calculation strength.
* **Instant Opening Book:** Polyglot database (`book.bin`) containing 7,982 unique positions from 3,332 official opening variations (ECO `A00`–`E99`).
* **Opening & Checkmate Detection:** Real-time display of ECO codes, opening variation names, and forced checkmate predictions (`Mate-in-X`).
* **Minimalist Interface:** Responsive 1:1 chessboard with smooth piece animations, Undo, and Skip Turn controls.
* **100% Offline:** All evaluations run locally on the device processor without requiring an internet connection.

## Project Structure

```text
s19pro/
├── index.html
├── style.css
├── assets/
│   ├── book.bin
│   ├── openings.js
│   └── chess.min.js
└── lib/
    └── arm64-v8a/
        └── libstockfish.so

License & Copyright Attribution
This project is distributed under the GNU General Public License v3.0 (GPLv3) to comply with the licensing terms of the core engine:
 * Stockfish 19: Open-source chess engine by the Stockfish Team — licensed under GNU GPLv3.
 * Opening Database: Compiled from the public Lichess Chess Openings catalog — public domain (CC0 1.0).
 * chess.js: Chess move validation library by Jeff Hlywa — licensed under BSD-2-Clause.
Stockfish 19 Pro (s19pro) — Bahasa Indonesia
Aplikasi analisis dan permainan catur Android offline berbasis mesin Stockfish 19 Native C++ (ARM64) yang dilengkapi dengan database pembukaan tingkat Grandmaster.
Fitur Utama
 * Engine Native ARM64: Menggunakan biner C++ Stockfish 19 (libstockfish.so) dengan jaringan saraf NNUE penuh (109 MB / SFNNv16) untuk performa kalkulasi di atas 3600+ Elo.
 * Opening Book Instan: Database Polyglot (book.bin) berisi 7.982 posisi unik dari 3.332 variasi pembukaan resmi (ECO A00–E99).
 * Deteksi Opening & Skakmat: Menampilkan kode ECO, nama variasi pembukaan, serta prediksi skakmat pasti (Mate-in-X) secara real-time.
 * Antarmuka Minimalis: Papan catur responsif rasio 1:1 dengan animasi bidak, fitur Undo, dan Skip Turn.
 * 100% Offline: Seluruh kalkulasi berjalan secara lokal di prosesor perangkat tanpa memerlukan koneksi internet.
Lisensi & Atribusi Hak Cipta
Proyek ini didistribusikan di bawah lisensi GNU General Public License v3.0 (GPLv3) untuk mematuhi ketentuan distribusi mesin utama yang digunakan:
 * Stockfish 19: Mesin catur open-source oleh Tim Stockfish — dilisensikan di bawah GNU GPLv3.
 * Database Opening: Disusun dari katalog publik Lichess Chess Openings — domain publik (CC0 1.0).
 * chess.js: Pustaka validasi aturan catur oleh Jeff Hlywa — dilisensikan di bawah BSD-2-Clause.


