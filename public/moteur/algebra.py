"""Algèbre, nombres complexes et trigonométrie."""
import json
import math
import re
import sympy as sp
from cn_analysis import approx, parse, real_roots, result, same, show, symbol, valued
from cn_equation import NAMES, TRANSFORMS, number, pretty, parse_expr


def checked(a, b, symbols, label):
    return [f'{label} {"✓" if same(a, b, symbols) else "✗ (non confirmé)"}']


# ---------- Algèbre ----------
def transform(f, kind, field):
    expr = parse(f)
    symbols = expr.free_symbols
    steps = [{'title': 'Expression de départ', 'lines': [pretty(parse_keep(f))]}]
    if kind == 'factor':
        if field == 'complex':
            out = sp.factor(expr, extension=sp.I)
            if len(symbols) == 1:
                x = next(iter(symbols))
                poly = sp.Poly(expr, x)
                roots = sp.roots(poly)
                if sum(roots.values()) == poly.degree():
                    out = poly.LC() * sp.Mul(*[(x - r)**m for r, m in roots.items()], evaluate=False)
        else:
            out = sp.factor(expr)
        method, formula = 'Factorisation', 'Le résultat est un produit égal à l’expression de départ.'
    elif kind == 'expand':
        out, method, formula = sp.expand(expr), 'Développement', 'On distribue les produits et les puissances, puis on regroupe.'
    elif kind == 'simplify':
        out, method, formula = sp.simplify(expr), 'Simplification', 'Mise sous une forme équivalente plus courte.'
    elif kind == 'together':
        out = sp.cancel(sp.together(expr))
        method, formula = 'Réduction en une seule fraction', 'Même dénominateur, puis simplification des facteurs communs.'
        top, bottom = sp.fraction(sp.together(expr))
        steps.append({'title': 'Au même dénominateur', 'lines': [f'numérateur : {pretty(top)}', f'dénominateur : {pretty(bottom)}']})
    else:
        if len(symbols) != 1:
            raise ValueError('La décomposition en éléments simples demande une seule variable.')
        x = next(iter(symbols))
        if not expr.is_rational_function(x):
            raise ValueError('Il faut une fraction de polynômes.')
        out = sp.apart(sp.together(expr), x)
        method, formula = 'Éléments simples', 'La fraction est écrite comme somme de fractions plus simples.'
        steps.append({'title': 'Dénominateur factorisé', 'lines': [pretty(sp.factor(sp.fraction(sp.together(expr))[1]))]})
    steps.append({'title': method, 'lines': [f'= {pretty(out)}']})
    notes = ''
    _, bottom = sp.fraction(sp.together(parse_keep(f)))
    if bottom.free_symbols:
        notes = f'Valable là où le dénominateur de départ est non nul : {pretty(bottom)} ≠ 0.'
    return result(pretty(out), method, formula, steps, checks=checked(expr, out, symbols, 'Égal à l’expression de départ'), note=notes, detailed=False)


def parse_keep(text):
    """Sans simplification automatique, pour afficher ce qui a été saisi."""
    expr = parse_expr(text, local_dict=dict(NAMES), transformations=TRANSFORMS, evaluate=False)
    return expr.subs({s: symbol(s.name) for s in expr.free_symbols})


def division(p, q):
    a, b = parse(p), parse(q)
    symbols = a.free_symbols | b.free_symbols
    if len(symbols) != 1:
        raise ValueError('La division demande des polynômes d’une même variable.')
    x = next(iter(symbols))
    if not (a.is_polynomial(x) and b.is_polynomial(x)) or sp.simplify(b) == 0:
        raise ValueError('Il faut deux polynômes, le diviseur non nul.')
    A, B = sp.Poly(a, x), sp.Poly(b, x)
    rest, quotient, steps = A, sp.Poly(0, x), []
    while not rest.is_zero and rest.degree() >= B.degree() and len(steps) < 40:
        term = sp.Poly(rest.LC() / B.LC() * x**(rest.degree() - B.degree()), x)
        quotient += term
        rest = rest - term * B
        steps.append({'title': f'Terme {pretty(term.as_expr())}', 'lines': [f'on retire ({pretty(term.as_expr())})·({pretty(B.as_expr())})', f'reste : {pretty(rest.as_expr())}']})
    Q, R = quotient.as_expr(), rest.as_expr()
    extra = [f'PGCD = {pretty(sp.factor(sp.gcd(a, b)))}', f'PPCM = {pretty(sp.factor(sp.lcm(a, b)))}']
    return result(f'Quotient : {pretty(Q)} ; reste : {pretty(R)}', 'Division euclidienne', 'P = Q·B + R, avec degré(R) < degré(B).', steps, results=extra,
                  checks=checked(a, Q * b + R, symbols, 'P = Q·B + R'))


def parametric(equation, var):
    left, right = equation.split('=')
    expr = parse(left) - parse(right)
    x = symbol(var)
    if not expr.has(x):
        raise ValueError(f'L’équation ne contient pas {var}.')
    top, bottom = sp.fraction(sp.together(expr))
    if not top.is_polynomial(x):
        raise ValueError(f'L’équation doit être polynomiale ou rationnelle en {var}.')
    poly = sp.Poly(top, x)
    params = sorted(s.name for s in expr.free_symbols if s != x)
    steps = [{'title': f'Forme ordonnée en {var}', 'lines': [f'{pretty(poly.as_expr())} = 0', 'Paramètres : ' + (', '.join(params) or 'aucun')]}]
    note = f'Exclure les valeurs qui annulent le dénominateur : {pretty(bottom)} ≠ 0.' if bottom.free_symbols else ''
    d = poly.degree()
    if d == 1:
        a, b = [sp.factor(c) for c in poly.all_coeffs()]
        root = sp.simplify(-b / a)
        cases = [f'Si {pretty(a)} ≠ 0 : {var} = {pretty(root)}']
        if a.free_symbols:
            cases += [f'Si {pretty(a)} = 0 et {pretty(b)} ≠ 0 : aucune solution', f'Si {pretty(a)} = 0 et {pretty(b)} = 0 : tout {var} convient']
        method = 'Premier degré avec discussion'
    elif d == 2:
        a, b, c = [sp.factor(t) for t in poly.all_coeffs()]
        delta = sp.factor(b**2 - 4*a*c)
        steps.append({'title': 'Discriminant', 'lines': [f'Δ = b² − 4ac = {pretty(delta)}']})
        r = sp.sqrt(delta)
        cases = [f'Si Δ > 0 : {var} = {pretty(sp.simplify((-b - r) / (2*a)))}  ou  {var} = {pretty(sp.simplify((-b + r) / (2*a)))}',
                 f'Si Δ = 0 : {var} = {pretty(sp.simplify(-b / (2*a)))} (double)', 'Si Δ < 0 : aucune solution réelle']
        if a.free_symbols:
            cases.append(f'Cas à part {pretty(a)} = 0 : l’équation devient {pretty(sp.simplify(b * x + c))} = 0')
        method = 'Second degré avec discussion'
    else:
        roots = sp.roots(poly)
        if sum(roots.values()) != d:
            raise ValueError(f'Pas de solution générale exacte pour ce degré {d} avec paramètres.')
        cases = [f'{var} = {pretty(t)}' for t in roots]
        method = f'Polynôme de degré {d}'
    steps.append({'title': 'Discussion', 'lines': cases})
    return result(f'Solutions en {var} selon les paramètres', method, 'On résout en traitant les autres lettres comme des constantes.', steps, results=cases, note=note)


def interval(a, b, left, right):
    return f'{"[" if left else "]"}{show(a)} ; {show(b)}{"]" if right else "["}'


def show_set(s):
    if s == sp.S.EmptySet:
        return '∅'
    if isinstance(s, sp.Interval):
        return interval(s.start, s.end, not s.left_open, not s.right_open)
    if isinstance(s, sp.FiniteSet):
        return '{' + ' ; '.join(pretty(t) for t in s) + '}'
    if isinstance(s, sp.Union):
        return ' ∪ '.join(show_set(t) for t in s.args)
    raise ValueError('L’ensemble solution ne peut pas être écrit sous forme d’intervalles.')


def inequality(text):
    left, op, right = re.split(r'(<=|>=|<|>)', text)
    expr = parse(left) - parse(right)
    symbols = expr.free_symbols
    if len(symbols) != 1:
        raise ValueError('L’inéquation doit avoir une seule inconnue.')
    x = next(iter(symbols))
    sign = {'<': '<', '>': '>', '<=': '≤', '>=': '≥'}[op]
    good = lambda v: (v < 0) if op[0] == '<' else (v > 0)
    loose = len(op) == 2
    steps = [{'title': 'On ramène tout à gauche', 'lines': [f'{pretty(expr)} {sign} 0']}]
    if expr.is_rational_function(x):
        top, bottom = sp.fraction(sp.together(expr))

        def roots(p):
            if not p.has(x):
                return []
            poly = sp.Poly(p, x)
            if all(c.is_rational for c in poly.coeffs()):
                return list(dict.fromkeys(sp.real_roots(poly)))
            found = real_roots(p, x)
            if found is None:
                raise ValueError('Les valeurs critiques ne peuvent pas être déterminées exactement.')
            return found
        zeros, poles = roots(top), roots(bottom)
        zeros = [z for z in zeros if not any(z == p for p in poles)]
        points = sorted(zeros + poles, key=lambda r: float(sp.N(r)))
        text_of = lambda r: f'{number(sp.N(r))}' if r.has(sp.CRootOf) else pretty(r)
        if bottom.has(x):
            steps.append({'title': 'En une fraction', 'lines': [f'({pretty(sp.factor(top))}) / ({pretty(sp.factor(bottom))}) {sign} 0']})
        steps.append({'title': 'Valeurs critiques', 'lines': [f'numérateur nul : {", ".join(map(text_of, zeros)) or "aucune"}', f'dénominateur nul (interdites) : {", ".join(map(text_of, poles)) or "aucune"}']})
        edges = [-sp.oo] + points + [sp.oo]
        table, parts = [], []
        for a, b in zip(edges, edges[1:]):
            low = -1e9 if a == -sp.oo else float(sp.N(a))
            high = 1e9 if b == sp.oo else float(sp.N(b))
            m = 0.0 if a == -sp.oo and b == sp.oo else high - 1 if a == -sp.oo else low + 1 if b == sp.oo else (low + high) / 2
            value = float(sp.N(expr.subs(x, sp.Float(m, 30)), 30))
            table.append(f'{interval(a, b, False, False)} : expression {"> 0" if value > 0 else "< 0"}')
            if good(value):
                parts.append([a, b, loose and a in zeros, loose and b in zeros])
        steps.append({'title': 'Tableau de signes', 'lines': table})
        merged = []
        for part in parts:
            if merged and merged[-1][1] == part[0] and part[2]:
                merged[-1][1], merged[-1][3] = part[1], part[3]
            else:
                merged.append(part)
        # Un zéro isolé vérifie aussi une inégalité large.
        lone = [z for z in zeros if loose and not any(p[0] == z or p[1] == z for p in merged)]
        pieces = [(float(sp.N(p[0])) if p[0] != -sp.oo else -math.inf, interval(*p).replace('CRootOf', 'racine')) for p in merged]
        pieces += [(float(sp.N(z)), '{' + text_of(z) + '}') for z in lone]
        solution = ' ∪ '.join(t for _, t in sorted(pieces)) or '∅'
        method, detailed = 'Tableau de signes', True
    else:
        rel = {'<': sp.Lt, '>': sp.Gt, '<=': sp.Le, '>=': sp.Ge}[op](expr, 0)
        try:
            solution = show_set(sp.solveset(rel, x, sp.S.Reals))
        except (NotImplementedError, TypeError):
            raise ValueError('Cette inéquation ne peut pas être résolue exactement.')
        method, detailed = 'Résolution symbolique', False
    return result(f'S = {solution}', method, f'On étudie le signe de l’expression ; S est l’ensemble des {x} qui conviennent.', steps, detailed=detailed)


# ---------- Nombres complexes ----------
def constant(text):
    expr = parse(text)
    if expr.free_symbols:
        raise ValueError('Il faut un nombre, sans lettre autre que i et e.')
    if expr.has(sp.zoo, sp.nan, sp.oo):
        raise ValueError('Valeur non définie.')
    return expr


def cartesian(z):
    a, b = [sp.radsimp(sp.simplify(t)) for t in sp.expand_complex(z).as_real_imag()]
    return a, b


def degrees(theta):
    return number(float(sp.N(theta)) * 180 / math.pi) + '°'


def complex_forms(f):
    z = constant(f)
    a, b = cartesian(z)
    value = a + sp.I * b
    r = sp.simplify(sp.sqrt(a**2 + b**2))
    steps = [{'title': 'Forme algébrique z = a + bi', 'lines': [f'a = Re(z) = {valued(a)}', f'b = Im(z) = {valued(b)}']}]
    lines = [f'z = {pretty(value)}', f'Conjugué : {pretty(a - sp.I * b)}', f'Module : |z| = {valued(r)}']
    if a == 0 and b == 0:
        lines.append('Argument : non défini pour z = 0')
    else:
        theta = sp.simplify(sp.atan2(b, a))
        t = pretty(theta) if len(pretty(theta)) < 40 else number(sp.N(theta))
        lines += [f'Argument : θ = {t} rad ≈ {degrees(theta)}', f'Forme trigonométrique : {pretty(r)}·(cos({t}) + i·sin({t}))', f'Forme exponentielle : {pretty(r)}·e^(i·{t})']
        steps += [{'title': 'Module', 'lines': [f'|z| = √(a² + b²) = √(({pretty(a)})² + ({pretty(b)})²) = {pretty(r)}']},
                  {'title': 'Argument (selon le quadrant)', 'lines': [f'cos θ = a/|z| = {pretty(sp.simplify(a / r))}', f'sin θ = b/|z| = {pretty(sp.simplify(b / r))}', f'θ = {t}']}]
    return result(f'z = {pretty(value)}', 'Formes d’un nombre complexe', 'z = a + bi = r(cos θ + i sin θ) = r·e^(iθ).', steps, results=lines,
                  checks=checked(z, value, set(), 'Forme algébrique égale à la saisie'))


def complex_roots(f, order):
    z = constant(f)
    n = int(order)
    if not 2 <= n <= 12:
        raise ValueError('L’ordre de la racine va de 2 à 12.')
    a, b = cartesian(z)
    r = sp.simplify(sp.sqrt(a**2 + b**2))
    if r == 0:
        return result('0 est la seule racine.', 'Racines n-ièmes', 'w^n = 0 donne w = 0.', [], results=['w = 0'])
    theta = sp.simplify(sp.atan2(b, a))
    lines, checks = [], []
    for k in range(n):
        angle = sp.simplify((theta + 2 * k * sp.pi) / n)
        w = sp.root(r, n) * (sp.cos(angle) + sp.I * sp.sin(angle))
        exact = pretty(sp.expand(w))
        num = number(sp.N(w, 20, chop=True))
        lines.append(f'w{k} = ' + (f'{exact} ≈ {num}' if len(exact) < 40 and exact != num else num))
        error = abs(complex(sp.N(w**n - z, 30)))
        checks.append(f'w{k}^{n} = z {"✓" if error < 1e-9 * max(1, float(sp.N(r))) else "✗"}')
    steps = [{'title': 'Forme exponentielle de z', 'lines': [f'|z| = {pretty(r)}, θ = {pretty(theta)}']},
             {'title': f'Formule des racines', 'lines': [f'w_k = |z|^(1/{n}) · e^(i(θ + 2kπ)/{n}),  k = 0 … {n - 1}']}]
    return result(f'{n} racines {n}-ièmes', 'Formule de De Moivre', 'Les racines sont régulièrement réparties sur un cercle.', steps, results=lines, checks=checks)


# ---------- Trigonométrie ----------
def angle_names(unit):
    names = dict(NAMES)
    if unit == 'deg':
        for n in ['sin', 'cos', 'tan']:
            names[n] = lambda a, g=getattr(sp, n): g(a * sp.pi / 180)
        for n in ['asin', 'acos', 'atan']:
            names[n] = lambda v, g=getattr(sp, n): g(v) * 180 / sp.pi
    return names


def trig_value(f, unit):
    expr = parse_expr(f, local_dict=angle_names(unit), transformations=TRANSFORMS)
    if expr.free_symbols:
        raise ValueError('Il faut une expression sans variable (utilisez « Simplifier » pour les identités).')
    if expr.has(sp.zoo, sp.nan):
        return result('Non définie (par exemple tan(90°)).', 'Valeurs trigonométriques', 'tan θ = sin θ / cos θ exige cos θ ≠ 0.', [])
    value = sp.radsimp(sp.simplify(expr))
    steps = [{'title': 'Unité des angles', 'lines': ['degrés' if unit == 'deg' else 'radians']}, {'title': 'Valeur exacte', 'lines': [f'= {pretty(value)}', f'≈ {number(sp.N(value, 20))}']}]
    exact = pretty(value)
    summary = f'= {valued(value)}' if len(exact) < 60 else f'≈ {number(sp.N(value, 20))}'
    return result(summary, 'Valeurs trigonométriques', 'Valeurs exactes pour les angles remarquables, sinon valeur approchée.', steps, detailed=False)


def trig_transform(f, kind):
    expr = parse_keep(f)
    out = sp.trigsimp(parse(f)) if kind == 'simplify' else sp.expand_trig(parse(f)).expand()
    method = 'Simplification trigonométrique' if kind == 'simplify' else 'Développement trigonométrique'
    return result(pretty(out), method, 'Identités usuelles : sin² + cos² = 1, formules d’addition et d’angle double.',
                  [{'title': 'Expression', 'lines': [pretty(expr)]}, {'title': method, 'lines': [f'= {pretty(out)}']}],
                  checks=checked(expr.doit(), out, expr.free_symbols, 'Identité contrôlée en plusieurs points'), detailed=False)


def convert(f, unit):
    v = constant(f)
    if unit == 'deg':
        rad = sp.nsimplify(v) * sp.pi / 180
        total = float(sp.N(v))
        sign = '−' if total < 0 else ''
        d = int(abs(total))
        m = int((abs(total) - d) * 60)
        s = (abs(total) - d - m / 60) * 3600
        return result(f'{pretty(v)}° = {valued(rad)} rad', 'Conversion d’angle', 'radians = degrés × π / 180.', [{'title': 'Calcul', 'lines': [f'{pretty(v)} × π / 180 = {pretty(rad)}']}],
                      results=[f'{sign}{d}° {m}′ {number(s) if abs(s) > 1e-9 else 0}″', f'{number(total / 0.9)} grades'])
    deg = sp.simplify(v * 180 / sp.pi)
    return result(f'{pretty(v)} rad = {valued(deg)}°', 'Conversion d’angle', 'degrés = radians × 180 / π.', [{'title': 'Calcul', 'lines': [f'({pretty(v)}) × 180 / π = {pretty(deg)}']}])


def triangle(values):
    """Trois éléments connus, dont au moins un côté. Côtés a, b, c opposés aux angles A, B, C (degrés)."""
    given = {}
    for key, text in values.items():
        if text:
            x = float(sp.N(constant(text)))
            if x <= 0:
                raise ValueError('Les côtés et les angles doivent être positifs.')
            given[key] = x
    sides, angles = [k for k in 'abc' if k in given], [k for k in 'ABC' if k in given]
    if len(given) != 3 or not sides:
        raise ValueError('Donnez exactement trois éléments, dont au moins un côté.')
    if any(given[k] >= 180 for k in angles) or sum(given[k] for k in angles) >= 180:
        raise ValueError('La somme des angles d’un triangle vaut 180°.')
    rad, deg = math.radians, math.degrees
    fmt = lambda x: number(float(f'{x:.10g}'))
    acos = lambda c: deg(math.acos(max(-1.0, min(1.0, c))))
    cosine = lambda a, b, c: acos((b*b + c*c - a*a) / (2*b*c))
    other = lambda k: [t for t in 'abc' if t != k]
    steps, solutions = [], []

    def finish(s, a):
        solutions.append({**s, **a})

    if len(sides) == 3:
        a, b, c = [given[k] for k in 'abc']
        if a >= b + c or b >= a + c or c >= a + b:
            raise ValueError('Ces trois longueurs ne forment pas un triangle.')
        A, B = cosine(a, b, c), cosine(b, a, c)
        steps.append({'title': 'Loi des cosinus', 'lines': [f'cos A = (b² + c² − a²) / 2bc → A = {fmt(A)}°', f'cos B = (a² + c² − b²) / 2ac → B = {fmt(B)}°', f'C = 180° − A − B = {fmt(180 - A - B)}°']})
        finish({'a': a, 'b': b, 'c': c}, {'A': A, 'B': B, 'C': 180 - A - B})
    elif len(sides) == 1:
        angle = {k: given[k] for k in angles}
        missing = next(k for k in 'ABC' if k not in angle)
        angle[missing] = 180 - sum(angle.values())
        key = sides[0]
        ratio = given[key] / math.sin(rad(angle[key.upper()]))
        length = {k: ratio * math.sin(rad(angle[k.upper()])) for k in 'abc'}
        steps += [{'title': 'Troisième angle', 'lines': [f'{missing} = 180° − les deux autres = {fmt(angle[missing])}°']},
                  {'title': 'Loi des sinus', 'lines': [f'{k} = {key}·sin {k.upper()} / sin {key.upper()} = {fmt(length[k])}' for k in other(key)]}]
        finish(length, angle)
    else:
        known = angles[0]
        if known.lower() not in sides:
            # Angle compris entre les deux côtés.
            p, q = sides
            k = known.lower()
            third = math.sqrt(given[p]**2 + given[q]**2 - 2 * given[p] * given[q] * math.cos(rad(given[known])))
            length = {p: given[p], q: given[q], k: third}
            first = cosine(length[p], length[q], third)
            angle = {known: given[known], p.upper(): first, q.upper(): 180 - given[known] - first}
            steps += [{'title': 'Loi des cosinus (angle compris)', 'lines': [f'{k}² = {p}² + {q}² − 2·{p}·{q}·cos {known} → {k} = {fmt(third)}']},
                      {'title': 'Autres angles', 'lines': [f'{p.upper()} = {fmt(first)}°', f'{q.upper()} = {fmt(angle[q.upper()])}°']}]
            finish(length, angle)
        else:
            p = known.lower()
            q = next(t for t in sides if t != p)
            s = given[q] * math.sin(rad(given[known])) / given[p]
            steps.append({'title': 'Loi des sinus (angle non compris : jusqu’à deux triangles)', 'lines': [f'sin {q.upper()} = {q}·sin {known} / {p} = {fmt(s)}']})
            if s > 1 + 1e-12:
                steps.append({'title': 'Un sinus ne dépasse pas 1 : aucun triangle.'})
            else:
                base = deg(math.asin(min(1.0, s)))
                third = next(t for t in 'abc' if t not in (p, q))
                for B in dict.fromkeys([round(base, 10), round(180 - base, 10)]):
                    C = 180 - given[known] - B
                    if C <= 1e-9:
                        continue
                    length = {p: given[p], q: given[q], third: given[p] * math.sin(rad(C)) / math.sin(rad(given[known]))}
                    steps.append({'title': f'Cas {q.upper()} = {fmt(B)}°', 'lines': [f'{third.upper()} = {fmt(C)}°', f'{third} = {fmt(length[third])}']})
                    finish(length, {known: given[known], q.upper(): B, third.upper(): C})
    lines, checks = [], []
    for i, s in enumerate(solutions):
        p = (s['a'] + s['b'] + s['c']) / 2
        area = 0.5 * s['a'] * s['b'] * math.sin(rad(s['C']))
        name = f'Triangle {i + 1} : ' if len(solutions) > 1 else ''
        lines += [name + '  ;  '.join(f'{k} = {fmt(s[k])}' for k in 'abc'), '  ;  '.join(f'{k} = {fmt(s[k])}°' for k in 'ABC'), f'Aire = {fmt(area)}   ;   périmètre = {fmt(2 * p)}']
        ratios = [s[k] / math.sin(rad(s[k.upper()])) for k in 'abc']
        checks.append(f'{name}a/sin A = b/sin B = c/sin C ≈ {fmt(ratios[0])} {"✓" if max(ratios) - min(ratios) < 1e-6 * max(ratios) else "✗"}')
    summary = 'Aucun triangle possible' if not solutions else f'{len(solutions)} triangle(s)'
    return result(summary, 'Résolution de triangle', 'Lois des cosinus et des sinus ; A est l’angle opposé au côté a.', steps, results=lines, checks=checks)


OPERATIONS = {
    'factor': lambda v: transform(v['f'], 'factor', v['field']),
    'expand': lambda v: transform(v['f'], 'expand', None),
    'simplify': lambda v: transform(v['f'], 'simplify', None),
    'together': lambda v: transform(v['f'], 'together', None),
    'apart': lambda v: transform(v['f'], 'apart', None),
    'division': lambda v: division(v['f'], v['g']),
    'parametric': lambda v: parametric(v['f'], v['var']),
    'inequality': lambda v: inequality(v['f']),
    'forms': lambda v: complex_forms(v['f']),
    'roots': lambda v: complex_roots(v['f'], v['order']),
    'value': lambda v: trig_value(v['f'], v['unit']),
    'trigsimplify': lambda v: trig_transform(v['f'], 'simplify'),
    'trigexpand': lambda v: trig_transform(v['f'], 'expand'),
    'convert': lambda v: convert(v['f'], v['unit']),
    'triangle': lambda v: triangle({k: v.get(k, '') for k in 'abcABC'}),
}


def algebra_json(payload):
    p = json.loads(payload)
    return json.dumps(OPERATIONS[p['op']](p['values']))
