/**
 * ISO 4915 Stitch Class Reference — ANECALC formulas (verified)
 *
 * All multiplier formulas extracted directly from the A&E ANECALC spreadsheet
 * "Formulas M" sheet. Verified against multiple worksheet rows.
 *
 * Formula notation:
 *   t = fabric thickness in inches (= mm / 25.4)
 *   s = stitches per inch (SPI)
 *
 * Each multiplier returns metres of thread per metre of seam (across ALL
 * positions combined). The shares array splits this across needle/bobbin/
 * looper/cover.
 *
 *   Total metres for op = (seam_cm / 100) × multiplier(t, s) × needle_count
 *   Per-position metres = total × share[position]
 *
 * For per-event stitches (bartack, buttonhole, button sew), the multiplier
 * returns a fixed metres-per-event value and the count of events replaces
 * the seam/needles in the formula.
 */

export type ThreadPosition = 'needle' | 'bobbin' | 'looper' | 'cover';

export interface StitchClass {
  /** Internal ID — globally unique across all variants */
  id: string;
  /** ISO 4915 stitch type code */
  iso: string;
  /** Sub-variant identifier (e.g. "1/8\"", "3/16\"") — empty if no variants */
  subVariant?: string;
  /** Display name */
  name: string;
  /** Description */
  description: string;
  /** Multiplier function (t = thickness in inches, s = SPI) */
  multiplier: (t: number, s: number) => number;
  /** Default share of total thread per position */
  defaultShares: Record<ThreadPosition, number>;
  /** Positions actually used */
  positionsUsed: ThreadPosition[];
  /** Per-event stitch (bartack/buttonhole) — multiplier ignores SPI */
  isPerEvent?: boolean;
  /** Machine category */
  category:
    | 'lockstitch'
    | 'chainstitch'
    | 'overlock'
    | 'coverstitch'
    | 'safety'
    | 'bartack'
    | 'buttonhole'
    | 'embroidery'
    | 'other';
}

const sqrt = Math.sqrt;

/**
 * STITCH CLASS LIBRARY — formulas verified against ANECALC spreadsheet.
 * IDs are stable for storage; never change them.
 */
export const STITCH_CLASSES: StitchClass[] = [
  // ── 201 Saddle Stitch ─────────────────────────────────────────────────────
  {
    id: '201',
    iso: '201',
    name: '201 Saddle Stitch',
    description: 'Single thread saddle stitch',
    multiplier: (t, s) => 1 + 1 * (t * s),
    defaultShares: { needle: 1, bobbin: 0, looper: 0, cover: 0 },
    positionsUsed: ['needle'],
    category: 'other',
  },

  // ── 101 Single Needle Chain ───────────────────────────────────────────────
  {
    id: '101',
    iso: '101',
    name: '101 Single Needle Chain',
    description: 'Single-thread chainstitch (basting, button sew)',
    multiplier: (t, s) => 3 + 2 * (t * s),
    defaultShares: { needle: 1, bobbin: 0, looper: 0, cover: 0 },
    positionsUsed: ['needle'],
    category: 'chainstitch',
  },

  // ── 301 Lockstitch ────────────────────────────────────────────────────────
  {
    id: '301',
    iso: '301',
    name: '301 Lockstitch',
    description: 'Single needle lockstitch — needle thread + bobbin underneath',
    multiplier: (t, s) => 2 + 2 * (t * s),
    defaultShares: { needle: 0.51, bobbin: 0.49, looper: 0, cover: 0 },
    positionsUsed: ['needle', 'bobbin'],
    category: 'lockstitch',
  },

  // ── 304 ZigZag (3 widths) ─────────────────────────────────────────────────
  {
    id: '304-125',
    iso: '304',
    subVariant: '1/8"',
    name: '304 1/8" ZigZag',
    description: 'Zigzag lockstitch, 1/8" bite',
    multiplier: (t, s) => 2 * s * (sqrt(0.125 ** 2 + t * t) + t),
    defaultShares: { needle: 0.51, bobbin: 0.49, looper: 0, cover: 0 },
    positionsUsed: ['needle', 'bobbin'],
    category: 'lockstitch',
  },
  {
    id: '304-188',
    iso: '304',
    subVariant: '3/16"',
    name: '304 3/16" ZigZag',
    description: 'Zigzag lockstitch, 3/16" bite',
    multiplier: (t, s) => 2 * s * (sqrt(0.188 ** 2 + t * t) + t),
    defaultShares: { needle: 0.51, bobbin: 0.49, looper: 0, cover: 0 },
    positionsUsed: ['needle', 'bobbin'],
    category: 'lockstitch',
  },
  {
    id: '304-250',
    iso: '304',
    subVariant: '1/4"',
    name: '304 1/4" ZigZag',
    description: 'Zigzag lockstitch, 1/4" bite',
    multiplier: (t, s) => 2 * s * (sqrt(0.25 ** 2 + t * t) + t),
    defaultShares: { needle: 0.51, bobbin: 0.49, looper: 0, cover: 0 },
    positionsUsed: ['needle', 'bobbin'],
    category: 'lockstitch',
  },

  // ── 401 Chainstitch ───────────────────────────────────────────────────────
  {
    id: '401',
    iso: '401',
    name: '401 Chainstitch',
    description: 'Two-thread chainstitch, needle + looper',
    multiplier: (t, s) => 4 * 2 * (t * s),
    defaultShares: { needle: 0.55, bobbin: 0, looper: 0.45, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'chainstitch',
  },

  // ── 404 ZigZag Chain ──────────────────────────────────────────────────────
  {
    id: '404',
    iso: '404',
    name: '404 ZigZag Chain',
    description: 'ZigZag chainstitch',
    multiplier: (t, s) => 2 * s * (2 * (sqrt(0.125 ** 2 + (1 / s) ** 2) + t)),
    defaultShares: { needle: 0.55, bobbin: 0, looper: 0.45, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'chainstitch',
  },

  // ── 406 Bottom Cover (3 widths) ───────────────────────────────────────────
  {
    id: '406-125',
    iso: '406',
    subVariant: '1/8"',
    name: '406 1/8" Bottom Cover',
    description: '2 needles + 1 looper, bottom cover, 1/8" gauge',
    multiplier: (t, s) => 7 + 2 * s * (2 * t + 0.125),
    defaultShares: { needle: 0.44, bobbin: 0, looper: 0.56, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'coverstitch',
  },
  {
    id: '406-188',
    iso: '406',
    subVariant: '3/16"',
    name: '406 3/16" Bottom Cover',
    description: '2 needles + 1 looper, bottom cover, 3/16" gauge',
    multiplier: (t, s) => 7 + 2 * s * (2 * t + 0.188),
    defaultShares: { needle: 0.42, bobbin: 0, looper: 0.58, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'coverstitch',
  },
  {
    id: '406-250',
    iso: '406',
    subVariant: '1/4"',
    name: '406 1/4" Bottom Cover',
    description: '2 needles + 1 looper, bottom cover, 1/4" gauge',
    multiplier: (t, s) => 7 + 2 * s * (2 * t + 0.25),
    defaultShares: { needle: 0.4, bobbin: 0, looper: 0.6, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'coverstitch',
  },

  // ── 407 3-Needle Bottom Cover ─────────────────────────────────────────────
  {
    id: '407',
    iso: '407',
    name: '407 3-Needle Bottom Cover',
    description: '3 needles + 1 looper, bottom cover',
    multiplier: (t, s) => 9 + 2 * s * (3 * t + 0.25),
    defaultShares: { needle: 0.55, bobbin: 0, looper: 0.45, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'coverstitch',
  },

  // ── 503 2-Thread Serge (3 widths) ─────────────────────────────────────────
  {
    id: '503-125',
    iso: '503',
    subVariant: '1/8"',
    name: '503 1/8" 2-Thread Serge',
    description: '2-thread overedge, 1/8" bite',
    multiplier: (t, s) => 4 * (s * (0.125 + t)) + 2,
    defaultShares: { needle: 0.6, bobbin: 0, looper: 0.4, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'overlock',
  },
  {
    id: '503-188',
    iso: '503',
    subVariant: '3/16"',
    name: '503 3/16" 2-Thread Serge',
    description: '2-thread overedge, 3/16" bite',
    multiplier: (t, s) => 4 * (s * (0.188 + t)) + 2,
    defaultShares: { needle: 0.6, bobbin: 0, looper: 0.4, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'overlock',
  },
  {
    id: '503-250',
    iso: '503',
    subVariant: '1/4"',
    name: '503 1/4" 2-Thread Serge',
    description: '2-thread overedge, 1/4" bite',
    multiplier: (t, s) => 4 * (s * (0.25 + t)) + 2,
    defaultShares: { needle: 0.6, bobbin: 0, looper: 0.4, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'overlock',
  },

  // ── 504 3-Thread Overedge (3 widths) ──────────────────────────────────────
  {
    id: '504-125',
    iso: '504',
    subVariant: '1/8"',
    name: '504 1/8" 1-Ndl Overedge',
    description: '3-thread overlock, 1/8" bite',
    multiplier: (t, s) => 4 * (s * (0.125 + t)) + 5,
    defaultShares: { needle: 0.22, bobbin: 0, looper: 0.78, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'overlock',
  },
  {
    id: '504-188',
    iso: '504',
    subVariant: '3/16"',
    name: '504 3/16" 1-Ndl Overedge',
    description: '3-thread overlock, 3/16" bite',
    multiplier: (t, s) => 4 * (s * (0.188 + t)) + 5,
    defaultShares: { needle: 0.22, bobbin: 0, looper: 0.78, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'overlock',
  },
  {
    id: '504-250',
    iso: '504',
    subVariant: '1/4"',
    name: '504 1/4" 1-Ndl Overedge',
    description: '3-thread overlock, 1/4" bite',
    multiplier: (t, s) => 4 * (s * (0.25 + t)) + 5,
    defaultShares: { needle: 0.22, bobbin: 0, looper: 0.78, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'overlock',
  },

  // ── 512 2-Needle Overedge (3 widths) ──────────────────────────────────────
  {
    id: '512-188',
    iso: '512',
    subVariant: '3/16"',
    name: '512 3/16" 2-Ndl Overedge',
    description: '4-thread overlock (mock safety), 3/16" bite',
    multiplier: (t, s) => 5 + 6 * (s * t) + 2.18 * (0.188 * s),
    defaultShares: { needle: 0.25, bobbin: 0, looper: 0.75, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'overlock',
  },
  {
    id: '512-250',
    iso: '512',
    subVariant: '1/4"',
    name: '512 1/4" 2-Ndl Overedge',
    description: '4-thread overlock (mock safety), 1/4" bite',
    multiplier: (t, s) => 5 + 6 * (s * t) + 2.18 * (0.25 * s),
    defaultShares: { needle: 0.25, bobbin: 0, looper: 0.75, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'overlock',
  },
  {
    id: '512-313',
    iso: '512',
    subVariant: '5/16"',
    name: '512 5/16" 2-Ndl Overedge',
    description: '4-thread overlock (mock safety), 5/16" bite',
    multiplier: (t, s) => 5 + 6 * (s * t) + 2.18 * (0.313 * s),
    defaultShares: { needle: 0.25, bobbin: 0, looper: 0.75, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'overlock',
  },

  // ── 514 2-Needle Overedge (3 widths) ──────────────────────────────────────
  {
    id: '514-188',
    iso: '514',
    subVariant: '3/16"',
    name: '514 3/16" 2-Ndl Overedge',
    description: '4-thread overlock (full safety), 3/16" bite',
    multiplier: (t, s) => 5 + 6 * (s * t) + 4 * (0.188 * s),
    defaultShares: { needle: 0.25, bobbin: 0, looper: 0.75, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'overlock',
  },
  {
    id: '514-250',
    iso: '514',
    subVariant: '1/4"',
    name: '514 1/4" 2-Ndl Overedge',
    description: '4-thread overlock (full safety), 1/4" bite',
    multiplier: (t, s) => 5 + 6 * (s * t) + 4 * (0.25 * s),
    defaultShares: { needle: 0.25, bobbin: 0, looper: 0.75, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'overlock',
  },
  {
    id: '514-313',
    iso: '514',
    subVariant: '5/16"',
    name: '514 5/16" 2-Ndl Overedge',
    description: '4-thread overlock (full safety), 5/16" bite',
    multiplier: (t, s) => 5 + 6 * (s * t) + 4 * (0.313 * s),
    defaultShares: { needle: 0.25, bobbin: 0, looper: 0.75, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'overlock',
  },

  // ── 515 Safety Stitch (chain + serge combined) ────────────────────────────
  // 515 (both) = 401 + 503 3/16"
  {
    id: '515',
    iso: '515',
    name: '515 Safety Stitch',
    description: '401 chainstitch + 503 3/16" overedge in one pass',
    multiplier: (t, s) => 4 * 2 * (t * s) + (4 * (s * (0.188 + t)) + 2),
    defaultShares: { needle: 0.55, bobbin: 0, looper: 0.45, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'safety',
  },

  // ── 516 Safety Stitch (chain + 504 overedge combined) ─────────────────────
  // 516 (both) = 401 + 504 3/16"
  {
    id: '516',
    iso: '516',
    name: '516 Safety Stitch',
    description: '401 chainstitch + 504 3/16" overedge in one pass',
    multiplier: (t, s) => 4 * 2 * (t * s) + (4 * (s * (0.188 + t)) + 5),
    defaultShares: { needle: 0.31, bobbin: 0, looper: 0.69, cover: 0 },
    positionsUsed: ['needle', 'looper'],
    category: 'safety',
  },

  // ── 602 2-Needle Coverstitch (3 widths) ───────────────────────────────────
  {
    id: '602-125',
    iso: '602',
    subVariant: '1/8"',
    name: '602 1/8" 2-Ndl Coverstitch',
    description: 'Coverstitch with top cover, 1/8" gauge',
    multiplier: (t, s) => 8 + (s * (5 * 0.125) + 4 * t),
    defaultShares: { needle: 0.4, bobbin: 0, looper: 0.3, cover: 0.3 },
    positionsUsed: ['needle', 'looper', 'cover'],
    category: 'coverstitch',
  },
  {
    id: '602-188',
    iso: '602',
    subVariant: '3/16"',
    name: '602 3/16" 2-Ndl Coverstitch',
    description: 'Coverstitch with top cover, 3/16" gauge',
    multiplier: (t, s) => 8 + (s * (5 * 0.188) + 4 * t),
    defaultShares: { needle: 0.35, bobbin: 0, looper: 0.33, cover: 0.32 },
    positionsUsed: ['needle', 'looper', 'cover'],
    category: 'coverstitch',
  },
  {
    id: '602-250',
    iso: '602',
    subVariant: '1/4"',
    name: '602 1/4" 2-Ndl Coverstitch',
    description: 'Coverstitch with top cover, 1/4" gauge',
    multiplier: (t, s) => 8 + (s * (5 * 0.25) + 4 * t),
    defaultShares: { needle: 0.3, bobbin: 0, looper: 0.35, cover: 0.35 },
    positionsUsed: ['needle', 'looper', 'cover'],
    category: 'coverstitch',
  },

  // ── 605 3-Needle Coverstitch ──────────────────────────────────────────────
  {
    id: '605',
    iso: '605',
    name: '605 3-Needle Coverstitch',
    description: '3-needle coverstitch',
    multiplier: (t, s) => 10 + 2 * (s * (2 * 0.25 + 3 * t)),
    defaultShares: { needle: 0.4, bobbin: 0, looper: 0.3, cover: 0.3 },
    positionsUsed: ['needle', 'looper', 'cover'],
    category: 'coverstitch',
  },

  // ── 607 4-Needle Coverstitch ──────────────────────────────────────────────
  {
    id: '607',
    iso: '607',
    name: '607 4-Needle Coverstitch',
    description: '4-needle flatlock coverstitch',
    multiplier: (t, s) => 12 + 4 * s * (0.25 + 2 * t),
    defaultShares: { needle: 0.45, bobbin: 0, looper: 0.29, cover: 0.26 },
    positionsUsed: ['needle', 'looper', 'cover'],
    category: 'coverstitch',
  },

  // ── Bartack (per-event) ──────────────────────────────────────────────────
  {
    id: 'BT-375',
    iso: 'BT',
    subVariant: '3/8"',
    name: 'Bartack 3/8"',
    description: 'Reinforcement bartack, 3/8" length',
    multiplier: () => 0.4,
    defaultShares: { needle: 0.77, bobbin: 0.23, looper: 0, cover: 0 },
    positionsUsed: ['needle', 'bobbin'],
    isPerEvent: true,
    category: 'bartack',
  },
  {
    id: 'BT-500',
    iso: 'BT',
    subVariant: '1/2"',
    name: 'Bartack 1/2"',
    description: 'Reinforcement bartack, 1/2" length',
    multiplier: () => 0.55,
    defaultShares: { needle: 0.77, bobbin: 0.23, looper: 0, cover: 0 },
    positionsUsed: ['needle', 'bobbin'],
    isPerEvent: true,
    category: 'bartack',
  },
  {
    id: 'BT-750',
    iso: 'BT',
    subVariant: '3/4"',
    name: 'Bartack 3/4"',
    description: 'Reinforcement bartack, 3/4" length',
    multiplier: () => 0.75,
    defaultShares: { needle: 0.77, bobbin: 0.23, looper: 0, cover: 0 },
    positionsUsed: ['needle', 'bobbin'],
    isPerEvent: true,
    category: 'bartack',
  },

  // ── Buttonhole (per-event) ───────────────────────────────────────────────
  {
    id: 'BH-625',
    iso: 'BH',
    subVariant: '5/8"',
    name: 'Buttonhole 5/8"',
    description: 'Standard 5/8" buttonhole',
    multiplier: () => 0.9,
    defaultShares: { needle: 0.7, bobbin: 0.3, looper: 0, cover: 0 },
    positionsUsed: ['needle', 'bobbin'],
    isPerEvent: true,
    category: 'buttonhole',
  },
  {
    id: 'BH-750',
    iso: 'BH',
    subVariant: '3/4"',
    name: 'Buttonhole 3/4"',
    description: '3/4" buttonhole',
    multiplier: () => 1.1,
    defaultShares: { needle: 0.77, bobbin: 0.23, looper: 0, cover: 0 },
    positionsUsed: ['needle', 'bobbin'],
    isPerEvent: true,
    category: 'buttonhole',
  },
  {
    id: 'BH-1000',
    iso: 'BH',
    subVariant: '1"',
    name: 'Buttonhole 1"',
    description: '1" buttonhole',
    multiplier: () => 1.4,
    defaultShares: { needle: 0.75, bobbin: 0.25, looper: 0, cover: 0 },
    positionsUsed: ['needle', 'bobbin'],
    isPerEvent: true,
    category: 'buttonhole',
  },

  // ── Button Sew (per-event) ───────────────────────────────────────────────
  {
    id: 'BS-2H',
    iso: 'BS',
    subVariant: '2-hole',
    name: 'Button Sew 2-hole',
    description: 'Sew on a 2-hole button',
    multiplier: () => 0.3,
    defaultShares: { needle: 0.7, bobbin: 0.3, looper: 0, cover: 0 },
    positionsUsed: ['needle', 'bobbin'],
    isPerEvent: true,
    category: 'buttonhole',
  },
  {
    id: 'BS-4H',
    iso: 'BS',
    subVariant: '4-hole',
    name: 'Button Sew 4-hole',
    description: 'Sew on a 4-hole button',
    multiplier: () => 0.5,
    defaultShares: { needle: 0.7, bobbin: 0.3, looper: 0, cover: 0 },
    positionsUsed: ['needle', 'bobbin'],
    isPerEvent: true,
    category: 'buttonhole',
  },
];

/** Quick lookup map by ID */
export const STITCH_CLASS_MAP: Record<string, StitchClass> = Object.fromEntries(
  STITCH_CLASSES.map((s) => [s.id, s])
);

export function getStitchClass(id: string): StitchClass | undefined {
  return STITCH_CLASS_MAP[id];
}

// ============================================================================
// FABRIC THICKNESS PRESETS
// ============================================================================

export interface FabricWeightPreset {
  id: string;
  label: string;
  thicknessMm: number;
}

export const FABRIC_WEIGHT_PRESETS: FabricWeightPreset[] = [
  { id: 'light', label: 'Light (1.2 mm)', thicknessMm: 1.2 },
  { id: 'medium', label: 'Medium (1.9 mm)', thicknessMm: 1.9 },
  { id: 'heavy', label: 'Heavy (3.0 mm)', thicknessMm: 3.0 },
];

export const DEFAULT_FABRIC_THICKNESS_MM = 1.9;
export const MM_PER_INCH = 25.4;

/** Convert mm to inches — needed by all multiplier formulas */
export function mmToInches(mm: number): number {
  return mm / MM_PER_INCH;
}
