"""Systèmes non linéaires : Newton-Raphson amorti, depuis plusieurs points de départ."""
import json
import numpy as np
import sympy as sp
from sympy.parsing.sympy_parser import parse_expr, standard_transformations, implicit_multiplication_application, convert_xor

TRANSFORMS = standard_transformations + (implicit_multiplication_application, convert_xor)
FUNCTIONS = {n: getattr(sp, n) for n in ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'exp', 'sqrt', 'pi']}
FUNCTIONS.update(ln=sp.log, log=lambda x: sp.log(x, 10), abs=sp.Abs, e=sp.E)


def solve_system(equations, variables, guess=None, starts=80, iterations=60):
    symbols = [sp.Symbol(v, real=True) for v in variables]
    names = dict(FUNCTIONS)
    names.update({v: s for v, s in zip(variables, symbols)})
    parse = lambda text: parse_expr(text, local_dict=names, transformations=TRANSFORMS)
    F = sp.Matrix([parse(e.split('=')[0]) - parse(e.split('=')[1]) for e in equations])
    if len(F) != len(symbols):
        raise ValueError(f'{len(F)} équations pour {len(symbols)} inconnues : il en faut autant.')
    J = F.jacobian(symbols)
    f = sp.lambdify(symbols, F, 'numpy')
    jac = sp.lambdify(symbols, J, 'numpy')

    def value(x):
        with np.errstate(all='ignore'):
            v = np.array(f(*x), dtype=complex).ravel()
        if not np.all(np.isfinite(v)) or np.any(np.abs(v.imag) > 1e-12):
            return None
        return v.real

    def newton(x):
        x = np.array(x, dtype=float)
        v = value(x)
        trace = []
        for k in range(iterations):
            if v is None:
                return None
            size = np.linalg.norm(v)
            trace.append((k, x.copy(), size))
            if size < 1e-11:
                return x, trace
            try:
                with np.errstate(all='ignore'):
                    A = np.array(jac(*x), dtype=float)
                step = np.linalg.solve(A, -v)
            except (np.linalg.LinAlgError, TypeError, ValueError):
                return None
            # Amortissement : on raccourcit le pas tant que l'erreur ne diminue pas.
            damping = 1.0
            while damping > 1e-4:
                trial = x + damping * step
                w = value(trial)
                if w is not None and np.linalg.norm(w) < size:
                    break
                damping /= 2
            else:
                return None
            x, v = trial, w
        return None

    n = len(symbols)
    rng = np.random.default_rng(1)
    points = [guess] if guess else []
    points += [np.full(n, c) for c in (0.5, 1.0, -1.0, 3.0, -3.0)]
    points += [rng.uniform(-r, r, n) for r in (3, 10, 50) for _ in range(starts // 3)]
    found = []
    for p in points:
        out = newton(p)
        if out is None:
            continue
        x, trace = out
        x = np.where(np.abs(x) < 1e-10, 0.0, x)
        if any(np.allclose(x, s['x'], rtol=1e-6, atol=1e-6) for s in found):
            continue
        found.append({'x': x, 'trace': trace, 'residual': float(np.max(np.abs(value(x))))})
        if len(found) >= 12:
            break
    found.sort(key=lambda s: tuple(s['x']))
    return {
        'starts': len(points),
        'equations': [f'{sp.sstr(e)} = 0' for e in F],
        'jacobian': [[sp.sstr(J[i, j]) for j in range(n)] for i in range(n)],
        'solutions': [{
            'x': [float(t) for t in s['x']],
            'residual': s['residual'],
            'trace': [{'k': k, 'x': [float(t) for t in x], 'error': float(e)} for k, x, e in s['trace']],
        } for s in found],
    }


def solve_json(payload):
    return json.dumps(solve_system(**json.loads(payload)))
