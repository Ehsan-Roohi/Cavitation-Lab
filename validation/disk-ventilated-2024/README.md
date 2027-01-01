# Air cavities behind a disk, test of 2024

The data of `../disk-ventilated-2024.html`.

- `measured.json`: five measured cavities of Kamali, Erfanian and Pasandidehfard (2024), read from two figures of their paper. The paper itself is not here; the file has the link.
- `calculated.json`: the same five cavities from the solver of the disk page (`../measured-charts/run-disk.cjs`) and from `disk-tunnel.cjs`, with the checks of that program.
- `disk-tunnel.cjs`: the cavity behind a disk between the walls of a round tunnel. A check for this page, not a solver of the lab.
- `make-figures.py`: draws the two charts from the stored values (Matplotlib).

After a change of the disk solver: calculate the rows again, put them into `calculated.json`, then

    python make-figures.py
    node ../test-disk-2024.cjs

The test names every number of the page that has to change.
