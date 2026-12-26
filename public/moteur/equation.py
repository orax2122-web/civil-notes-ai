"""Équation à une inconnue : classement, solutions exactes ou numériques, démonstration, vérification."""
import json
import re
import numpy as np
import sympy as sp
from sympy.parsing.sympy_parser import parse_expr, standard_transformations, implicit_multiplication_application, convert_xor

TRANSFORMS = standard_transformations + (implicit_multiplication_application, convert_xor)
NAMES = {n: getattr(sp, n) for n in ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'exp', 'sqrt', 'pi']}
NAMES.update(ln=sp.log, log=lambda x: sp.log(x, 10), abs=sp.Abs, e=sp.E, i=sp.I)


def pretty(v):
    s = sp.sstr(v)
    for old, new in [('**', '^'), ('sqrt', '√'), (r'\bpi\b', 'π'), (r'\bI\b', 'i'), (r'\bE\b', 'e'), (r'\blog\b', 'ln'), (r'\*', '·'), ('-', '−')]:
        s = re.sub(old if '\\' in old else re.escape(old), new, s)
    return s


def number(z):
    f = lambda t: format(t, '.8g').replace('.', ',').replace('-', '−')
    z = complex(z)
    re_, im = z.real, z.imag
    if abs(im) < 1e-12 * max(1, abs(re_)):
        return f(0 if abs(re_) < 1e-12 else re_)
    part = ('' if abs(abs(im) - 1) < 1e-12 else f(abs(im))) + 'i'
    if abs(re_) < 1e-12:
        return ('−' if im < 0 else '') + part
    return f'{f(re_)} {"−" if im < 0 else "+"} {part}'


def is_real(v):
    z = complex(sp.N(v, 30, chop=True))
    return abs(z.imag) < 1e-12 * max(1, abs(z.real))


def solution(v, multiplicity=1):
    exact = pretty(v)
    approx = number(sp.N(v, 20, chop=True))
    long = len(exact) > 90
    return {'exact': '' if long or v.has(sp.CRootOf) else exact, 'approx': approx if approx != exact else '', 'multiplicity': multiplicity, 'value': v}


def quadratic(a, b, c, x, steps):
    delta = sp.expand(b**2 - 4*a*c)
    steps.append({'title': f'Second degré : a = {pretty(a)}, b = {pretty(b)}, c = {pretty(c)}',
                  'lines': [f'Δ = b² − 4ac = ({pretty(b)})² − 4·({pretty(a)})·({pretty(c)}) = {pretty(delta)}']})
    d = complex(sp.N(delta))
    if abs(d.imag) < 1e-12:
        sign = 'positif : deux solutions réelles' if d.real > 1e-12 else 'nul : une solution double' if abs(d.real) <= 1e-12 else 'négatif : deux solutions complexes conjuguées'
        steps.append({'title': f'Δ est {sign}'})
    r = sp.sqrt(delta)
    roots = [sp.radsimp((-b - r) / (2*a)), sp.radsimp((-b + r) / (2*a))]
    steps.append({'title': 'Formule x = (−b ± √Δ) / 2a', 'lines': [f'x = {pretty(t)}' for t in (roots if roots[0] != roots[1] else roots[:1])]})
    return roots


def polynomial(expr, x, steps):
    """Toutes les racines complexes d'un polynôme, avec leur multiplicité."""
    poly = sp.Poly(sp.expand(expr), x)
    degree = poly.degree()
    if degree < 1:
        return []
    if degree > 30:
        raise ValueError('Degré supérieur à 30.')
    steps.append({'title': f'Forme ordonnée (degré {degree})', 'lines': [f'{pretty(poly.as_expr())} = 0']})
    rational = all(c.is_rational for c in poly.coeffs())
    factors = sp.factor_list(poly.as_expr())[1] if rational and degree > 2 else [(poly.as_expr(), 1)]
    if len(factors) > 1 or (factors and factors[0][1] > 1):
        steps.append({'title': 'Factorisation', 'lines': [f'{pretty(sp.factor(poly.as_expr()))} = 0', 'Un produit est nul si l’un de ses facteurs est nul.']})
    found = {}
    for factor, multiplicity in factors:
        p = sp.Poly(factor, x)
        d = p.degree()
        if d == 0:
            continue
        coeffs = p.all_coeffs()
        if d == 1:
            a, b = coeffs
            roots = [sp.radsimp(-b / a)]
            steps.append({'title': f'Premier degré : {pretty(factor)} = 0', 'lines': [f'x = −({pretty(b)}) / ({pretty(a)}) = {pretty(roots[0])}'.replace('x', str(x), 1)]})
        elif d == 2:
            roots = quadratic(*coeffs, x, steps)
        else:
            exact = sp.roots(p, cubics=d == 3, quartics=d == 4)
            if sum(exact.values()) == d and all(len(pretty(t)) <= 90 for t in exact):
                roots = [t for t, m in exact.items() for _ in range(m)]
                steps.append({'title': f'Facteur de degré {d} : {pretty(factor)} = 0', 'lines': [f'{x} = {pretty(t)}' for t in exact]})
            else:
                roots = p.nroots(n=20, maxsteps=200)
                steps.append({'title': f'Facteur de degré {d} : {pretty(factor)} = 0', 'lines': ['Pas de forme exacte exploitable : racines calculées numériquement.'] + [f'{x} ≈ {number(t)}' for t in roots]})
        for r in roots:
            found[r] = found.get(r, 0) + (multiplicity if d > 2 or d == 1 else multiplicity)
    return list(found.items())


def classify(expr, x):
    functions = expr.atoms(sp.Function)
    if any(f.has(x) and isinstance(f, (sp.sin, sp.cos, sp.tan, sp.asin, sp.acos, sp.atan)) for f in functions):
        return 'trigonométrique'
    if any(f.has(x) and isinstance(f, sp.log) for f in functions):
        return 'logarithmique'
    if any(f.has(x) and isinstance(f, (sp.exp, sp.sinh, sp.cosh, sp.tanh)) for f in functions) or any(p.exp.has(x) for p in expr.atoms(sp.Pow)):
        return 'exponentielle'
    if any(p.base.has(x) and p.exp.is_Rational and not p.exp.is_Integer for p in expr.atoms(sp.Pow)):
        return 'avec racines'
    if any(f.has(x) and isinstance(f, sp.Abs) for f in functions):
        return 'avec valeur absolue'
    if expr.is_polynomial(x):
        return 'polynomiale'
    if expr.is_rational_function(x):
        return 'rationnelle'
    return 'non classée'


def numeric_roots(expr, x, low, high):
    f = sp.lambdify(x, expr, 'numpy')

    def value(t):
        with np.errstate(all='ignore'):
            v = np.asarray(f(t), dtype=complex) + 0 * np.asarray(t)
        return np.where(np.abs(v.imag) < 1e-12, v.real, np.nan)

    xs = np.linspace(low, high, 40001)
    ys = value(xs)
    roots = []
    for k in np.nonzero(np.isfinite(ys[:-1]) & np.isfinite(ys[1:]) & (ys[:-1] * ys[1:] <= 0))[0]:
        a, b = xs[k], xs[k + 1]
        fa = float(value(a))
        for _ in range(70):
            m = (a + b) / 2
            fm = float(value(m))
            if fa * fm <= 0:
                b = m
            else:
                a, fa = m, fm
        r = (a + b) / 2
        # Un changement de signe à travers une asymptote n'est pas une solution.
        if abs(float(value(r))) < 1e-6 and not any(abs(r - s) < 1e-6 for s in roots):
            roots.append(0.0 if abs(r) < 1e-9 else r)
    return roots


def solve_equation(equation, variable, domain='real', low=-20.0, high=20.0):
    real = domain == 'real'
    x = sp.Symbol(variable, real=True) if real else sp.Symbol(variable)
    names = dict(NAMES)
    names[variable] = x
    left, right = [parse_expr(t, local_dict=names, transformations=TRANSFORMS, evaluate=True) for t in equation.split('=')]
    expr = left - right
    out = {'variable': variable, 'solutions': [], 'general': [], 'excluded': [], 'numeric': False, 'detailed': True, 'note': ''}
    steps = [{'title': 'Équation', 'lines': [f'{pretty(left)} = {pretty(right)}']}]

    simplified = sp.simplify(expr)
    if not simplified.has(x):
        out.update(type='sans inconnue', method='Simplification', steps=steps, checks=[],
                   summary='Vraie pour toute valeur de la variable (là où les deux membres sont définis).' if simplified == 0 else 'Aucune solution : l’égalité est toujours fausse.')
        return out

    kind = classify(expr, x)
    # Valeurs interdites : dénominateurs de l'équation de départ.
    excluded = []
    for p in expr.atoms(sp.Pow):
        if p.exp.is_number and p.exp.is_negative and p.base.has(x):
            try:
                excluded += [t for t in sp.solve(p.base, x) if t not in excluded]
            except NotImplementedError:
                pass
    out['excluded'] = [pretty(t) for t in excluded]
    if excluded:
        steps.append({'title': 'Valeurs interdites (dénominateur nul)', 'lines': [f'{variable} ≠ {pretty(t)}' for t in excluded]})

    found = None
    if kind in ('polynomiale', 'rationnelle'):
        top = expr
        if kind == 'rationnelle':
            top, bottom = sp.fraction(sp.together(expr))
            steps.append({'title': 'Réduction au même dénominateur', 'lines': [f'({pretty(sp.expand(top))}) / ({pretty(bottom)}) = 0', 'Une fraction est nulle quand son numérateur est nul et son dénominateur non nul.']})
        degree = sp.Poly(sp.expand(top), x).degree()
        out['degree'] = degree
        found = polynomial(top, x, steps)
        method = {1: 'Équation du premier degré', 2: 'Discriminant', 3: 'Factorisation et degré 3'}.get(degree, f'Polynôme de degré {degree}')
        rejected = [r for r, _ in found if any(sp.simplify(r - t) == 0 for t in excluded)]
        if rejected:
            steps.append({'title': 'Solutions rejetées (valeurs interdites)', 'lines': [f'{variable} = {pretty(r)}' for r in rejected]})
        found = [(r, m) for r, m in found if r not in rejected]
        if real:
            complexes = [r for r, _ in found if not is_real(r)]
            if complexes:
                steps.append({'title': 'Solutions non réelles, écartées (choisir « complexes » pour les voir)', 'lines': [f'{variable} = {pretty(r)}' if len(pretty(r)) <= 90 else f'{variable} ≈ {number(sp.N(r))}' for r in complexes]})
            found = [(r, m) for r, m in found if is_real(r)]
    else:
        out['detailed'] = False
        method = f'Équation {kind}'
        try:
            result = sp.solveset(expr, x, domain=sp.S.Reals if real else sp.S.Complexes)
        except (NotImplementedError, ValueError, TypeError):
            result = None
        if result == sp.S.EmptySet:
            found = []
        elif isinstance(result, sp.FiniteSet) and all(not t.free_symbols for t in result):
            found = [(t, 1) for t in result]
        elif result is not None:
            sets = result.args if isinstance(result, sp.Union) else [result]
            if all(isinstance(s, (sp.ImageSet, sp.FiniteSet)) for s in sets):
                for s in sets:
                    if isinstance(s, sp.ImageSet):
                        n = sp.Symbol('k')
                        out['general'].append(f'{variable} = {pretty(sp.expand(s.lamda(n)))},  k entier')
                    else:
                        out['general'] += [f'{variable} = {pretty(t)}' for t in s]
                if kind == 'trigonométrique' and real:
                    window = sp.solveset(expr, x, domain=sp.Interval.Ropen(0, 2*sp.pi))
                    if isinstance(window, sp.FiniteSet):
                        found = [(t, 1) for t in window]
                        out['note'] = 'Les valeurs listées sont les solutions dans [0 ; 2π[ ; la forme générale les répète. Angles en radians.'
                if found is None:
                    found = []
        if found is None:
            if not real:
                raise ValueError('Résolution complexe impossible pour cette équation.')
            out['numeric'] = True
            found = [(sp.Float(r, 15), 1) for r in numeric_roots(expr, x, low, high)]
            method = 'Recherche numérique (bissection)'
            out['note'] = f'Solutions approchées cherchées entre {number(low)} et {number(high)} : il peut en exister en dehors, ou des racines doubles non détectées.'
            steps.append({'title': 'Pas de solution exacte trouvée', 'lines': ['On repère les changements de signe de f(x) = membre gauche − membre droit, puis on resserre l’intervalle.']})

    # Vérification dans l'équation de départ ; les fausses solutions sont écartées.
    checks, kept = [], []
    for value, multiplicity in sorted(found, key=lambda p: (float(sp.re(sp.N(p[0]))), float(sp.im(sp.N(p[0]))))):
        a, b = complex(sp.N(left.subs(x, value), 30)), complex(sp.N(right.subs(x, value), 30))
        ok = np.isfinite(a.real) and np.isfinite(b.real) and abs(a - b) <= 1e-7 * max(1, abs(a), abs(b))
        label = pretty(value) if not out['numeric'] and len(pretty(value)) <= 40 else number(sp.N(value))
        checks.append(f'{variable} = {label} : membre gauche ≈ {number(a)}, membre droit ≈ {number(b)} {"✓" if ok else "✗ (rejetée)"}')
        if ok:
            item = solution(value, multiplicity)
            if out['numeric']:
                item['exact'], item['approx'] = '', number(sp.N(value))
            kept.append(item)
    for item in kept:
        item.pop('value')
    count = len(kept)
    out.update(type=kind, method=method, steps=steps, checks=checks, solutions=kept,
               summary=(f'{count} solution(s) ' + ('numérique(s) approchée(s)' if out['numeric'] else 'réelle(s)' if real else 'dans les complexes')) if count
               else 'Forme générale des solutions' if out['general'] else ('Aucune solution réelle' if real else 'Aucune solution'))
    return out


def equation_json(payload):
    return json.dumps(solve_equation(**json.loads(payload)))
