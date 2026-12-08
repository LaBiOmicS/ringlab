<p align="center">
  <img src="public/ringlab.svg" width="72" height="72" alt="RingLab logo" />
</p>

<h1 align="center">RingLab</h1>

<p align="center">
  <b>Turn a $20 smart ring into a biosignal lab.</b><br />
  Live heart rate, SpO₂, raw PPG and motion from Colmi smart rings, straight from your browser.<br />
  No app, no account, no cloud.
</p>

<p align="center">
  <a href="https://labiomics.github.io/ringlab/"><b>Website</b></a> ·
  <a href="https://labiomics.github.io/ringlab/app/"><b>Open the app</b></a> ·
  <a href="ROADMAP.md">Roadmap</a> ·
  English · <a href="#español">Español</a> · <a href="#português">Português</a>
</p>

> **Alpha.** Everything is tested against a simulated ring and a hardware-free protocol suite; validation on real
> rings is in progress. RingLab is a research and education tool, **not a medical device**, and is **not affiliated
> with Colmi**.

## What it does

| Module | What you get |
|---|---|
| **Monitor** | Live HR, SpO₂ and (experimental) temperature computed by the ring firmware, HR trend, raw PPG trace, battery. |
| **Signals** | Raw PPG, SpO₂ optical channel and 3-axis accelerometer on ECG-style traces; stream statistics (rate, jitter, loss); PPG analysis (zero-phase band-pass, beat detection with automatic polarity, template-matching SQI, HR, SDNN/RMSSD, respiratory rate from amplitude and interval modulation). |
| **Feasibility test** | Measures what each ring and firmware really delivers (rates, loss, quality) and keeps a comparison table. |
| **Sessions** (research mode) | One or several rings at once, pseudonymous participant ID, guided protocols (rest, paced breathing with a visual guide, orthostatic, exercise), event markers with keyboard shortcuts, EMA self-report. Export as a ZIP with tidy CSV, events, method notes, **EDF** and **WFDB** per ring. |
| **History** | Sync the ring's stored HR log, steps, HRV index, sleep stages and SpO₂ into IndexedDB; 24 h / 7 / 30-day charts and CSV. |
| **Calibration** | Six-position accelerometer calibration against gravity (offset, gain, residual error), saved per ring and applied to traces and exports. |
| **Device** | Model detection, firmware, HR-logging interval, find ring, set clock, reboot; full JSON backup and restore. |
| **Assistant** | Gemini Nano (Chrome's on-device model) explains a computed 7-day summary. Feature-detected; nothing leaves the computer. |

Also: automatic reconnection, interface in English, Spanish and Brazilian Portuguese, light and dark themes,
installable PWA (works offline), Chrome extension package, and a built-in **ring simulator** (clearly labeled
SIMULATED) to explore the app without hardware.

### Known limits

- Timestamps are browser arrival times, not sensor sampling times; EDF/WFDB are linearly resampled to 25 Hz.
- At the ring's ~25 Hz, SDNN/RMSSD are experimental (≥ 50 Hz recommended). Respiratory rate needs ≥ 120 s and is
  reported as reliable only when both estimators agree.
- HRV in the History is the firmware's own index, not clinical RMSSD. Sleep and SpO₂ history need the Big Data
  channel, which not every firmware exposes.

## Requirements

- Chrome, Edge or Opera on desktop (Windows, macOS, Linux, ChromeOS) or Android. Web Bluetooth is not available
  on iOS, Firefox or Safari.
- A Colmi ring that uses the **QRing** app: R02, R03, R06, R07, R08, R09, R10, R11, R12 or Ring 2 Pro.
  Rings sold with SmartHealth or Da Rings use other protocols and are not supported.
- The ring connects to one device at a time: turn off Bluetooth on the phone that uses QRing before pairing.

## Install

- **Web**: open <https://labiomics.github.io/ringlab/app/>; Chrome offers "Install app" in the address bar.
- **Chrome extension**: download [`ringlab-extension.zip`](https://labiomics.github.io/ringlab/ringlab-extension.zip),
  unzip it, open `chrome://extensions`, enable Developer mode and choose "Load unpacked".

## Development

```bash
npm install
npm run dev      # http://localhost:5173 (landing) and /app/ (web app)
npm test         # vitest: protocol, DSP, exporters, calibration, storage and simulator integration
npm run build    # static site in dist/, extension in dist-extension/ and dist/ringlab-extension.zip
npm run preview  # serve dist/
```

| Path | What |
|---|---|
| `index.html`, `src/site/` | Landing page (English, Spanish, Brazilian Portuguese) |
| `app/index.html`, `src/app/` | Web app: shell, views, i18n (`messages.ts`), canvas traces |
| `src/lib/ble/` | Web Bluetooth connection (serialized writes, auto-reconnect) and the ring simulator |
| `src/lib/ring/` | High-level ring API and history sync |
| `src/vendor/openring/` | QRing commands and decoders from robinojw/openring (MIT), with their tests |
| `src/lib/dsp/` | Resampling, Butterworth/filtfilt, FFT, PPG beats, SQI, respiration |
| `src/lib/export/`, `src/lib/session/` | EDF, WFDB, session ZIP |
| `src/lib/calibration/` | Six-position accelerometer calibration |
| `src/lib/store/`, `src/lib/state/` | IndexedDB storage, device manager, session recorder |
| `src/lib/ai/` | Gemini Nano (Prompt API) wrapper |

Every push to `main` runs the tests and deploys to GitHub Pages (`.github/workflows/deploy.yml`).

## Credits

RingLab started as a rewrite of [KpG782/colmi-ring-webapp](https://github.com/KpG782/colmi-ring-webapp) (MIT)
and builds on the open work of
[tahnok/colmi_r02_client](https://github.com/tahnok/colmi_r02_client),
[DavidWAbrahams/ha-colmi-ble](https://github.com/DavidWAbrahams/ha-colmi-ble),
[saksham2001/PulseLoopiOS](https://github.com/saksham2001/PulseLoopiOS) (CC-BY-4.0),
[robinojw/openring](https://github.com/robinojw/openring) (MIT, protocol code vendored in `src/vendor/openring`),
[smittytone/RingCLI](https://github.com/smittytone/RingCLI) and
[edgeimpulse/example-data-collection-colmi-r02](https://github.com/edgeimpulse/example-data-collection-colmi-r02).
Colmi is a trademark of its owner.

## License

[MIT](LICENSE).

---

## Español

**RingLab** convierte un anillo inteligente Colmi de 20 dólares en un laboratorio de bioseñales: frecuencia cardíaca,
SpO₂, PPG crudo y movimiento en tiempo real, directamente en el navegador, sin app, sin cuenta y sin nube.
Incluye análisis de PPG (FC, calidad de señal, respiración), sesiones de investigación con exportación EDF/WFDB,
historial local, calibración del acelerómetro, un simulador y un asistente local con Gemini Nano.
Funciona en Chrome, Edge y Opera (computadora y Android). Es una herramienta de investigación y educación, no un
dispositivo médico. [Sitio web](https://labiomics.github.io/ringlab/?lang=es) ·
[Abrir la app](https://labiomics.github.io/ringlab/app/).

## Português

**RingLab** transforma um anel inteligente Colmi de US$ 20 num laboratório de biossinais: frequência cardíaca,
SpO₂, PPG bruto e movimento em tempo real, direto no navegador, sem app, sem conta e sem nuvem. Inclui análise de
PPG (FC, qualidade do sinal, respiração), sessões de pesquisa com exportação EDF/WFDB, histórico local, calibração
do acelerômetro, um simulador e um assistente local com Gemini Nano. Funciona no Chrome, Edge e
Opera (computador e Android). É uma ferramenta de pesquisa e ensino, não um dispositivo médico. O planejamento
detalhado está em [ROADMAP.md](ROADMAP.md). [Site](https://labiomics.github.io/ringlab/?lang=pt-BR) ·
[Abrir o app](https://labiomics.github.io/ringlab/app/).
