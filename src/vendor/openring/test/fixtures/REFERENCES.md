# Experimental decoder byte-layout references

Pre-implementation research for Phase 5 (HRV, sleep, SpO2 history). These features
are NOT verified against a real device capture in this repo. Every layout below is
marked **CONFIRMED-from-source** or **UNCONFIRMED**. An honest empty result beats
fabricated data — where a layout is uncertain, the parser only handles framing +
no-data and returns empty rather than guessing.

Sources read:
- tahnok `colmi_r02_client/hrv.py` (read in full) — the source of truth for HRV.
- smittytone `RingCLI` Go sources, cloned to `/tmp/ringcli`:
  - `lib/colmi/sleep.go`, `lib/colmi/oxygen.go`, `lib/colmi/commands.go`, `lib/colmi/packet.go`
- puxtril community doc (colmi.puxtril.com/commands) — NOT fetchable from this
  environment; relied on hrv.py + RingCLI source instead.

---

## 1. HRV — command 57 (0x39) — **CONFIRMED-from-source** (tahnok `hrv.py`)

tahnok ships a real, working parser. Layout transcribed from `hrv.py` lines 9-14,
107-152.

- **Command number:** `57` (`0x39`). `CMD_READ_HRV = 57`. **CONFIRMED.**
- **Request:** `make_packet(57, [index])` — index byte selects the day/page. **CONFIRMED.**
- **Split-array response layout** (same pattern as the daily HR log): **CONFIRMED.**
  - index 0 (header): `byte[2] = totalArraySize` (number of data packets),
    `byte[3] = range` (minutes per bucket, e.g. 5 → 288 buckets/day).
  - index 1 (first data packet): `byte[2] = startOffset`, `byte[3..14]` = **12** HRV values.
  - index n ≥ 2: `byte[2..14]` = **13** HRV values.
- **Sentinel rule:** `0x00` and `0xFF` both mean "no reading" → `null` (Python `None`),
  **never `0`** — 0 is indistinguishable from a genuine low reading and would corrupt
  any mean/variance. **CONFIRMED** (`_sanitize`, hrv.py:148-152).
- **Out-of-order guard:** the parser tracks `_next_index`; if an incoming packet's
  index byte != the expected next index it resets and raises
  `"HRV packet out of order: expected index {e}, got {g}"`. **CONFIRMED** (hrv.py:118-121).
- **No-data:** index byte `255` → error response → NoData; also `totalArraySize == 0`
  at the header → NoData. **CONFIRMED** (hrv.py:111-128).
- **Accuracy caveat (from hrv.py docstring):** the ring exposes a firmware-computed
  HRV *proxy* (one byte per bucket), NOT beat-to-beat R-R intervals. It is a relative
  trend, not clinical RMSSD in ms. **CONFIRMED** (hrv.py:16-21).

This is the best-supported experimental feature and is ported faithfully.

---

## 2. Sleep — read over the **Big Data channel** / stage encoding CONFIRMED-from-source

> **Sleep is NOT a 16-byte UART command.** The earlier `CMD_READ_SLEEP = 68`
> (`0x44`) guess did NOT appear anywhere in the RingCLI source and has been
> removed. openring now reads sleep the way RingCLI does: a 6-byte Big Data
> "data request" (`0xBC` magic, dataId `0x27`/39) whose fragmented response is
> reassembled (`BigDataReassembler`) and decoded by `parseSleepPayload`. The
> Big Data GATT addressing (the DE5B UUIDs in `src/protocol/bigData.ts`) is still
> UNVERIFIED on this firmware and must be confirmed against a device probe.

**How RingCLI actually requests sleep (CONFIRMED, but a DIFFERENT mechanism):**
RingCLI reads sleep over a separate **data UART** characteristic using a 6-byte
"data request" packet, NOT the normal command packet:
`packet.go:58-68 MakeDataPacket` → `[0xBC(magic), reqId, 0x00, 0x00, 0xFF, 0xFF]`.
The sleep request ID is `DATA_REQUEST_ID_SLEEP = 0x27` (39), `commands.go:24`.
The response header echoes the id in `packet[1]` (`sleep.go:44` checks
`packet[1] == DATA_REQUEST_ID_SLEEP`). So the meaningful identifier is
**0x27 over the Big Data channel** — which is exactly what openring now sends
(`bigDataRequestPacket(BIG_DATA_SLEEP_ID)`).

**Sleep stage encoding — CONFIRMED-from-source** (`sleep.go:30-118`, `commands.go:31-43`).
A sleep phase is a 2-byte pair `[Type, Duration]` (`sleep.go:84-91`):
- `Type`: `0x00` no-data, `0x01` error, `0x02` light, `0x03` deep, `0x04` REM,
  `0x05` awake. **CONFIRMED** (`commands.go:31-43`, `GetSleepType`).
- `Duration`: minutes in that phase (single byte). **CONFIRMED.**

Day/period framing per `sleep.go:62-95` (**CONFIRMED layout, but see "unclear" note**):
- `packet[6]` = number of days available.
- Each day record starts at index 7: `[daysPrevious, recordByteLen, startLSB, startMSB,
  endLSB, endMSB, (Type,Duration)...]`.
  - `daysPrevious` (`packet[index]`): days before today this record is for.
  - `recordByteLen` (`packet[index+1]`): `dataCount = (recordByteLen - 4) >> 1` phase pairs.
  - `start` = `packet[index+3]<<8 | packet[index+2]` = minutes past midnight (sleep start).
  - `end` = `packet[index+5]<<8 | packet[index+4]` = minutes past midnight (sleep end).
  - then `dataCount` `[Type, Duration]` pairs.

**Confirmed against a device capture:**
- Big Data GATT addressing — service `DE5BF728-D711-4E47-AF26-65E3012A5DC7`, write
  char `DE5BF72A-…`, notify char `DE5BF729-…` (see `src/protocol/bigData.ts`).
- All-history request framing — the 7-byte request carries a trailing `0xFF` day
  selector so a single pull returns every retained night, not just the latest.
- Multi-night record stride — `curDayBytes` counts the bytes AFTER the 2-byte
  `[daysAgo, curDayBytes]` prefix, so the next record begins at `p + 2 + curDayBytes`.
- Phantom/padding records (zero stages, garbage future-dated start/end) are dropped.

**Still treated leniently (matches RingCLI):**
- CRC handling: RingCLI comments `// Ignore CRC for now` (`sleep.go:48-54`,
  `oxygen.go:61-66`); `BigDataReassembler` is length-only and does not gate on a CRC.

`parseSleepPayload` decodes the reassembled Big Data payload into `daysAgo` +
signed start/end minutes + `[stage, durationMin]` spans. The byte layout and
multi-night stride are covered by `test/sleep.test.ts`.

---

## 3. SpO2 history — read over the **Big Data channel** (dataId `0x2A`)

> **SpO2 history is read over the Big Data channel**, the same transport as sleep —
> a `0xBC` request with dataId `0x2A` (42), NOT a 16-byte command packet. The
> transport and the day-record layout below are confirmed against a device capture.

**Mechanism (matches RingCLI):** RingCLI reads SpO2 over its data UART with
`MakeDataPacket`, request id `DATA_REQUEST_ID_OXYGEN = 0x2A` (42), `commands.go:25`;
the response header checks `packet[1] == DATA_REQUEST_ID_OXYGEN` (`oxygen.go:51`).
openring sends `bigDataRequestPacket(BIG_DATA_SPO2_ID)` and decodes the reassembled
payload with `parseSpo2Payload`.

**SpO2 day-record layout — CONFIRMED** (`oxygen.go:33-108` + device capture):
- The payload is one or more **49-byte day records** concatenated.
- Each record: byte[0] = `daysAgo` (0 = today), then **24 hourly** `[Maximum, Minimum]`
  byte pairs across bytes[1..48] (`oxygen.go:93-104`). Slot `s` → `bytes[1+s*2]` = max,
  `bytes[1+s*2+1]` = min; slot `s` is hour `s` of the day (`s*60` min from midnight).
- The 48 value bytes are **24 max/min pairs, not 48 individual samples** — reading
  them as 48 samples double-counts.
- A `0/0` pair means "no reading that hour" and is skipped.

`parseSpo2Payload` decodes every 49-byte record with its own `daysAgo` into flat
`{daysAgo, slot, spo2Min, spo2Max}` samples; covered by `test/spo2.test.ts`.

---

## Summary of confirmation status

| Feature | Command/id | Status |
|---|---|---|
| HRV | 57 (0x39) | **CONFIRMED** (tahnok hrv.py) — full parser ported |
| HRV split-array layout + sentinels + ordering | — | **CONFIRMED** (hrv.py) |
| HRV slot-based timing (midnight + slot*range) | — | **CONFIRMED** — `hrvWithTimes` anchors to day midnight |
| Sleep transport | Big Data `0x27` | **CONFIRMED** (device capture) — GATT addressing + all-history request |
| Sleep stage encoding (light/deep/rem/awake) | 0x02-0x05 | **CONFIRMED** (RingCLI commands.go + capture) |
| Sleep multi-night stride + phantom-night drop | — | **CONFIRMED** (device capture) |
| SpO2 transport | Big Data `0x2A` | **CONFIRMED** (device capture) |
| SpO2 day-record 24×[max,min] pair layout | — | **CONFIRMED** (RingCLI oxygen.go + capture) |
