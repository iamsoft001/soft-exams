"""SOFT EXAMS: generate original Mathematics practice drills with computed, self-checked answers.
Run: python3 generate_math_drills.py   (writes one CSV per examination body)
Every answer is computed in code. Questions are original, drill-style practice, NOT official past questions."""
import csv, math, random
from fractions import Fraction

SUP = str.maketrans('-0123456789', '⁻⁰¹²³⁴⁵⁶⁷⁸⁹')
def sup(n): return str(n).translate(SUP)
def num(v):
    if isinstance(v, Fraction): return str(v.numerator) if v.denominator == 1 else f'{v.numerator}/{v.denominator}'
    if isinstance(v, float):
        if abs(v - round(v)) < 1e-9: return str(int(round(v)))
        return f'{v:.2f}'.rstrip('0').rstrip('.')
    return str(v)
def lin(c):  # signed linear term for use after x²: "+ x", "- x", "+ 5x", "- 5x"; empty if 0
    if c == 0: return ''
    return (' + ' if c > 0 else ' - ') + ('x' if abs(c) == 1 else f'{abs(c)}x')
def sgn(n, first=False):  # "+ 3" / "- 3"
    return (f'{n}' if first else f'+ {n}') if n >= 0 else (f'-{abs(n)}' if first else f'- {abs(n)}')

def t_lcm(r):
    a, b = r.sample(range(4, 31), 2); l = math.lcm(a, b)
    return f'Find the LCM of {a} and {b}.', l, [a*b, math.gcd(a, b), l+a, l*2, l-b], f'The lowest common multiple of {a} and {b} is {l}.', 1
def t_hcf(r):
    g = r.choice([2,3,4,5,6,7,8,9]); a, b = r.sample(range(2, 13), 2); x, y = g*a, g*b; h = math.gcd(x, y)
    return f'Find the HCF of {x} and {y}.', h, [x*y//h, h*2, h+g, abs(x-y), a*b], f'The highest common factor of {x} and {y} is {h}.', 1
def t_pct(r):
    p = r.choice([5,10,12,15,20,25,30,35,40,45,60,75]); n = r.choice([40,60,80,120,160,200,240,300,400,500,800]); v = p*n/100
    return f'Find {p}% of {n}.', num(v), [num(n/p), num(v+p), num(v*2), num(n-v)], f'{p}/100 × {n} = {num(v)}.', 1
def t_pct_change(r):
    p = r.choice(range(200, 5001, 100)); q = r.choice([10,20,25,50]); up = r.random() < .5; new = p*(100+q)/100 if up else p*(100-q)/100
    return f'The price of an item is ₦{p:,}. Find the new price after a {q}% {"increase" if up else "decrease"}.', f'₦{num(new):s}'.replace('₦'+num(new), '₦'+f'{int(new):,}'), \
        [f'₦{int(p*(100-q)/100 if up else p*(100+q)/100):,}', f'₦{p+q:,}', f'₦{int(p*q/100):,}', f'₦{int(new+q):,}'], f'{"Add" if up else "Subtract"} {q}% of {p:,}: new price = ₦{int(new):,}.', 1
def t_si(r):
    P = r.choice([1000,2000,5000,8000,10000,20000]); R = r.choice([5,8,10,12,15]); T = r.randint(1, 5); I = P*R*T//100
    return f'Find the simple interest on ₦{P:,} for {T} year{"s" if T>1 else ""} at {R}% per annum.', f'₦{I:,}', [f'₦{P+I:,}', f'₦{I*2:,}', f'₦{P*R//100:,}' if T>1 else f'₦{I+P//10:,}', f'₦{I//2:,}'], f'I = PRT/100 = {P} × {R} × {T} / 100 = {I}.', 1
def t_ci(r):
    P = r.choice([10000,20000,50000,100000]); R = r.choice([10,20]); A = P*(100+R)**2//10000; si = P+P*R*2//100
    return f'Find the amount when ₦{P:,} is invested for 2 years at {R}% compound interest per annum.', f'₦{A:,}', [f'₦{si:,}', f'₦{A-P:,}', f'₦{A+P//10:,}', f'₦{P*(100+R)//100:,}'], f'A = P(1 + R/100)² = {P} × {(100+R)/100}² = {A}.', 2
def t_lin(r):
    a = r.randint(2, 9); x = r.choice([v for v in range(-5, 13) if v]); b = r.randint(-10, 15); c = a*x+b
    return f'Solve for x: {a}x {sgn(b)} = {c}.', f'x = {x}', [f'x = {x+1}', f'x = {x-1}', f'x = {-x}', f'x = {x+2}'], f'{a}x = {c} {sgn(-b)} = {c-b}, so x = {x}.', 1
def t_lin2(r):
    a = r.randint(4, 9); c = r.randint(1, a-2); x = r.choice([v for v in range(-4, 11) if v]); b = r.randint(-6, 10); d = b+(a-c)*x
    return f'Solve for x: {a}x {sgn(b)} = {c}x {sgn(d)}.', f'x = {x}', [f'x = {x+1}', f'x = {-x}', f'x = {x-2}', f'x = {x*2}'], f'Collect like terms: {a-c}x = {d-b}, so x = {x}.', 2
def t_quad(r):
    p, q = r.sample([v for v in range(-6, 9) if v], 2); b = -(p+q); c = p*q
    lo, hi = sorted([p, q])
    return f'Solve x²{lin(b)} {sgn(c)} = 0.', f'x = {lo} or x = {hi}', [f'x = {-lo} or x = {-hi}', f'x = {lo} or x = {-hi}', f'x = {-lo} or x = {hi}', f'x = {lo+1} or x = {hi+1}'], f'Factorise: (x {sgn(-p)})(x {sgn(-q)}) = 0.', 2
def t_sim(r):
    x, y = r.sample(range(-3, 13), 2); s, d = x+y, x-y; ask = r.choice(['x', 'y'])
    return f'If x + y = {s} and x - y = {d}, find the value of {ask}.', (x if ask == 'x' else y), [(x if ask=='x' else y)+1, (x if ask=='x' else y)-1, (y if ask=='x' else x), s], f'Adding gives 2x = {s+d}, so x = {x}; then y = {y}.', 2
def t_idx(r):
    m, n, k = r.randint(2, 7), r.randint(2, 7), r.randint(1, 6)
    if m+n-k <= 0: return None
    return f'Simplify x{sup(m)} × x{sup(n)} ÷ x{sup(k)}.', f'x{sup(m+n-k)}', [f'x{sup(m*n-k) if m*n-k>0 else m*n}', f'x{sup(m+n+k)}', f'x{sup(m+n)}', f'x{sup(abs(m-n)+k)}'], f'Add the indices when multiplying and subtract when dividing: {m} + {n} - {k} = {m+n-k}.', 1
def t_std(r):
    m = r.choice(['1.2','2.5','3.6','4.5','5.8','6.4','7.5','8.1','9.2','1.75','2.34']); k = r.choice([-6,-5,-4,-3,-2,3,4,5,6,7])
    val = float(m) * 10**k; s = f'{val:.10f}'.rstrip('0').rstrip('.') if k < 0 else str(int(round(val)))
    return f'Express {s} in standard form.', f'{m} × 10{sup(k)}', [f'{m} × 10{sup(k+1)}', f'{m} × 10{sup(k-1)}', f'{m} × 10{sup(-k)}', f'{float(m)*10:g} × 10{sup(k-1)}'], f'Move the decimal point so that one non-zero digit is before it: {m} × 10{sup(k)}.', 1
def t_b2(r):
    n = r.randint(9, 127)
    return f'Convert {bin(n)[2:]} from base two to base ten.', n, [n+1, n-1, n+2, n+4], f'Sum the place values of the 1s in {bin(n)[2:]}: {n}.', 1
def t_b10(r):
    n = r.randint(6, 63); b = bin(n)[2:]
    return f'Convert {n} from base ten to base two.', b, [bin(n+1)[2:], bin(n-1)[2:], b[::-1] if b[::-1] != b else bin(n+2)[2:], bin(n+3)[2:]], f'Divide repeatedly by 2: {n} = {b} in base two.', 1
def t_log(r):
    b = r.choice([2,3,5,10]); i, j = r.randint(1, 4), r.randint(1, 4)
    if r.random() < .5: return f'Evaluate log{b} {b**(i+j)}.'.replace(f'log{b}', f'log base {b} of'), i+j, [i*j, i+j+1, i+j-1, b], f'{b}^{i+j} = {b**(i+j)}, so the logarithm is {i+j}.', 2
    return f'Evaluate log base {b} of {b**i} + log base {b} of {b**j}.', i+j, [i*j, i+j+1, i+j-1, b*(i+j)], f'Each term equals the power: {i} + {j} = {i+j}.', 2
def t_area(r):
    k = r.choice(['rect', 'tri', 'circ'])
    if k == 'rect': l, w = r.sample(range(3, 26), 2); return f'Find the area of a rectangle {l} cm long and {w} cm wide.', f'{l*w} cm²', [f'{2*(l+w)} cm²', f'{l+w} cm²', f'{l*w//2 if l*w%2==0 else l*w+1} cm²', f'{l*w+l} cm²'], f'Area = length × width = {l*w} cm².', 1
    if k == 'tri': b, h = r.randint(4, 24), r.randint(4, 24)
    if k == 'tri':
        if (b*h) % 2: b += 1
        return f'Find the area of a triangle with base {b} cm and height {h} cm.', f'{b*h//2} cm²', [f'{b*h} cm²', f'{b+h} cm²', f'{b*h//2+b} cm²', f'{(b+h)//2} cm²'], f'Area = ½ × base × height = {b*h//2} cm².', 1
    rr = 7*r.randint(1, 4); a = 22*rr*rr//7
    return f'Find the area of a circle of radius {rr} cm. (Take π = 22/7.)', f'{a} cm²', [f'{2*22*rr//7} cm²', f'{a*2} cm²', f'{22*rr*rr//7//rr*2*rr//2 if False else a+rr} cm²', f'{a-rr} cm²'], f'Area = πr² = 22/7 × {rr}² = {a} cm².', 2
def t_perim(r):
    l, w = r.sample(range(3, 30), 2)
    return f'Find the perimeter of a rectangle {l} cm by {w} cm.', f'{2*(l+w)} cm', [f'{l*w} cm', f'{l+w} cm', f'{2*(l+w)+2} cm', f'{2*l*w} cm'], f'Perimeter = 2(l + w) = {2*(l+w)} cm.', 1
def t_vol(r):
    if r.random() < .5:
        l, w, h = r.sample(range(2, 16), 3); return f'Find the volume of a cuboid {l} cm by {w} cm by {h} cm.', f'{l*w*h} cm³', [f'{2*(l*w+w*h+l*h)} cm³', f'{l+w+h} cm³', f'{l*w*h+l} cm³', f'{l*w*h//2 if (l*w*h)%2==0 else l*w*h-1} cm³'], f'Volume = l × w × h = {l*w*h} cm³.', 1
    rr, h = 7, r.randint(2, 20); v = 22*rr*rr*h//7
    return f'Find the volume of a cylinder of radius 7 cm and height {h} cm. (Take π = 22/7.)', f'{v} cm³', [f'{v//rr} cm³', f'{v*2} cm³', f'{2*22*rr*h//7} cm³', f'{v+h} cm³'], f'Volume = πr²h = 22/7 × 49 × {h} = {v} cm³.', 2
def t_poly(r):
    n = r.choice([5,6,7,8,9,10,12]); k = r.choice(['sum', 'ext'])
    if k == 'sum' or 360 % n: return f'Find the sum of the interior angles of a polygon with {n} sides.', f'{(n-2)*180}°', [f'{n*180}°', f'{(n-1)*180}°', f'{(n-2)*90}°', '360°' if (n-2)*180 != 360 else '720°'], f'Sum = (n - 2) × 180° = {(n-2)*180}°.', 1
    return f'Find the size of each exterior angle of a regular polygon with {n} sides.', f'{360//n}°', [f'{(n-2)*180//n}°', f'{180//n}°', f'{360//n*2}°', f'{n}°'], f'Exterior angle = 360° ÷ {n} = {360//n}°.', 2
def t_tri3(r):
    a, b = r.randint(20, 85), r.randint(20, 85)
    if a+b >= 170: return None
    return f'Two angles of a triangle are {a}° and {b}°. Find the third angle.', f'{180-a-b}°', [f'{a+b}°', f'{180-a}°', f'{90-a}°', f'{360-a-b}°'], f'180° - ({a}° + {b}°) = {180-a-b}°.', 1
TRIP = [(3,4,5),(5,12,13),(8,15,17),(7,24,25),(6,8,10)]
def t_pyth(r):
    a, b, c = r.choice(TRIP); k = r.randint(1, 4); a, b, c = a*k, b*k, c*k
    if r.random() < .5: return f'A right-angled triangle has perpendicular sides {a} cm and {b} cm. Find the hypotenuse.', f'{c} cm', [f'{a+b} cm', f'{c+1} cm', f'{abs(b-a)} cm', f'{c-1} cm'], f'c² = {a}² + {b}² = {c*c}, so c = {c}.', 2
    return f'The hypotenuse of a right-angled triangle is {c} cm and one side is {a} cm. Find the other side.', f'{b} cm', [f'{c-a} cm', f'{b+1} cm', f'{b-1} cm', f'{c+a} cm'], f'b² = {c}² - {a}² = {b*b}, so b = {b}.', 2
def t_mean(r):
    xs = [r.randint(1, 30) for _ in range(4)]; last = r.randint(1, 30)
    while (sum(xs)+last) % 5: last += 1
    xs.append(last); m = sum(xs)//5
    return f'Find the mean of {", ".join(map(str, xs))}.', m, [m+1, m-1, sorted(xs)[2], m+2], f'Sum = {sum(xs)}; mean = {sum(xs)} ÷ 5 = {m}.', 1
def t_median(r):
    n = r.choice([5, 7]); xs = r.sample(range(1, 40), n); md = sorted(xs)[n//2]
    return f'Find the median of {", ".join(map(str, xs))}.', md, [sorted(xs)[n//2-1], sorted(xs)[n//2+1], xs[n//2] if xs[n//2] != md else sorted(xs)[0], sum(xs)//n if sum(xs)//n != md else md+1], f'Arranged in order: {", ".join(map(str, sorted(xs)))}. The middle value is {md}.', 1
def t_mode(r):
    base = r.sample(range(1, 20), 4); m = base[0]; xs = base + [m, m] + [base[1]]; r.shuffle(xs)
    return f'Find the mode of {", ".join(map(str, xs))}.', m, [base[1], base[2], base[3], sorted(xs)[len(xs)//2] if sorted(xs)[len(xs)//2] != m else max(xs)+1], f'{m} appears most often (3 times).', 1
def t_range(r):
    xs = r.sample(range(1, 60), 6)
    return f'Find the range of {", ".join(map(str, xs))}.', max(xs)-min(xs), [max(xs), max(xs)-min(xs)+1, min(xs), max(xs)+min(xs)], f'Range = {max(xs)} - {min(xs)} = {max(xs)-min(xs)}.', 1
def t_prob(r):
    a, b, c = r.randint(2, 9), r.randint(2, 9), r.randint(1, 8); t = a+b+c; col = r.choice(['red', 'blue', 'green']); n = {'red': a, 'blue': b, 'green': c}[col]
    other = [{'red': a, 'blue': b, 'green': c}[x] for x in ['red','blue','green'] if x != col]
    return f'A bag contains {a} red, {b} blue and {c} green balls. A ball is picked at random. Find the probability that it is {col}.', num(Fraction(n, t)), [num(Fraction(n, t-n)), num(Fraction(t-n, t)), num(Fraction(other[0], t)), num(Fraction(n, t+1))], f'{n} out of {t} balls are {col}: {n}/{t}.', 1
def t_grad(r):
    x1, y1, x2, y2 = r.randint(-4, 6), r.randint(-4, 8), r.randint(-4, 6), r.randint(-4, 8)
    if x1 == x2 or y1 == y2: return None
    g = Fraction(y2-y1, x2-x1)
    return f'Find the gradient of the line through ({x1}, {y1}) and ({x2}, {y2}).', num(g), [num(-g), num(Fraction(x2-x1, y2-y1)), num(Fraction(y2+y1, x2+x1)) if x2+x1 else num(g+1), num(g+1)], f'Gradient = (y₂ - y₁)/(x₂ - x₁) = {y2-y1}/{x2-x1} = {num(g)}.', 2
def t_mid(r):
    x1, y1 = r.randint(-6, 10), r.randint(-6, 10); x2, y2 = x1 + 2*r.randint(1, 6), y1 + 2*r.randint(-5, 5)
    return f'Find the midpoint of the line joining ({x1}, {y1}) and ({x2}, {y2}).', f'({(x1+x2)//2}, {(y1+y2)//2})', [f'({x2-x1}, {y2-y1})', f'({(x1+x2)//2+1}, {(y1+y2)//2})', f'({(y1+y2)//2}, {(x1+x2)//2})' if (y1+y2)//2 != (x1+x2)//2 else f'({x1+x2}, {y1+y2})', f'({x1+x2}, {y1+y2})'], 'The midpoint is the average of the x-values and of the y-values.', 1
def t_dist(r):
    a, b, c = r.choice(TRIP[:4]); k = r.randint(1, 3); x1, y1 = r.randint(-5, 5), r.randint(-5, 5)
    return f'Find the distance between ({x1}, {y1}) and ({x1+a*k}, {y1+b*k}).', c*k, [(a+b)*k, c*k+1, c*k-1, abs(b-a)*k], f'd = √(({a*k})² + ({b*k})²) = {c*k}.', 2
def t_diff(r):
    a, n, b = r.randint(2, 9), r.randint(2, 5), r.randint(1, 9); d = f'{a*n}x{sup(n-1)}' if n > 2 else f'{a*n}x'
    ans = f'{d} + {b}'
    return f'Differentiate {a}x{sup(n)} + {b}x with respect to x.', ans, [f'{a*n}x{sup(n)} + {b}', f'{a}x{sup(n-1)} + {b}', f'{d}', f'{a*n}x{sup(n-1)} + {b}x'] if n > 2 else [f'{a*n}x{sup(n)} + {b}', f'{a}x + {b}', f'{d}', f'{a*n}x + {b}x'], f'Multiply by the power and reduce it by one; the derivative of {b}x is {b}.', 2
def t_int(r):
    m = r.randint(1, 5); a = 3*m; k = r.randint(1, 3)
    return f'Evaluate the definite integral of {a}x² from x = 0 to x = {k}.', m*k**3, [a*k**3, m*k**2, a*k, m*k**3+m], f'∫{a}x² dx = {m}x³; at x = {k}: {m} × {k**3} = {m*k**3}.', 3
def t_perm(r):
    n = r.randint(5, 9); k = r.randint(2, 3)
    if r.random() < .5: v = math.perm(n, k); return f'Evaluate ⁿPᵣ with n = {n} and r = {k}.', v, [math.comb(n, k), v+n, v-k, math.factorial(n)//math.factorial(k)], f'P = n!/(n - r)! = {v}.', 2
    v = math.comb(n, k); return f'In how many ways can {k} students be chosen from {n}?', v, [math.perm(n, k), v+1, v-1, n*k], f'C({n},{k}) = {v}.', 2
def t_ratio(r):
    a, b, c = r.sample(range(1, 8), 3); s = r.randint(2, 12) * (a+b+c); big = r.random() < .5; v = s//(a+b+c)*(max(a, b, c) if big else min(a, b, c))
    return f'₦{s:,} is shared in the ratio {a} : {b} : {c}. Find the {"largest" if big else "smallest"} share.', f'₦{v:,}', [f'₦{s//(a+b+c):,}', f'₦{v+s//(a+b+c):,}', f'₦{s//3:,}', f'₦{(v*2):,}'], f'One part = {s:,} ÷ {a+b+c} = {s//(a+b+c):,}; the {"largest" if big else "smallest"} share is {v:,}.', 2
def t_speed(r):
    sp, t = r.choice([30, 40, 45, 50, 60, 72, 80, 90]), r.randint(2, 6); d = sp*t
    if r.random() < .5: return f'A car travels {d} km in {t} hours. Find its average speed.', f'{sp} km/h', [f'{d*t} km/h', f'{sp+t} km/h', f'{sp*2} km/h', f'{d-t} km/h'], f'Speed = distance ÷ time = {d} ÷ {t} = {sp}.', 1
    return f'A bus travels at {sp} km/h for {t} hours. How far does it travel?', f'{d} km', [f'{sp+t} km', f'{d//t} km' if d//t != d else f'{d+1} km', f'{d*2} km', f'{d-sp} km'], f'Distance = speed × time = {d} km.', 1
def t_sets(r):
    a, b = r.randint(10, 40), r.randint(10, 40); c = r.randint(2, min(a, b)-1)
    return f'If n(A) = {a}, n(B) = {b} and n(A ∩ B) = {c}, find n(A ∪ B).', a+b-c, [a+b, a+b+c, a+b-2*c, a-c], 'n(A ∪ B) = n(A) + n(B) - n(A ∩ B).', 1
def t_ap(r):
    a, d, n = r.randint(1, 10), r.randint(2, 7), r.randint(5, 15)
    if r.random() < .5: v = a+(n-1)*d; return f'Find the {n}th term of the arithmetic progression {a}, {a+d}, {a+2*d}, ...', v, [a+n*d, a+(n-2)*d, v+d, a*n+d], f'Tₙ = a + (n - 1)d = {a} + {n-1} × {d} = {v}.', 2
    if (n*(2*a+(n-1)*d)) % 2: return None
    v = n*(2*a+(n-1)*d)//2; return f'Find the sum of the first {n} terms of the arithmetic progression {a}, {a+d}, {a+2*d}, ...', v, [v+n, v-d, a+(n-1)*d, n*(a+(n-1)*d)], f'Sₙ = n/2 [2a + (n - 1)d] = {v}.', 3
def t_gp(r):
    a, q, n = r.randint(1, 5), r.choice([2, 3]), r.randint(4, 7); v = a*q**(n-1)
    return f'Find the {n}th term of the geometric progression {a}, {a*q}, {a*q*q}, ...', v, [a*q**n, a*q*(n-1), v+a, a+(n-1)*q], f'Tₙ = a rⁿ⁻¹ = {a} × {q}^{n-1} = {v}.', 2
def t_subst(r):
    a, b, c, x = r.randint(2, 6), r.randint(1, 9), r.randint(1, 9), r.randint(-3, 5); v = a*x*x-b*x+c
    return f'Evaluate {a}x² - {b}x + {c} when x = {x}.', v, [a*x*x+b*x+c, v+1, v-2, a*x-b*x+c], f'Substitute x = {x}: {a*x*x} {sgn(-b*x)} {sgn(c)} = {v}.', 1
def t_expand(r):
    a, b = r.sample([v for v in range(-8, 10) if v], 2)
    e = f'x²{lin(a+b)} {sgn(a*b)}'
    return f'Expand (x {sgn(a)})(x {sgn(b)}).', e, [f'x²{lin(a-b)} {sgn(a*b)}', f'x²{lin(a+b)} {sgn(a+b)}', f'x²{lin(a*b)} {sgn(a+b)}', f'x²{lin(-(a+b))} {sgn(a*b)}'], f'Multiply out: x² + ({a} + {b})x + {a}×{b}.', 2
def t_var(r):
    k, x1, x2 = r.randint(2, 9), r.randint(2, 9), r.randint(10, 20)
    return f'y varies directly as x. If y = {k*x1} when x = {x1}, find y when x = {x2}.', k*x2, [k*x2+k, x2+k, k*x2-k, x2*x1], f'y = kx with k = {k}; so y = {k} × {x2} = {k*x2}.', 2
TR = {'sin 30°': Fraction(1, 2), 'cos 60°': Fraction(1, 2), 'tan 45°': Fraction(1), 'sin 90°': Fraction(1), 'cos 0°': Fraction(1), 'cos 90°': Fraction(0), 'sin 0°': Fraction(0), 'tan 0°': Fraction(0)}
def t_trig(r):
    (n1, v1), (n2, v2) = r.sample(list(TR.items()), 2); op = r.choice(['+', '×']); ans = v1+v2 if op == '+' else v1*v2
    wrong = [v1-v2 if op == '+' else v1+v2, ans+Fraction(1, 2), ans+1, Fraction(1, 4) if ans != Fraction(1, 4) else Fraction(3, 4)]
    return f'Evaluate {n1} {op} {n2}.', num(ans), [num(w) for w in wrong], f'{n1} = {num(v1)} and {n2} = {num(v2)}.', 1
def t_frac(r):
    a, c = r.randint(1, 5), r.randint(1, 5); b, d = r.randint(2, 9), r.randint(2, 9)
    if a >= b or c >= d or b == d: return None
    f = Fraction(a, b) + Fraction(c, d)
    return f'Evaluate {a}/{b} + {c}/{d}.', num(f), [num(Fraction(a+c, b+d)), num(Fraction(a*c, b*d)), num(f+Fraction(1, b*d)), num(abs(Fraction(a, b)-Fraction(c, d)))], f'Use a common denominator {b*d}: ({a*d} + {c*b})/{b*d} = {num(f)}.', 2
def t_profit(r):
    cp = r.choice(range(200, 5001, 200)); p = r.choice([10, 20, 25, 40, 50]); sp = cp*(100+p)//100
    if cp*(100+p) % 100: return None
    return f'A trader buys an article for ₦{cp:,} and sells it for ₦{sp:,}. Find the percentage profit.', f'{p}%', [f'{p+5}%', f'{p*2}%', f'{max(p-5,1)}%', f'{round(100*(sp-cp)/sp)}%' if round(100*(sp-cp)/sp) != p else f'{p+10}%'], f'Profit = {sp-cp:,}; % profit = {sp-cp:,}/{cp:,} × 100 = {p}%.', 2

TEMPLATES = [t_lcm,t_hcf,t_pct,t_pct_change,t_si,t_ci,t_lin,t_lin2,t_quad,t_sim,t_idx,t_std,t_b2,t_b10,t_log,t_area,t_perim,t_vol,t_poly,t_tri3,t_pyth,
             t_mean,t_median,t_mode,t_range,t_prob,t_grad,t_mid,t_dist,t_diff,t_int,t_perm,t_ratio,t_speed,t_sets,t_ap,t_gp,t_subst,t_expand,t_var,t_trig,t_frac,t_profit]
FIELDS = ['body','subject','topic','subtopic','year','qtype','text','option_a','option_b','option_c','option_d','correct','explanation','difficulty','marks','source_kind','source_info','status']
NOTE = 'Original practice drill generated by SOFT EXAMS with a computed answer. Not an official past question.'

def existing_texts(body):
    import glob, os
    out = set()
    for path in glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), '*.csv')):
        if 'drills' in path: continue          # only protect against the hand-written packs
        with open(path, encoding='utf-8-sig') as f:
            out |= {r['text'] for r in csv.DictReader(f) if r['body'] == body and r['subject'] == 'Mathematics'}
    return out

def build(body, seed, per_template):
    rng = random.Random(seed); rows, seen = [], set(existing_texts(body))
    for t in TEMPLATES:
        made = tries = 0
        while made < per_template and tries < per_template * 40:
            tries += 1; out = t(rng)
            if not out: continue
            text, correct, wrongs, expl, diff = out; c = str(correct)
            uniq = []
            for w in wrongs:
                w = str(w)
                if w != c and w not in uniq and not w.startswith('-0'): uniq.append(w)
            if len(uniq) < 3 or text in seen: continue
            seen.add(text); opts = uniq[:3]; pos = len(rows) % 4; opts.insert(pos, c)
            rows.append(dict(body=body, subject='Mathematics', topic='', subtopic='', year='', qtype='objective', text=text,
                option_a=opts[0], option_b=opts[1], option_c=opts[2], option_d=opts[3], correct='ABCD'[pos], explanation=expl,
                difficulty=diff, marks=1, source_kind='original_practice', source_info=NOTE, status='pending')); made += 1
    rng.shuffle(rows)
    for i, rw in enumerate(rows): pos = i % 4; opts = [rw['option_a'], rw['option_b'], rw['option_c'], rw['option_d']]; cor = opts['ABCD'.index(rw['correct'])]; opts.remove(cor); opts.insert(pos, cor); rw.update(option_a=opts[0], option_b=opts[1], option_c=opts[2], option_d=opts[3], correct='ABCD'[pos])
    return rows

if __name__ == '__main__':
    import sys
    per = int(sys.argv[1]) if len(sys.argv) > 1 else 30
    for body, seed in [('JAMB', 101), ('WAEC', 202), ('NECO', 303)]:
        rows = build(body, seed, per)
        with open(f'{body.lower()}-mathematics-drills.csv', 'w', newline='', encoding='utf-8-sig') as f:
            w = csv.DictWriter(f, fieldnames=FIELDS); w.writeheader(); w.writerows(rows)
        print(body, len(rows))
