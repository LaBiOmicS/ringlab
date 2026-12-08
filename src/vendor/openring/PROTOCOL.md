# openring — Protocol Reference

Command reference for the Colmi R02 family. Tiers:

- **HIGH** — stable, fixture-tested, exported from `openring`.
- **EXPERIMENTAL** — in `openring/experimental`; wire format may be unconfirmed; may change.
- **DEFERRED** — deliberate omission; not implemented.

Sources: **tahnok** = [colmi_r02_client](https://github.com/tahnok/colmi_r02_client) (Python); **RingCLI** = [smittytone/RingCLI](https://github.com/smittytone/RingCLI) (Go); **puxtril** = [colmi.puxtril.com](https://colmi.puxtril.com/commands).

| Command | Cmd # | Tier | Source | Status |
|---|---|---|---|---|
| Packet framing | — | HIGH | all | Verified (fixture-tested + real capture) |
| Set time | 1 | HIGH | tahnok | Verified (fixtures) |
| Battery | 3 | HIGH | tahnok | Verified (fixtures) |
| HR log | 21 | HIGH | tahnok | Verified against real 288-sample device capture |
| HR-log settings | 22 | HIGH | tahnok | Verified (fixtures) |
| Steps / activity | 67 | HIGH | tahnok | Verified (fixtures) |
| Real-time HR | 105 | HIGH | tahnok | Verified (fixtures) |
| Real-time SpO2 | 106 | HIGH | tahnok | Verified (fixtures) |
| Reboot | 8 | HIGH | tahnok | Verified |
| Find / blink LED | 16 | HIGH | tahnok | Verified |
| HRV (daily) | 57 | EXPERIMENTAL | tahnok hrv.py | Ported faithfully. Firmware HRV proxy (relative trend per bucket) — not clinical RMSSD / R-R intervals. Slot-based timing: anchor each sample to day midnight + `slot * range` min (see `hrvWithTimes`). |
| Sleep | Big Data `0x27` | EXPERIMENTAL | RingCLI + device capture | Read over the **Big Data channel** (not a 16-byte command): a `0xBC` request, dataId `0x27`/39, fragmented response reassembled by `BigDataReassembler` and decoded by `parseSleepPayload`. GATT addressing + all-history request framing **verified on-device**. Stage encoding (light/deep/REM/awake) confirmed; multi-night decode (record stride, phantom-night drop) verified. |
| SpO2 history | Big Data `0x2A` | EXPERIMENTAL | RingCLI + device capture | Read over the **Big Data channel**: dataId `0x2A`/42, decoded by `parseSpo2Payload`. Payload is one or more 49-byte day records, each = 1 `daysAgo` byte + 24 hourly **(max, min) byte pairs** (not 48 samples). Layout + multi-day decode **verified on-device**. |
| Stress / pressure | 55 | DEFERRED | puxtril | Not implemented — no validation path. |
| Weather push | 26 | DEFERRED | puxtril | Not implemented — app→ring push, out of scope. |
| Alarm push | 36 / 40 | DEFERRED | puxtril | Not implemented — app→ring push. |
| Music control push | 28 | DEFERRED | puxtril | Not implemented — app→ring push. |
| Camera remote push | 2 | DEFERRED | puxtril | Not implemented — app→ring push. |
| Real-time blood pressure | 105 | DEFERRED | tahnok | Not implemented — unreliable per upstream. |
| Real-time ECG | 105 | DEFERRED | tahnok | Not implemented — unreliable per upstream. |
| Real-time blood sugar | 105 | DEFERRED | tahnok | Not implemented — unreliable per upstream. |

---

Deferred features are deliberate omissions, not oversights. Experimental features stay in `openring/experimental` until their decoders have broad fixture coverage; sleep and SpO2 now have their Big Data transport and byte layout confirmed against a real device capture. See `test/fixtures/REFERENCES.md` for the byte-level research notes underlying each experimental entry.
