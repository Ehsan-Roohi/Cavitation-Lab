# Tests next to the results of the page

The data of the window "Against measurements" on the hydrofoil page and on the page of disk, cone and cylinder. The window itself is `measured-charts.js` in the folder of the lab.

- `page-naca-4412.json`: what the hydrofoil page gives for NACA 4412 at the nine angles of the tests of Kermeen (1956) and at 8 degrees, 880 cases. `run-naca-4412.cjs` calculates such rows.
- `page-disk.json`: what the other page gives for a disk, 28 cases. `run-disk.cjs` calculates such rows.
- `../disk-ventilated-2024/`: five air cavities behind a disk, measured in 2024, and what the page gives for them (`measured.json`, `calculated.json`).
- `naca-4412-reduced-angle.json`: the same solver at 6.05 and 6.95 degrees, where its lift without a cavity is the one measured at 10 and 12 degrees, 44 cases. Only for a paragraph of `../cavity-panel-experiments.html`, not for the window.
- `make-data.py` puts these results and the other stored tests (`../cavity-panel/experiments/kermeen-1956.json`, `../drag-measurements.json`) into the line `DATA` of `measured-charts.js`.

The measured values are those of the three stored files. Only the cavity sizes of Waid (1957) stand in `make-data.py` itself; they are the ones of `../c1-waid-experiment.html`.

After a change of a solver: calculate the rows again with the two programs, then

    python make-data.py
    node ../test-measured-charts.cjs

The test compares the data with the files, calculates some of the results again and checks what every chart, table and caption holds.
