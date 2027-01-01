"""Draws length.png/.pdf and diameter.png/.pdf for ../disk-ventilated-2024.html.   python make-figures.py   (Matplotlib)
Measured: measured.json (2024) and the four cavities of Waid (1957) in ../measured-charts/make-data.py. Calculated: ../measured-charts/page-disk.json and calculated.json."""
import json, os, re
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.ticker import MultipleLocator
here = os.path.dirname(os.path.abspath(__file__)); at = lambda *p: os.path.join(here, *p); read = lambda *p: json.load(open(at(*p), encoding='utf-8'))
measured, calculated = read('measured.json'), read('calculated.json')
page = sorted({r[0]: r for r in read('..', 'measured-charts', 'page-disk.json')['rows'] + calculated['page']['rows'] + calculated['page']['more rows, for the lines of the figures']}.values()); tunnel = calculated['tunnel']['rows']
waid = json.loads('[' + re.search(r"'size': \[(.*)\]\}", open(at('..', 'measured-charts', 'make-data.py'), encoding='utf-8').read())[1].replace('[.', '[0.').replace(' .', ' 0.') + ']')
BLUE, RUST, INK = '#075eb7', '#b4500f', '#172536'
plt.rcParams.update({'font.size': 12, 'axes.labelsize': 13, 'legend.fontsize': 11.5, 'axes.edgecolor': '#8a8a8a', 'axes.linewidth': .8, 'xtick.color': INK, 'ytick.color': INK, 'axes.labelcolor': INK, 'text.color': INK, 'axes.grid': True,
                     'grid.color': '#e7e7e7', 'grid.linewidth': .6, 'axes.axisbelow': True, 'lines.linewidth': 2, 'legend.frameon': False, 'pdf.fonttype': 42, 'mathtext.fontset': 'dejavusans', 'figure.facecolor': 'white'})
ring = dict(ls='', mfc='white', mec=INK, mew=1.8, color=INK, zorder=5)

def chart(name, ylabel, xlim, ylim, step, page_value, tunnel_column, draw):
    fig, ax = plt.subplots(figsize=(5.2, 4.3)); fig.subplots_adjust(left=.135, right=.95, bottom=.128, top=.975); inside = lambda s: xlim[0] - .02 <= s <= xlim[1] + .06
    draw(ax)
    ax.plot(*zip(*[(r[0], page_value(r)) for r in page if inside(r[0])]), color=BLUE, label='calculated by the disk page')
    ax.plot(*zip(*[(r[0], r[tunnel_column]) for r in tunnel]), '--', color=RUST, label='the same inside a round tunnel')
    ax.set_xlim(*xlim); ax.set_ylim(*ylim); ax.yaxis.set_major_locator(MultipleLocator(step)); ax.set_xlabel(r'Cavitation number $\sigma$'); ax.set_ylabel(ylabel); h, l = ax.get_legend_handles_labels(); k = sorted(range(len(l)), key=lambda i: not l[i].startswith('measured')); ax.legend([h[i] for i in k], [l[i] for i in k], loc='upper right', handlelength=2.2, labelspacing=.4, borderaxespad=.3)
    for kind, options in (('pdf', {}), ('png', {'dpi': 200})): fig.savefig(at(name + '.' + kind), metadata={'CreationDate': None} if kind == 'pdf' else {'Software': None}, **options)
    plt.close(fig)

rows = measured['rows']; u = measured['lengthUncertainty']
chart('length', r'Length of the cavity, $L/d$', (.2, .55), (0, 10), 2, lambda r: 2 * r[3], 1,
      lambda ax: ax.errorbar([r[1] for r in rows], [r[2] for r in rows], yerr=[u * r[2] for r in rows], marker='o', ms=8.5, elinewidth=1.3, capsize=3.5, label='measured, 2024, ±7 %', **ring))
def both(ax):
    ax.plot([r[1] for r in rows], [r[3] for r in rows], marker='o', ms=8.5, label='measured, 2024', **ring)
    ax.plot([w[0] for w in waid], [1 + 2 * w[1] for w in waid], marker='s', ms=7.5, label='measured, Waid (1957)', **ring)
chart('diameter', r'Largest diameter, $D_{max}/d$', (.1, .55), (1.4, 3.6), .5, lambda r: 1 + 2 * r[2], 2, both)
print('length and diameter drawn;', len(page), 'points of the page,', len(tunnel), 'inside the tunnel,', len(rows), '+', len(waid), 'measured')
