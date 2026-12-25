# GOR Check

**Does the gas rate in your export match the ratio on the same row?** Check oil and total-liquid rate bases independently of gas–oil ratio (GOR) and gas–liquid ratio (GLR).

[Open the worksheet](https://4onv.github.io/gor-check/) · [Download the offline HTML](https://github.com/4onv/gor-check/releases/latest/download/index.html) · [Get the CLI and examples](https://github.com/4onv/gor-check/releases/latest)

![Synthetic production records with a gas rate that matches the other denominator](preview.png)

## A 90,000 Sm³/day difference

A well produces 1,000 Sm³/day of liquid at 45% water cut. That leaves 550 Sm³/day of oil. If the reported ratio is 200, its denominator matters.

| Interpretation | Calculation | Expected gas |
|---|---:|---:|
| GOR | 200 × 550 oil | 110,000 Sm³/day |
| GLR | 200 × 1,000 total liquid | 200,000 Sm³/day |

The synthetic opening record declares GOR but reports 200,000. It fits the alternative calculation, 81.818% above the declared prediction. Inspect the source before editing. A matching number alone cannot identify the cause.

Select **Load table → Published example → Check table**. The [reference CSV](reference.csv) expresses the oil, water and gas rates in [NeqSim-Colab #622](https://github.com/EvenSol/NeqSim-Colab/issues/622) four ways. Every row yields 110,000 Sm³/day. The two equivalent ratios are GOR 200 and GLR 110. This checks the reported volume arithmetic only. No simulator, fluid composition or mass conversion was used.

## Audit an export

1. Paste an unquoted CSV or spreadsheet range with the eight headers, or load a CSV/TSV file. Use consistent standard conditions and time periods within each row. Computation stays in the browser.
2. Set the tolerance for your data. The default 1% is illustrative. Filter to rows that need review, then select an ID to see the liquid split and both predictions.
3. Use **Edit row** to test a correction in memory. **Save inputs** writes a normalized CSV you can reopen. **CSV** and **JSON** export the full report, including filtered-out rows. The browser includes the sample or import label. Printing respects your current filter.

Open the release HTML alone for offline use. A source checkout needs `gor.js` next to `index.html`.

### Input contract

These [synthetic records](synthetic.csv) include two denominator mistakes, one unique match, a mismatch, an ambiguous reading and missing gas.

```csv
id,units,rate_basis,rate,water_pct,ratio_basis,ratio,gas
West-14,metric,LIQ,1000,45,GOR,200,200000
West-15,metric,OIL,550,45,GLR,110,60500
West-16,metric,LIQ,800,20,GOR,100,64000
East-1,field,OIL,250,50,GOR,600,132000
East-2,field,LIQ,460,0,GLR,800,368000
East-3,field,LIQ,400,60,GOR,700,
```

| Field | Meaning |
|---|---|
| `id` | Unique, case-sensitive record ID. Use a well and timestamp if needed. Start with an ASCII letter or digit. Letters, digits, spaces and `._()-` are allowed, up to 48 characters. |
| `units` | `metric` uses Sm³/day and Sm³/Sm³. `field` uses STB/day liquid, scf/day gas and scf/STB. Convert thousands or millions first. Unit labels never rescale numbers. |
| `rate_basis`, `rate` | `OIL` for oil alone or `LIQ` for oil plus water. Rate must be positive. |
| `water_pct` | Water as a percentage of total liquid by volume. Enter 45 for 45%. At 100% only LIQ with GLR is defined. |
| `ratio_basis`, `ratio` | `GOR` means gas per oil volume. `GLR` means gas per total liquid volume. |
| `gas` | Independently reported gas rate, or blank if unavailable. Keep the final separator when blank. Zero is a reading. |

Use 1–2,000 rows up to 250 kB. Use nonnegative plain decimals up to 12 integer and 6 fractional digits. Header names and order are fixed. A malformed row rejects the table. Treat record IDs as text in spreadsheets to preserve leading zeros.

### Decision rules

Let w be water cut divided by 100. Oil = liquid × (1 − w). With oil as input, recover liquid by dividing oil by (1 − w). Multiply the ratio by the declared denominator, then test the **same numeric ratio** against the other denominator. This is distinct from converting a ratio while preserving gas rate.

For each prediction P, the test is |reported − P| ≤ P × tolerance / 100. Equality passes. Tolerance accepts 0–100%. The signed difference percentage uses the declared prediction. A zero prediction requires exact zero and has no relative difference. The exported equivalent GOR and GLR use the declared prediction. An undefined ratio stays blank.

| Status | Meaning |
|---|---|
| `match` | Declared prediction fits and the alternative fails or is undefined. |
| `other-basis` | Only the alternate denominator fits. Check the label, unit scale and upstream calculation. |
| `ambiguous` | Both fit, including equal denominators at zero water cut. |
| `mismatch` | Neither available prediction fits. |
| `missing` | Gas was left blank. Neither comparison was made. |

Decisions use exact integer fractions. JSON decimal values are strings rounded for reporting. The worksheet rounds further for readability. Use flags for decisions near boundaries. This tool checks consistency within each row. It cannot establish measurement accuracy, diagnose a simulator, reconcile gas lift injection, or convert actual gas volumes to standard conditions.

## Check a possible thousand-fold gas scale error

Choose **Load table → Synthetic scale errors → Check table** or run `node gor.js scale.csv 0` (exit 1). The first [synthetic record](scale.csv) reports 150 against a prediction of 150,000 scf/day. Multiplying the reported gas by 1,000 fits GOR. The third row would fit GLR after the same rescaling, which also raises a denominator question.

For positive mismatches, the worksheet independently checks reported gas × 1,000 and ÷ 1,000 against both predictions at the current tolerance. The CSV and JSON fields `gasTimes1000` and `gasDiv1000` name the matching basis (GOR, GLR or both). A blank CSV field or JSON null means no hint. The raw gas value, status and exit code are unchanged. Verify the export header, time basis and standard conditions before editing. The numbers alone cannot identify which input was scaled.

## Command line

Node.js 22 or 24. No packages required.

```sh
node gor.js reference.csv 0
node gor.js synthetic.csv 1 --csv > findings.csv
node --test
```

Run tests from a checkout. Use `node gor.js INPUT [TOLERANCE_PERCENT] [--csv]`. The default output is JSON. Exit **0** means every row uniquely matches the declared basis. Exit **1** means inspect the report, as expected for the synthetic example. Exit **2** indicates a file, usage or input error.

[Research and alternatives](docs/research-2026-12-22.md) · [MIT license](LICENSE)
