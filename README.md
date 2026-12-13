# Battery Design Studio

Browser-based tool to design and simulate a solar-charged LFP battery pack (base design: 4S5P, 12.8 V, 30 Ah, 384 Wh).

Team **Byte Me If You Can**: Anjali Bisht and Siddheshwari Sahu (Teliport Season 4).

## Features
- 3D pack view, pack circuit and circuit lab
- 24-hour electrical, SOC, thermal and cost simulation
- Requirement checks R1–R10 (Pass / Warn / Fail) and design comparison
- SPICE (ngspice) netlist export and PyBaMM cross-check script
- NREL SAM hourly profile import

## Run
Open `index.html` in a browser (internet needed for three.js and fonts). No build step.

## Data (`data/sam/`, exported from NREL SAM)
| File | Contents |
|---|---|
| `sam_hourly_pv_power.csv` | Hourly PV output, 8760 rows (kW) |
| `sam_battery_soc.csv` | Hourly battery state of charge (%) |
| `sam_monthly_energy.csv` | Monthly AC energy (kWh) |
| `sam_annual_summary.csv` | Annual energy (749 kWh), irradiance, capacity factor |

To use: Load & Solar tab, upload the hourly PV file, then set PV scale factor to about 0.32 (160 W studio array / about 0.5 kW SAM array). Then upload the SOC file as the reference and compare.

## Limitations
Preliminary design and education only. Results are model estimates with assumed thermal, cost and 20 Ah cell values. No lab validation has been done. The SAM SOC comparison is meaningful only if SAM's battery and load settings match the studio's.
