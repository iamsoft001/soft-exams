"""Integrity tests for the bundled question packs. Run: python3 tests/test_question_packs.py"""
import csv, glob, math, os, re, unittest
from collections import Counter
from fractions import Fraction

ROOT = os.path.join(os.path.dirname(__file__), '..', 'question-packs')
BODIES = {'JAMB', 'WAEC', 'NECO'}
REQUIRED = ['body','subject','text','option_a','option_b','option_c','option_d','correct','source_kind','status']

def rows_of(path):
    with open(path, encoding='utf-8-sig') as f: return list(csv.DictReader(f))
FILES = sorted(glob.glob(os.path.join(ROOT, '*.csv')))
def money(s): return int(re.sub(r'[^\d]', '', s))
def opts(r): return [r['option_a'], r['option_b'], r['option_c'], r['option_d']]
def ans(r): return opts(r)['ABCD'.index(r['correct'])]

class PackIntegrity(unittest.TestCase):
    def test_files_exist(self): self.assertTrue(FILES)
    def test_every_row_is_well_formed(self):
        for path in FILES:
            for i, r in enumerate(rows_of(path), start=2):
                where = f'{os.path.basename(path)} row {i}'
                for k in REQUIRED: self.assertTrue(r.get(k, '').strip(), f'{where}: missing {k}')
                self.assertIn(r['body'], BODIES, where)
                self.assertIn(r['correct'], list('ABCD'), where)
                self.assertEqual(len(set(opts(r))), 4, f'{where}: options not distinct')
                self.assertGreaterEqual(len(r['text']), 3, where)
                self.assertLessEqual(len(r['text']), 10000, where)
    def test_nothing_claims_to_be_official_and_all_start_pending(self):
        for path in FILES:
            for r in rows_of(path):
                self.assertEqual(r['source_kind'], 'original_practice')
                self.assertEqual(r['status'], 'pending')
                self.assertEqual(r.get('year', ''), '', 'past-question year must be blank for practice questions')
    def test_no_duplicate_questions_within_a_body_and_subject(self):
        seen = Counter()
        for path in FILES:
            for r in rows_of(path): seen[(r['body'], r['subject'], ' '.join(r['text'].lower().split()))] += 1
        self.assertEqual([k for k, v in seen.items() if v > 1], [])
    def test_correct_answers_are_balanced_across_positions(self):
        for path in FILES:
            c = Counter(r['correct'] for r in rows_of(path)); n = sum(c.values())
            for letter in 'ABCD': self.assertLess(abs(c[letter] / n - .25), .06, f'{os.path.basename(path)} {c}')

class DrillAnswers(unittest.TestCase):
    """Re-derive answers for common families without using the generator's own code."""
    def setUp(self): self.rows = [r for p in FILES if 'drills' in p for r in rows_of(p)]
    def test_independent_recomputation(self):
        checked = 0
        for r in self.rows:
            t, a = r['text'], ans(r)
            if m := re.match(r'Find the LCM of (\d+) and (\d+)', t): self.assertEqual(int(a), math.lcm(int(m[1]), int(m[2]))); checked += 1
            elif m := re.match(r'Find the HCF of (\d+) and (\d+)', t): self.assertEqual(int(a), math.gcd(int(m[1]), int(m[2]))); checked += 1
            elif m := re.match(r'Convert ([01]+) from base two', t): self.assertEqual(int(a), int(m[1], 2)); checked += 1
            elif m := re.match(r'Convert (\d+) from base ten to base two', t): self.assertEqual(a, bin(int(m[1]))[2:]); checked += 1
            elif m := re.match(r'Find (\d+)% of (\d+)\.', t): self.assertAlmostEqual(float(a), int(m[1]) * int(m[2]) / 100, places=1); checked += 1
            elif m := re.match(r'If n\(A\) = (\d+), n\(B\) = (\d+) and n\(A ∩ B\) = (\d+)', t): self.assertEqual(int(a), int(m[1]) + int(m[2]) - int(m[3])); checked += 1
            elif m := re.match(r'Find the range of ([\d, ]+)\.', t):
                xs = [int(x) for x in m[1].split(',')]; self.assertEqual(int(a), max(xs) - min(xs)); checked += 1
            elif m := re.match(r'Find the median of ([\d, ]+)\.', t):
                xs = sorted(int(x) for x in m[1].split(',')); self.assertEqual(int(a), xs[len(xs) // 2]); checked += 1
            elif m := re.match(r'Find the mean of ([\d, ]+)\.', t):
                xs = [int(x) for x in m[1].split(',')]; self.assertEqual(int(a) * len(xs), sum(xs)); checked += 1
            elif m := re.match(r'Evaluate (\d+)/(\d+) \+ (\d+)/(\d+)\.', t):
                self.assertEqual(Fraction(a), Fraction(int(m[1]), int(m[2])) + Fraction(int(m[3]), int(m[4]))); checked += 1
            elif m := re.match(r'Find the simple interest on ₦([\d,]+) for (\d+) years? at (\d+)%', t):
                self.assertEqual(money(a), money(m[1]) * int(m[2]) * int(m[3]) // 100); checked += 1
            elif m := re.match(r'The price of an item is ₦([\d,]+)\. Find the new price after a (\d+)% (increase|decrease)', t):
                p, q = money(m[1]), int(m[2]); self.assertEqual(money(a), p * (100 + q if m[3] == 'increase' else 100 - q) // 100); checked += 1
            elif m := re.match(r'Find the amount when ₦([\d,]+) is invested for 2 years at (\d+)% compound', t):
                self.assertEqual(money(a), money(m[1]) * (100 + int(m[2])) ** 2 // 10000); checked += 1
            elif m := re.match(r'Find the area of a rectangle (\d+) cm long and (\d+) cm wide', t): self.assertEqual(int(a.split()[0]), int(m[1]) * int(m[2])); checked += 1
            elif m := re.match(r'Find the area of a triangle with base (\d+) cm and height (\d+) cm', t): self.assertEqual(int(a.split()[0]), int(m[1]) * int(m[2]) // 2); checked += 1
            elif m := re.match(r'Find the area of a circle of radius (\d+) cm', t): self.assertEqual(int(a.split()[0]), 22 * int(m[1]) ** 2 // 7); checked += 1
            elif m := re.match(r'Find the perimeter of a rectangle (\d+) cm by (\d+) cm', t): self.assertEqual(int(a.split()[0]), 2 * (int(m[1]) + int(m[2]))); checked += 1
            elif m := re.match(r'Find the volume of a cuboid (\d+) cm by (\d+) cm by (\d+) cm', t): self.assertEqual(int(a.split()[0]), int(m[1]) * int(m[2]) * int(m[3])); checked += 1
            elif m := re.match(r'Find the volume of a cylinder of radius 7 cm and height (\d+) cm', t): self.assertEqual(int(a.split()[0]), 22 * 49 * int(m[1]) // 7); checked += 1
            elif m := re.match(r'Two angles of a triangle are (\d+)° and (\d+)°', t): self.assertEqual(int(a[:-1]), 180 - int(m[1]) - int(m[2])); checked += 1
            elif m := re.match(r'Find the sum of the interior angles of a polygon with (\d+) sides', t): self.assertEqual(int(a[:-1]), (int(m[1]) - 2) * 180); checked += 1
            elif m := re.match(r'Find the size of each exterior angle of a regular polygon with (\d+) sides', t): self.assertEqual(int(a[:-1]) * int(m[1]), 360); checked += 1
            elif m := re.match(r'A car travels (\d+) km in (\d+) hours', t): self.assertEqual(int(a.split()[0]) * int(m[2]), int(m[1])); checked += 1
            elif m := re.match(r'A bus travels at (\d+) km/h for (\d+) hours', t): self.assertEqual(int(a.split()[0]), int(m[1]) * int(m[2])); checked += 1
            elif m := re.match(r'Solve for x: (\d+)x ([+-]) (\d+) = (-?\d+)\.', t):
                b = int(m[3]) * (1 if m[2] == '+' else -1); x = int(a.split('= ')[1]); self.assertEqual(int(m[1]) * x + b, int(m[4])); checked += 1
            elif m := re.match(r'Solve for x: (\d+)x ([+-]) (\d+) = (\d+)x ([+-]) (\d+)\.', t):
                x = int(a.split('= ')[1]); lhs = int(m[1]) * x + int(m[3]) * (1 if m[2] == '+' else -1); rhs = int(m[4]) * x + int(m[6]) * (1 if m[5] == '+' else -1); self.assertEqual(lhs, rhs); checked += 1
            elif m := re.match(r'If x \+ y = (-?\d+) and x - y = (-?\d+), find the value of ([xy])', t):
                s, d = int(m[1]), int(m[2]); self.assertEqual(int(a), (s + d) // 2 if m[3] == 'x' else (s - d) // 2); checked += 1
            elif m := re.match(r'A bag contains (\d+) red, (\d+) blue and (\d+) green balls\. A ball is picked at random\. Find the probability that it is (\w+)', t):
                n = {'red': int(m[1]), 'blue': int(m[2]), 'green': int(m[3])}[m[4]]; self.assertEqual(Fraction(a), Fraction(n, int(m[1]) + int(m[2]) + int(m[3]))); checked += 1
            elif m := re.match(r'Find the gradient of the line through \((-?\d+), (-?\d+)\) and \((-?\d+), (-?\d+)\)', t):
                self.assertEqual(Fraction(a), Fraction(int(m[4]) - int(m[2]), int(m[3]) - int(m[1]))); checked += 1
            elif m := re.match(r'Find the midpoint of the line joining \((-?\d+), (-?\d+)\) and \((-?\d+), (-?\d+)\)', t):
                self.assertEqual(a, f'({(int(m[1]) + int(m[3])) // 2}, {(int(m[2]) + int(m[4])) // 2})'); checked += 1
            elif m := re.match(r'A right-angled triangle has perpendicular sides (\d+) cm and (\d+) cm', t): self.assertEqual(int(a.split()[0]) ** 2, int(m[1]) ** 2 + int(m[2]) ** 2); checked += 1
            elif m := re.match(r'The hypotenuse of a right-angled triangle is (\d+) cm and one side is (\d+) cm', t): self.assertEqual(int(a.split()[0]) ** 2 + int(m[2]) ** 2, int(m[1]) ** 2); checked += 1
            elif m := re.match(r'Find the distance between \((-?\d+), (-?\d+)\) and \((-?\d+), (-?\d+)\)', t):
                self.assertEqual(int(a) ** 2, (int(m[3]) - int(m[1])) ** 2 + (int(m[4]) - int(m[2])) ** 2); checked += 1
            elif m := re.match(r'₦([\d,]+) is shared in the ratio (\d+) : (\d+) : (\d+)\. Find the (largest|smallest) share', t):
                parts = [int(m[2]), int(m[3]), int(m[4])]; one = money(m[1]) // sum(parts); self.assertEqual(money(a), one * (max(parts) if m[5] == 'largest' else min(parts))); checked += 1
            elif m := re.match(r'A trader buys an article for ₦([\d,]+) and sells it for ₦([\d,]+)', t): self.assertEqual(int(a[:-1]) * money(m[1]), (money(m[2]) - money(m[1])) * 100); checked += 1
            elif m := re.match(r'Find the (\d+)th term of the geometric progression (\d+), (\d+),', t):
                a1, r2 = int(m[2]), int(m[3]) // int(m[2]); self.assertEqual(int(a), a1 * r2 ** (int(m[1]) - 1)); checked += 1
            elif m := re.match(r'Find the (\d+)th term of the arithmetic progression (\d+), (\d+),', t):
                a1, d = int(m[2]), int(m[3]) - int(m[2]); self.assertEqual(int(a), a1 + (int(m[1]) - 1) * d); checked += 1
            elif m := re.match(r'Evaluate the definite integral of (\d+)x² from x = 0 to x = (\d+)', t): self.assertEqual(int(a) * 3, int(m[1]) * int(m[2]) ** 3); checked += 1
            elif m := re.match(r'Evaluate (\d+)x² - (\d+)x \+ (\d+) when x = (-?\d+)', t):
                x = int(m[4]); self.assertEqual(int(a), int(m[1]) * x * x - int(m[2]) * x + int(m[3])); checked += 1
            elif m := re.match(r'y varies directly as x\. If y = (\d+) when x = (\d+), find y when x = (\d+)', t): self.assertEqual(int(a) * int(m[2]), int(m[1]) * int(m[3])); checked += 1
            elif m := re.match(r'Evaluate ⁿPᵣ with n = (\d+) and r = (\d+)', t): self.assertEqual(int(a), math.perm(int(m[1]), int(m[2]))); checked += 1
            elif m := re.match(r'In how many ways can (\d+) students be chosen from (\d+)\?', t): self.assertEqual(int(a), math.comb(int(m[2]), int(m[1]))); checked += 1
        self.assertGreater(checked, 2400, f'only {checked} drills independently verified')
        print(f'independently re-derived {checked} of {len(self.rows)} drill answers')

if __name__ == '__main__': unittest.main(verbosity=1)
