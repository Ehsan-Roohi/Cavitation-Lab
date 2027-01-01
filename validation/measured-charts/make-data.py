"""Writes the line DATA of measured-charts.js from the stored tests and the stored results of the page's own solvers.
No number is typed here except the sizes measured by Waid (1957), which are in validation/c1-waid-experiment.html, and the two published cone formulas.
The five air cavities of 2024 come from validation/disk-ventilated-2024: tests from measured.json, results of the disk page at the same sigma and in between from calculated.json and page-disk.json.
   python make-data.py          validation/test-measured-charts.cjs checks the result"""
import json, math, os, re
here = os.path.dirname(os.path.abspath(__file__))
read = lambda *p: json.load(open(os.path.join(here, *p), encoding='utf-8'))
kermeen, page, drag = read('..', 'cavity-panel', 'experiments', 'kermeen-1956.json'), read('page-naca-4412.json')['rows'], read('..', 'drag-measurements.json')

# NACA 4412: tests [sigma, CL, CD, CM], cavity ends [sigma, x/c], page [sigma, CL, CD, CM, end, type]. One drag value the report's text layer shows far below its neighbours is left out.
left_out = {('-2', .518, 2)}
foil = {}
for angle in sorted(page, key=float):
    d = foil[angle] = {}
    if angle in kermeen['runs']:
        d['tests'] = [[v if (angle, row[0], i) not in left_out else None for i, v in enumerate(row)] for row in sorted(kermeen['runs'][angle], key=lambda r: r[0])]
    ends = [[p['sigma'], p['l_over_c']] for p in kermeen['cavity_length']['points'] if '%g' % p['alpha'] == angle]
    if ends:
        d['ends'] = ends
    d['page'] = [[r[0], None, None, None, None, '-'] if r[1] == '-' else [r[0], r[3], r[4], r[5], r[2] if r[2] is None else round(r[2], 3), r[1]] for r in page[angle]]

# Disk: each experiment one mean of C_D/(1 + sigma). The published chart goes to sigma 0.72; how far the tests above 0.4 go is not reported.
disk = {'page': read('page-disk.json')['rows'], 'formula': .82,
        'drag': [{'sigma': [0, .4], 'open': False, 'values': list(map(list, drag['disk']['sigma_up_to_0.4'].items()))},
                 {'sigma': [.4, .72], 'open': True, 'values': list(map(list, drag['disk']['sigma_above_0.4'].items()))}],
        'size': [[.1312, .885, 5.12], [.1417, .840, 5.78], [.1536, .801, 4.29], [.1718, .752, 4.02]]}

# Air cavities of 2024: [sigma, L/d, Dmax/d], tests and page. A list of its own: the mean of the drag above is taken over the rows of page-disk.json.
measured, own = read('..', 'disk-ventilated-2024', 'measured.json')['rows'], read('..', 'disk-ventilated-2024', 'calculated.json')['page']
rows = {r[0]: r for r in disk['page'] + own['rows'] + own['more rows, for the lines of the figures'] if .2 <= r[0] <= .55}
disk['air'] = {'tests': sorted([r[1], r[2], r[3]] for r in measured), 'page': [[s, round(2 * rows[s][3], 4), round(1 + 2 * rows[s][2], 4)] for s in sorted(rows)]}

# Cones: C_D = a + b sigma, measured and by the two drag formulas of the page (Semenenko Eq. 36; Reichardt Eqs. 29-30, full angle 120 degrees or more).
cone = []
for line in drag['cone']['lines']:
    full = round(2 * line['half_angle'], 1); a = full / 360
    c = {'angle': full, 'test': [line['intercept'], line['slope']], 'semenenko-36': [round(.5 + 1.81 * (a - .25) - 2 * (a - .25) ** 2, 5), round(.524 + .672 * a, 5)]}
    if full >= 120:
        b = round(.13 + math.sqrt(.0036 * full - .1719), 5); c['reichardt-29-30'] = [b, b]
    cone.append(c)

data = json.dumps({'unsteady': [.75, 4 / 3], 'foil': foil, 'disk': disk, 'cone': cone}, ensure_ascii=False, separators=(',', ':'))
path = os.path.join(here, '..', '..', 'measured-charts.js')
text = open(path, encoding='utf-8', newline='').read()
text, n = re.subn(r'(?m)^  const DATA=.*;$', lambda m: '  const DATA=' + data + ';', text)
assert n == 1, n
open(path, 'w', encoding='utf-8', newline='').write(text)
print('DATA', len(data), 'characters,', {k: len(v['page']) for k, v in foil.items()})
