"""Valeurs et vecteurs propres ; décomposition QR."""
import json
import numpy as np
import sympy as sp


def number(z, digits=8):
    f = lambda t: format(t, f'.{digits}g').replace('.', ',').replace('-', '−')
    z = complex(z)
    re_, im = z.real, z.imag
    if abs(im) < 1e-9 * max(1, abs(re_)):
        return f(0 if abs(re_) < 1e-10 else re_)
    part = ('' if abs(abs(im) - 1) < 1e-10 else f(abs(im))) + 'i'
    if abs(re_) < 1e-10:
        return ('−' if im < 0 else '') + part
    return f'{f(re_)} {"−" if im < 0 else "+"} {part}'


def pretty(v):
    return sp.sstr(v).replace('**', '^').replace('sqrt', '√').replace('I', 'i').replace('*', '·').replace('-', '−')


def eigen(a):
    n = len(a)
    if n != len(a[0]):
        raise ValueError('La matrice doit être carrée.')
    M = sp.Matrix([[sp.Rational(v) for v in row] for row in a])
    lam = sp.Symbol('λ')
    charpoly = M.charpoly(lam).as_expr()
    values = []  # (exact ou '', valeur numérique, multiplicité)
    for factor, multiplicity in sp.factor_list(charpoly)[1]:
        p = sp.Poly(factor, lam)
        if p.degree() <= 2:
            for root, m in sp.roots(p).items():
                values.append((pretty(sp.radsimp(root)), complex(sp.N(root, 30)), multiplicity * m))
        else:
            values += [('', complex(r), multiplicity) for r in p.nroots(n=30, maxsteps=200)]
    values.sort(key=lambda t: (t[1].real, t[1].imag))
    A = np.array(M.evalf(20).tolist(), dtype=float)
    scale = max(1.0, np.linalg.norm(A))
    pairs, total, worst = [], 0, 0.0
    for exact, value, multiplicity in values:
        B = A - value * np.eye(n)
        _, s, vh = np.linalg.svd(B)
        size = max(1, min(multiplicity, int(np.sum(s < 1e-7 * scale))))
        vectors = []
        for v in vh[-size:].conj():
            v = v / v[np.argmax(np.abs(v))]
            worst = max(worst, float(np.linalg.norm(A @ v - value * v)))
            vectors.append([number(t, 6) for t in v])
        total += size
        pairs.append({'exact': exact, 'approx': number(value), 'multiplicity': multiplicity, 'vectors': vectors})
    steps = [
        {'title': 'Polynôme caractéristique det(λI − A)', 'lines': [f'P(λ) = {pretty(charpoly)}']},
        {'title': 'Factorisation', 'lines': [f'P(λ) = {pretty(sp.factor(charpoly))}']},
        {'title': 'Les valeurs propres sont les racines de P', 'lines': [f"λ = {p['exact'] or p['approx']}" + (f" (multiplicité {p['multiplicity']})" if p['multiplicity'] > 1 else '') for p in pairs]},
        {'title': 'Pour chaque λ, les vecteurs propres résolvent (A − λI)·v = 0', 'lines': [f"λ ≈ {p['approx']} : " + ' ; '.join('v = (' + ' ; '.join(v) + ')' for v in p['vectors']) for p in pairs]},
    ]
    note = 'La matrice est diagonalisable.' if total == n else 'La matrice n’est pas diagonalisable : il manque des vecteurs propres.'
    return {'pairs': pairs, 'steps': steps, 'note': note, 'checks': [f'A·v = λ·v : écart maximal {worst:.1e} {"✓" if worst < 1e-6 * scale else "✗ (précision insuffisante)"}']}


def qr(a):
    A = np.array([[float(sp.Rational(v)) for v in row] for row in a])
    m, n = A.shape
    if m < n or np.linalg.matrix_rank(A) < n:
        raise ValueError('La décomposition QR demande des colonnes linéairement indépendantes.')
    Q, R, steps = np.zeros((m, n)), np.zeros((n, n)), []
    for j in range(n):
        u = A[:, j].copy()
        lines = [f'a{j + 1} = (' + ' ; '.join(number(t, 6) for t in u) + ')']
        for i in range(j):
            R[i, j] = Q[:, i] @ u
            u -= R[i, j] * Q[:, i]
            lines.append(f'r{i + 1},{j + 1} = q{i + 1}·a{j + 1} = {number(R[i, j], 6)} ; on retire cette projection')
        R[j, j] = np.linalg.norm(u)
        Q[:, j] = u / R[j, j]
        lines.append(f'r{j + 1},{j + 1} = ‖u‖ = {number(R[j, j], 6)} ; q{j + 1} = u / r = (' + ' ; '.join(number(t, 6) for t in Q[:, j]) + ')')
        steps.append({'title': f'Colonne {j + 1} (Gram-Schmidt)', 'lines': lines})
    error = float(np.max(np.abs(Q @ R - A)))
    ortho = float(np.max(np.abs(Q.T @ Q - np.eye(n))))
    table = lambda X: [[number(t, 6) for t in row] for row in X]
    return {'Q': table(Q), 'R': table(R), 'steps': steps,
            'checks': [f'Q·R = A : écart maximal {error:.1e} {"✓" if error < 1e-8 else "✗"}', f'Qᵀ·Q = I : écart maximal {ortho:.1e} {"✓" if ortho < 1e-8 else "✗"}']}


def matrix_json(payload):
    p = json.loads(payload)
    return json.dumps(eigen(p['a']) if p['op'] == 'eigen' else qr(p['a']))
