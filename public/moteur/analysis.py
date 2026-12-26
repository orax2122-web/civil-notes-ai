"""Dérivées, intégrales, limites et séries, avec démonstration et vérification."""
import json
import numpy as np
import sympy as sp
from sympy.integrals.manualintegrate import integral_steps
from cn_equation import NAMES, TRANSFORMS, number, pretty, parse_expr


def symbol(name):
    return sp.Symbol(name, real=True)


def parse(text, variables=()):
    names = dict(NAMES)
    names.update({v: symbol(v) for v in variables})
    expr = parse_expr(text, local_dict=names, transformations=TRANSFORMS)
    return expr.subs({s: symbol(s.name) for s in expr.free_symbols})


def bound(text):
    t = text.replace('−', '-').replace(' ', '').lower()
    if t in ('∞', '+∞', 'oo', '+oo', 'inf', '+inf'):
        return sp.oo
    if t in ('-∞', '-oo', '-inf'):
        return -sp.oo
    return parse(t.replace(',', '.'))


def show(v):
    return '+∞' if v == sp.oo else '−∞' if v == -sp.oo else pretty(v)


def approx(v):
    """Valeur décimale, seulement quand elle apporte quelque chose."""
    if v.free_symbols or v.has(sp.oo, -sp.oo, sp.zoo, sp.nan):
        return ''
    z = sp.N(v, 20, chop=True)
    if not z.is_number:
        return ''
    a = number(z)
    return '' if a == pretty(v) else a


def valued(v):
    a = approx(v)
    return show(v) + (f' ≈ {a}' if a else '')


def result(summary, method, formula, steps, results=(), checks=(), note='', detailed=True):
    return dict(summary=summary, method=method, formula=formula, steps=steps, results=list(results), checks=list(checks), note=note, detailed=detailed)


def same(a, b, symbols):
    """Égalité de deux expressions : simplification, sinon contrôle en plusieurs points."""
    d = a - b
    try:
        if sp.simplify(d) == 0:
            return True
    except Exception:
        pass
    rng, tested = np.random.default_rng(3), 0
    for _ in range(60):
        point = {s: sp.Float(rng.uniform(0.11, 2.9)) for s in symbols}
        try:
            v = complex(sp.N(d.subs(point), 20))
            size = abs(complex(sp.N(a.subs(point), 20)))
        except (TypeError, ValueError):
            continue
        if not np.isfinite(abs(v)):
            continue
        if abs(v) > 1e-7 * max(1, size):
            return False
        tested += 1
        if tested == 6:
            break
    return tested > 0


# ---------- Dérivées ----------
def rules(expr, x, steps, depth=0):
    """Dérive en notant chaque règle appliquée."""
    if len(steps) > 40 or depth > 8:
        return sp.diff(expr, x)
    head = f'd/d{x} [{pretty(expr)}]'

    def note(rule, out, *lines):
        steps.append({'title': f'{rule} : {head}', 'lines': list(lines) + [f'= {pretty(out)}']})
        return out

    if not expr.has(x):
        return note('Constante', sp.Integer(0))
    if expr == x:
        return sp.Integer(1)
    if expr.is_Add:
        parts = [rules(t, x, steps, depth + 1) for t in expr.args]
        return note('Somme', sp.Add(*parts), 'On dérive terme à terme.')
    if expr.is_Mul:
        constant, rest = expr.as_independent(x)
        if constant != 1:
            d = rules(rest, x, steps, depth + 1)
            return note('Facteur constant', constant * d, f'{pretty(constant)} × la dérivée de {pretty(rest)}')
        top, bottom = expr.as_numer_denom()
        if bottom != 1 and bottom.has(x):
            du, dv = rules(top, x, steps, depth + 1), rules(bottom, x, steps, depth + 1)
            return note('Quotient', (du * bottom - top * dv) / bottom**2, f'(u/v)′ = (u′v − uv′)/v²  avec u = {pretty(top)}, v = {pretty(bottom)}')
        u, v = expr.args[0], sp.Mul(*expr.args[1:])
        du, dv = rules(u, x, steps, depth + 1), rules(v, x, steps, depth + 1)
        return note('Produit', du * v + u * dv, f'(uv)′ = u′v + uv′  avec u = {pretty(u)}, v = {pretty(v)}')
    if expr.is_Pow:
        base, power = expr.args
        if not power.has(x):
            inner = rules(base, x, steps, depth + 1)
            return note('Puissance', power * base**(power - 1) * inner, f'(uⁿ)′ = n·uⁿ⁻¹·u′  avec u = {pretty(base)}, n = {pretty(power)}')
        if not base.has(x):
            inner = rules(power, x, steps, depth + 1)
            return note('Exponentielle', expr * sp.log(base) * inner, f'(aᵘ)′ = aᵘ·ln(a)·u′  avec u = {pretty(power)}')
        return note('Dérivation logarithmique', sp.diff(expr, x), '(uᵛ)′ = uᵛ·(v′·ln u + v·u′/u)')
    if len(expr.args) == 1:
        inner = expr.args[0]
        t = sp.Symbol('u')
        outer = sp.diff(expr.func(t), t)
        du = rules(inner, x, steps, depth + 1)
        return note('Fonction composée', outer.subs(t, inner) * du, f'(f(u))′ = f′(u)·u′  avec u = {pretty(inner)}, f′(u) = {pretty(outer)}')
    return note('Dérivation directe', sp.diff(expr, x))


def derive(f, var, order):
    x = symbol(var)
    expr = parse(f, [var])
    n = int(order)
    if not 1 <= n <= 10:
        raise ValueError('L’ordre va de 1 à 10.')
    steps, current, checks = [], expr, []
    for k in range(1, n + 1):
        detail = []
        direct = sp.diff(current, x)
        found = rules(current, x, detail)
        steps += detail if k == 1 or n <= 3 else []
        checks.append(f'Ordre {k} : les règles et le calcul direct concordent {"✓" if same(found, direct, expr.free_symbols | {x}) else "✗"}')
        current = sp.simplify(direct)
        steps.append({'title': f'Dérivée d’ordre {k}, simplifiée', 'lines': [f'{pretty(current)}']})
    others = sorted(s.name for s in expr.free_symbols if s != x)
    mark = '∂' if others else 'd'
    name = f'{mark}{"^" + str(n) if n > 1 else ""}f/{mark}{var}{"^" + str(n) if n > 1 else ""}'
    return result(f'{name} = {pretty(current)}', 'Règles de dérivation', 'Somme, produit, quotient, puissance et fonction composée.', steps, checks=checks,
                  note=f'Dérivée partielle : {", ".join(others)} traité(es) comme constante(s).' if others else '')


def variables_of(expr):
    found = sorted(expr.free_symbols, key=lambda s: s.name)
    if not found:
        raise ValueError('Aucune variable trouvée.')
    return found


def gradient(f):
    expr = parse(f)
    symbols = variables_of(expr)
    first = [sp.simplify(sp.diff(expr, s)) for s in symbols]
    steps = [{'title': f'Par rapport à {s}', 'lines': [f'∂f/∂{s} = {pretty(d)}']} for s, d in zip(symbols, first)]
    second = [f'∂²f/∂{a}∂{b} = {pretty(sp.simplify(sp.diff(expr, a, b)))}' for i, a in enumerate(symbols) for b in symbols[i:]]
    steps.append({'title': 'Dérivées secondes', 'lines': second})
    return result('Gradient de f', 'Dérivées partielles', 'On dérive par rapport à une variable en traitant les autres comme des constantes.', steps,
                  results=[f'∂f/∂{s} = {pretty(d)}' for s, d in zip(symbols, first)])


def implicit(equation):
    left, right = equation.split('=')
    F = parse(left) - parse(right)
    x, y = symbol('x'), symbol('y')
    if not F.has(x) or not F.has(y):
        raise ValueError('La dérivation implicite demande une relation entre x et y.')
    Fx, Fy = sp.diff(F, x), sp.diff(F, y)
    if sp.simplify(Fy) == 0:
        raise ValueError('∂F/∂y est nulle : dy/dx n’est pas définie.')
    d = sp.simplify(-Fx / Fy)
    steps = [{'title': 'On écrit F(x, y) = 0', 'lines': [f'F = {pretty(F)}']},
             {'title': 'Dérivées partielles', 'lines': [f'∂F/∂x = {pretty(Fx)}', f'∂F/∂y = {pretty(Fy)}']},
             {'title': 'dy/dx = −(∂F/∂x) / (∂F/∂y)', 'lines': [f'dy/dx = {pretty(d)}']}]
    return result(f'dy/dx = {pretty(d)}', 'Dérivation implicite', 'Valable là où ∂F/∂y ≠ 0.', steps)


def real_roots(expr, x):
    try:
        found = sp.solveset(expr, x, sp.S.Reals)
    except (NotImplementedError, ValueError):
        return None
    if found == sp.S.EmptySet:
        return []
    if isinstance(found, sp.FiniteSet) and all(not r.free_symbols for r in found):
        return sorted(found, key=lambda r: float(sp.N(r)))
    return None


def study(f):
    expr = parse(f)
    symbols = variables_of(expr)
    if len(symbols) == 2:
        return study2(expr, symbols)
    if len(symbols) != 1:
        raise ValueError('L’étude porte sur une ou deux variables.')
    x = symbols[0]
    d1, d2 = sp.simplify(sp.diff(expr, x)), sp.simplify(sp.diff(expr, x, 2))
    critical = real_roots(sp.together(d1).as_numer_denom()[0], x)
    poles = real_roots(sp.together(expr).as_numer_denom()[1], x)
    if critical is None or poles is None:
        raise ValueError('Les points critiques ne peuvent pas être tous déterminés exactement : étude non réalisée.')
    if not sp.together(expr).is_rational_function(x) and not (expr.is_polynomial(x) or expr.has(sp.exp)):
        raise ValueError('L’étude des variations couvre les polynômes, les fractions rationnelles et les exponentielles.')
    critical = [c for c in critical if c not in poles and sp.N(expr.subs(x, c)).is_real]
    steps = [{'title': 'Dérivées', 'lines': [f'f′ = {pretty(d1)}', f'f″ = {pretty(d2)}']},
             {'title': 'Points critiques : f′ = 0', 'lines': [f'{x} = {pretty(c)}' for c in critical] or ['Aucun.']}]
    points = sorted(set(critical) | set(poles), key=lambda r: float(sp.N(r)))
    edges = [-sp.oo] + points + [sp.oo]
    table = []
    for a, b in zip(edges, edges[1:]):
        m = 0 if a == -sp.oo and b == sp.oo else (b - 1 if a == -sp.oo else a + 1 if b == sp.oo else (a + b) / 2)
        sign = float(sp.N(d1.subs(x, m)))
        table.append(f'sur ]{show(a)} ; {show(b)}[ : {"f′ > 0, f croît" if sign > 0 else "f′ < 0, f décroît" if sign < 0 else "f constante"}')
    steps.append({'title': 'Signe de f′ (variations)', 'lines': table})
    results = []
    for c in critical:
        value = sp.simplify(expr.subs(x, c))
        left = float(sp.N(d1.subs(x, c - sp.Rational(1, 10**6))))
        right = float(sp.N(d1.subs(x, c + sp.Rational(1, 10**6))))
        kind = 'maximum local' if left > 0 > right else 'minimum local' if left < 0 < right else 'point stationnaire (pas d’extremum)'
        results.append(f'{kind} en {x} = {pretty(c)} : f = {valued(value)}')
    if poles:
        results.append('f n’est pas définie en ' + ', '.join(f'{x} = {pretty(p)}' for p in poles))
    return result(f'{len(critical)} point(s) critique(s)', 'Étude des variations', 'Le signe de f′ donne le sens de variation ; un changement de signe donne un extremum.',
                  steps, results=results + table)


def study2(expr, symbols):
    x, y = symbols
    fx, fy = sp.diff(expr, x), sp.diff(expr, y)
    try:
        solutions = sp.solve([fx, fy], [x, y], dict=True)
    except NotImplementedError:
        raise ValueError('Points critiques non déterminables exactement.')
    H = sp.hessian(expr, (x, y))
    steps = [{'title': 'Dérivées premières', 'lines': [f'∂f/∂{x} = {pretty(fx)}', f'∂f/∂{y} = {pretty(fy)}']},
             {'title': 'Matrice hessienne', 'matrix': [[pretty(H[i, j]) for j in range(2)] for i in range(2)]}]
    results = []
    for s in solutions:
        if x not in s or y not in s or not (s[x].is_real and s[y].is_real):
            continue
        h = H.subs(s)
        det, a = sp.simplify(h.det()), h[0, 0]
        kind = 'point selle' if det < 0 else ('minimum local' if a > 0 else 'maximum local') if det > 0 else 'nature indéterminée (det = 0)'
        results.append(f'{kind} en ({pretty(s[x])} ; {pretty(s[y])}) : f = {valued(sp.simplify(expr.subs(s)))}')
        steps.append({'title': f'Au point ({pretty(s[x])} ; {pretty(s[y])})', 'lines': [f'det(H) = {pretty(det)}, f_{x}{x} = {pretty(a)} : {kind}']})
    return result(f'{len(results)} point(s) critique(s)', 'Extrema à deux variables', 'det(H) > 0 et f_xx > 0 : minimum ; det(H) > 0 et f_xx < 0 : maximum ; det(H) < 0 : point selle.', steps, results=results)


# ---------- Intégrales ----------
RULES = {'ConstantRule': 'Intégrale d’une constante', 'ConstantTimesRule': 'Facteur constant', 'PowerRule': 'Intégrale d’une puissance',
         'AddRule': 'Intégration terme à terme', 'URule': 'Changement de variable', 'PartsRule': 'Intégration par parties',
         'CyclicPartsRule': 'Intégration par parties répétée', 'ExpRule': 'Intégrale d’une exponentielle', 'ReciprocalRule': 'Intégrale de 1/u',
         'SinRule': 'Intégrale du sinus', 'CosRule': 'Intégrale du cosinus', 'ArctanRule': 'Forme arctangente', 'ArcsinRule': 'Forme arcsinus',
         'RewriteRule': 'Réécriture de la fonction', 'CompleteSquareRule': 'Forme canonique', 'AlternativeRule': 'Méthode choisie',
         'TrigSubstitutionRule': 'Substitution trigonométrique', 'SinhRule': 'Intégrale de sinh', 'CoshRule': 'Intégrale de cosh'}


def explain(rule, steps, depth=0):
    if rule is None or len(steps) > 30 or depth > 10:
        return True
    name = type(rule).__name__
    if name == 'DontKnowRule':
        return False
    if name == 'AlternativeRule':
        return explain(rule.alternatives[0], steps, depth)
    lines = [f'∫ {pretty(rule.integrand)} d{rule.variable}']
    ok = True
    children = []
    if name == 'URule':
        lines.append(f'On pose {rule.u_var.name.strip("_") or "u"} = {pretty(rule.u_func)}')
        children = [rule.substep]
    elif name == 'PartsRule':
        lines.append(f'∫u dv = uv − ∫v du  avec u = {pretty(rule.u)}, dv = {pretty(rule.dv)} d{rule.variable}')
        children = [rule.v_step, rule.second_step]
    elif name == 'AddRule':
        children = list(rule.substeps)
    elif name == 'RewriteRule':
        lines.append(f'= ∫ {pretty(rule.rewritten)} d{rule.variable}')
        children = [rule.substep]
    elif hasattr(rule, 'substep'):
        children = [rule.substep]
    steps.append({'title': RULES.get(name, 'Primitive usuelle'), 'lines': lines})
    for child in children:
        ok = explain(child, steps, depth + 1) and ok
    return ok


def quadrature(expr, x, a, b, points=60, pieces=40):
    """Gauss-Legendre composée, pour contrôler un résultat exact."""
    f = sp.lambdify(x, expr, 'numpy')
    nodes, weights = np.polynomial.legendre.leggauss(points)
    edges = np.linspace(a, b, pieces + 1)
    total = 0.0
    with np.errstate(all='ignore'):
        for lo, hi in zip(edges, edges[1:]):
            t = (hi - lo) / 2 * nodes + (hi + lo) / 2
            v = np.asarray(f(t), dtype=complex) + 0 * t
            if np.any(np.abs(v.imag) > 1e-9):
                raise ValueError('La fonction n’est pas réelle sur tout l’intervalle.')
            total += (hi - lo) / 2 * np.sum(weights * v.real)
    if not np.isfinite(total):
        raise ValueError('La fonction n’est pas définie sur tout l’intervalle.')
    return float(total)


def primitive(expr, x):
    F = sp.integrate(expr, x)
    return None if F.has(sp.Integral) else F


def indefinite(f, var):
    x = symbol(var)
    expr = parse(f, [var])
    F = primitive(expr, x)
    if F is None:
        raise ValueError('Aucune primitive exprimable avec les fonctions usuelles n’a été trouvée.')
    F = sp.simplify(F)
    steps = []
    try:
        detailed = explain(integral_steps(expr, x), steps) and bool(steps)
    except Exception:
        steps, detailed = [], False
    steps.append({'title': 'Primitive', 'lines': [f'F({var}) = {pretty(F)} + C']})
    check = same(sp.diff(F, x), expr, expr.free_symbols | {x})
    return result(f'∫ f d{var} = {pretty(F)} + C', 'Recherche de primitive', 'F′ = f ; la constante C est arbitraire.', steps,
                  checks=[f'Dérivée de F = fonction de départ {"✓" if check else "✗ (non confirmé)"}'], detailed=detailed)


def definite_value(expr, x, a, b, steps):
    """Intégrale définie, coupée aux points où la fonction n'est pas définie."""
    if a == b:
        return sp.Integer(0)
    sign = 1
    if (a - b).is_positive:
        a, b, sign = b, a, -1
    cuts = []
    try:
        for s in sp.singularities(expr, x):
            if s.is_real and (s - a).is_positive and (b - s).is_positive:
                cuts.append(s)
    except (NotImplementedError, TypeError, ValueError):
        pass
    cuts.sort(key=lambda s: float(sp.N(s)))
    F = primitive(expr, x)
    if F is None:
        return None
    steps.append({'title': 'Primitive', 'lines': [f'F = {pretty(F)}']})
    total = sp.Integer(0)
    edges = [a] + cuts + [b]
    for lo, hi in zip(edges, edges[1:]):
        top = sp.limit(F, x, hi, '-') if hi != sp.oo else sp.limit(F, x, sp.oo)
        bottom = sp.limit(F, x, lo, '+') if lo != -sp.oo else sp.limit(F, x, -sp.oo)
        improper = hi in cuts or lo in cuts or sp.oo in (hi, -lo)
        steps.append({'title': f'De {show(lo)} à {show(hi)}' + (' (intégrale impropre : limites)' if improper else ''),
                      'lines': [f'F en {show(hi)} = {show(top)}', f'F en {show(lo)} = {show(bottom)}']})
        if any(v.has(sp.oo, -sp.oo, sp.zoo, sp.nan, sp.AccumBounds) for v in (top, bottom)):
            return sp.zoo
        total += top - bottom
    return sign * sp.simplify(total)


def definite(f, var, a, b):
    x = symbol(var)
    expr = parse(f, [var])
    lo, hi = bound(a), bound(b)
    if expr.free_symbols - {x}:
        raise ValueError('Une seule variable pour une intégrale définie (voir intégrales double et triple).')
    steps = []
    value = definite_value(expr, x, lo, hi, steps)
    formula = '∫ de a à b = F(b) − F(a) ; pour une borne infinie ou un point non défini, on prend la limite.'
    if value == sp.zoo:
        return result('L’intégrale diverge (ou n’est pas définie).', 'Théorème fondamental de l’analyse', formula, steps)
    finite = lo.is_finite and hi.is_finite
    if value is None:
        if not finite:
            raise ValueError('Pas de primitive exacte : l’intégrale impropre ne peut pas être évaluée ici.')
        n = quadrature(expr, x, float(lo), float(hi))
        return result(f'∫ ≈ {number(n)}', 'Intégration numérique (Gauss-Legendre)', 'Valeur approchée.', [{'title': 'Pas de primitive exacte', 'lines': ['Calcul numérique.']}],
                      note='Résultat numérique approché.', detailed=False)
    checks = []
    if finite:
        try:
            n = quadrature(expr, x, float(lo), float(hi))
            ok = abs(n - float(sp.N(value))) <= 1e-6 * max(1, abs(n))
            checks.append(f'Contrôle numérique ≈ {number(n)} {"✓" if ok else "✗ (écart : singularité probable)"}')
        except (ValueError, TypeError):
            checks.append('Contrôle numérique impossible (point non défini dans l’intervalle).')
    return result(f'∫ = {valued(value)}', 'Théorème fondamental de l’analyse', formula, steps, checks=checks)


def multiple(f, levels):
    symbols = [symbol(v) for v, _, _ in levels]
    if len(set(symbols)) != len(symbols):
        raise ValueError('Les variables d’intégration doivent être différentes.')
    expr = parse(f, [v for v, _, _ in levels])
    if expr.free_symbols - set(symbols):
        raise ValueError('La fonction contient une variable sans bornes d’intégration.')
    current, steps = expr, []
    for i, (v, a, b) in enumerate(levels):
        x = symbol(v)
        lo, hi = bound(a), bound(b)
        if any(symbols[j] in (lo.free_symbols | hi.free_symbols) for j in range(i + 1)):
            raise ValueError(f'Les bornes de {v} ne peuvent dépendre que des variables extérieures.')
        value = sp.integrate(current, (x, lo, hi))
        if value.has(sp.Integral):
            raise ValueError(f'L’intégrale en {v} n’a pas de forme exacte ici.')
        value = sp.simplify(value)
        steps.append({'title': f'Intégration en {v}, de {show(lo)} à {show(hi)}', 'lines': [f'∫ ({pretty(current)}) d{v} = {pretty(value)}']})
        current = value
    if current.has(sp.oo, -sp.oo, sp.zoo, sp.nan):
        return result('L’intégrale diverge.', 'Intégrations successives', 'Théorème de Fubini.', steps)
    return result(f'Intégrale = {valued(current)}', 'Intégrations successives', 'On intègre de l’intérieur vers l’extérieur, les autres variables restant constantes (Fubini).', steps)


# ---------- Limites et séries ----------
def limit(f, var, point, side):
    x = symbol(var)
    expr = parse(f, [var])
    a = bound(point)
    steps = [{'title': 'Fonction', 'lines': [pretty(expr)]}]
    if a in (sp.oo, -sp.oo):
        value = sp.limit(expr, x, a)
        sides = [value]
    else:
        direct = expr.subs(x, a)
        steps.append({'title': f'Substitution directe en {var} = {show(a)}', 'lines': ['Forme indéterminée ou non définie.' if direct.has(sp.nan, sp.zoo) else pretty(direct)]})
        wanted = ['-', '+'] if side == 'both' else ['-' if side == 'left' else '+']
        sides = [sp.limit(expr, x, a, d) for d in wanted]
        steps.append({'title': 'Limites latérales', 'lines': [f'{"à gauche" if d == "-" else "à droite"} : {show(v)}' for d, v in zip(wanted, sides)]})
    if any(isinstance(v, sp.Limit) or v.has(sp.AccumBounds) for v in sides):
        summary = 'La limite n’existe pas (la fonction oscille) ou n’a pas pu être calculée.'
    elif len(sides) == 2 and sides[0] != sides[1]:
        summary = f'La limite n’existe pas : {show(sides[0])} à gauche, {show(sides[1])} à droite.'
    else:
        summary = f'lim = {valued(sides[0]) if sides[0] not in (sp.oo, -sp.oo) else show(sides[0])}'
    return result(summary, 'Calcul de limite', 'La limite existe si les limites à gauche et à droite sont égales.', steps, detailed=False)


def taylor(f, var, point, order):
    x = symbol(var)
    expr = parse(f, [var])
    a, n = bound(point), int(order)
    if not 0 <= n <= 12:
        raise ValueError('L’ordre va de 0 à 12.')
    if not a.is_finite:
        raise ValueError('Le point doit être un nombre.')
    d, total, steps = expr, sp.Integer(0), []
    for k in range(n + 1):
        value = sp.simplify(d.subs(x, a))
        if value.has(sp.nan, sp.zoo, sp.oo, -sp.oo):
            raise ValueError(f'La dérivée d’ordre {k} n’est pas définie en ce point : pas de développement de Taylor.')
        total += value / sp.factorial(k) * (x - a)**k
        steps.append({'title': f'Ordre {k}', 'lines': [f'f^({k}) = {pretty(d)}', f'f^({k})({show(a)}) = {pretty(value)}', f'coefficient : {pretty(value / sp.factorial(k))}']})
        if k < n:
            d = sp.simplify(sp.diff(d, x))
    if a == 0:
        # Par puissances croissantes : 1 + x + x²/2 + …
        terms = sorted(sp.Add.make_args(total), key=lambda term: term.as_coeff_exponent(x)[1])
        shown = ' + '.join(pretty(term) for term in terms).replace('+ −', '− ')
    else:
        shown = pretty(total)
    u = var if a == 0 else f'({var} − {show(a)})'
    return result(f'f({var}) = {shown} + o({u}^{n})', 'Formule de Taylor', 'f(x) = Σ f⁽ᵏ⁾(a)/k!·(x − a)ᵏ + reste.', steps)


def series(f, var, start, end):
    n = sp.Symbol(var, integer=True)
    names = dict(NAMES)
    names[var] = n
    term = parse_expr(f, local_dict=names, transformations=TRANSFORMS)
    a, b = bound(start), bound(end)
    if not a.is_integer:
        raise ValueError('Le premier indice doit être entier.')
    if term.free_symbols - {n}:
        raise ValueError(f'Le terme ne doit dépendre que de {var}.')
    first = [f'u({k}) = {pretty(term.subs(n, k))}' for k in range(int(a), int(a) + 5) if b == sp.oo or k <= b]
    steps = [{'title': 'Premiers termes', 'lines': first}]
    total = sp.Sum(term, (n, a, b))
    if b == sp.oo:
        try:
            converges = total.is_convergent()
        except NotImplementedError:
            converges = None
        general = sp.limit(term, n, sp.oo)
        steps.append({'title': 'Limite du terme général', 'lines': [f'lim u({var}) = {show(general)}']})
        if converges is None:
            raise ValueError('La convergence de cette série n’a pas pu être décidée.')
        if not converges:
            return result('La série diverge.', 'Étude de convergence', 'Si le terme général ne tend pas vers 0, la série diverge ; 0 ne suffit pas pour converger.', steps, detailed=False)
    elif not b.is_integer or b - a > 100000:
        raise ValueError('Le dernier indice doit être entier (100 000 termes au plus) ou ∞.')
    value = total.doit()
    if value.has(sp.Sum):
        approxim = sp.N(total, 12)
        return result(f'Σ ≈ {number(approxim)}', 'Somme numérique', 'La série converge ; aucune forme exacte trouvée.', steps, note='Valeur approchée.', detailed=False)
    value = sp.simplify(value)
    return result(f'Σ = {valued(value)}', 'Somme de série' if b == sp.oo else 'Somme de suite', 'La série converge.' if b == sp.oo else 'Somme d’un nombre fini de termes.', steps, detailed=False)


OPERATIONS = {
    'derive': lambda v: derive(v['f'], v['var'], v['order']),
    'gradient': lambda v: gradient(v['f']),
    'implicit': lambda v: implicit(v['f']),
    'study': lambda v: study(v['f']),
    'indefinite': lambda v: indefinite(v['f'], v['var']),
    'definite': lambda v: definite(v['f'], v['var'], v['a'], v['b']),
    'double': lambda v: multiple(v['f'], [(v['var'], v['a'], v['b']), (v['var2'], v['c'], v['d'])]),
    'triple': lambda v: multiple(v['f'], [(v['var'], v['a'], v['b']), (v['var2'], v['c'], v['d']), (v['var3'], v['g'], v['h'])]),
    'limit': lambda v: limit(v['f'], v['var'], v['point'], v['side']),
    'taylor': lambda v: taylor(v['f'], v['var'], v['point'], v['order']),
    'series': lambda v: series(v['f'], v['var'], v['a'], v['b']),
}


def analysis_json(payload):
    p = json.loads(payload)
    return json.dumps(OPERATIONS[p['op']](p['values']))
