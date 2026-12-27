import type { LightingPole } from '@/types';

export type GolfCourseKey = 'PALM' | 'DESERT' | 'LOTUS';
export type LightingHoleNumber = 7 | 8 | 9;
export type GolfMapView = 'COURSE' | LightingHoleNumber;

export interface MapPinCoord {
  x: number; // 0..100 (%)
  y: number; // 0..100 (%)
}

export interface HoleToMasterAffine {
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
}

export interface Course789TransformConfig {
  outW: number;
  outH: number;
  holes: Record<LightingHoleNumber, HoleToMasterAffine>;
}

/**
 * Exact normalized 2D affine transforms mapping individual hole PNGs (P7-P9, D7-D9, L7-L9)
 * onto the seamless HD 7-8-9 master maps (palm-789.png, desert-789.png, lotus-789.png).
 *
 * Forward (hole u,v in [0,1] -> master X,Y in [0,1]):
 *   X = tx + a * u - b * v
 *   Y = ty + c * u + d * v
 *
 * Inverse (master X,Y in [0,1] -> hole u,v in [0,1]):
 *   det = a * d + b * c
 *   u = ( d * (X - tx) + b * (Y - ty)) / det
 *   v = (-c * (X - tx) + a * (Y - ty)) / det
 */
export const GOLF_MAP_789_TRANSFORMS: Record<GolfCourseKey, Course789TransformConfig> = {
  PALM: {
    outW: 751,
    outH: 1400,
    holes: {
      7: {
        a: -0.4452164489884856,
        b: -0.09265254924141449,
        c: -0.024395140463629787,
        d: -0.4865741739369672,
        tx: 0.5382682072382979,
        ty: 0.5145660855334859,
      },
      8: {
        a: -0.07504061071349734,
        b: 0.41188029069431614,
        c: 0.10531680966317786,
        d: -0.08444879916958516,
        tx: 0.4992667930530895,
        ty: 0.49871395069355623,
      },
      9: {
        a: -0.5040318445579016,
        b: 0.5851856478049078,
        c: 0.16192539696989267,
        d: -0.5241558946637214,
        tx: 1.1523860841273388,
        ty: 0.8581708121052418,
      },
    },
  },
  DESERT: {
    outW: 1081,
    outH: 1400,
    holes: {
      7: {
        a: -0.36894114790204213,
        b: -0.29890021036133613,
        c: -0.09404841743981876,
        d: -0.6990804222298116,
        tx: 0.4596894408085393,
        ty: 0.7737940607240675,
      },
      8: {
        a: 0.34944123287242773,
        b: 0.15706325845572666,
        c: 0.05477599836650426,
        d: 0.5973842478678351,
        tx: 0.17747892818084976,
        ty: -0.009052656851808548,
      },
      9: {
        a: -0.5622703586923645,
        b: -0.41660855090339116,
        c: -0.15092215113420032,
        d: -0.9253706030141274,
        tx: 0.6183204617280467,
        ty: 1.0915770948121351,
      },
    },
  },
  LOTUS: {
    outW: 812,
    outH: 1400,
    holes: {
      7: {
        a: -0.3433014840828445,
        b: -0.40462232378605795,
        c: -0.08761422051047442,
        d: -0.5333433770572762,
        tx: 0.46834230576737906,
        ty: 1.0108598544695726,
      },
      8: {
        a: 0.4429207656002042,
        b: -0.20586174898208606,
        c: -0.05193891926818032,
        d: 0.5905610208002723,
        tx: -0.0487899554703757,
        ty: 0.27068369289007715,
      },
      9: {
        a: 0.2584194928829344,
        b: 0.4969272817598502,
        c: 0.1277765683831828,
        d: 0.3380826448242901,
        tx: 0.7504291543527475,
        ty: -0.0118820413055893,
      },
    },
  },
};

function isLightingHole(hole: number): hole is LightingHoleNumber {
  return hole === 7 || hole === 8 || hole === 9;
}

function roundPinCoord(val: number): number {
  return Math.round(val * 10) / 10;
}

function clampPin(pin: MapPinCoord, min = 1.5, max = 98.5): MapPinCoord {
  return {
    x: roundPinCoord(Math.max(min, Math.min(max, pin.x))),
    y: roundPinCoord(Math.max(min, Math.min(max, pin.y))),
  };
}

/**
 * Convert a pin on an individual hole map (0..100%) to the corresponding coordinate on the 7-8-9 master map.
 */
export function holePinToMasterPin(
  courseKey: GolfCourseKey,
  holeNumber: number,
  holePin: MapPinCoord
): MapPinCoord | null {
  if (!isLightingHole(holeNumber)) return null;
  const tf = GOLF_MAP_789_TRANSFORMS[courseKey]?.holes[holeNumber];
  if (!tf) return null;

  const u = holePin.x / 100;
  const v = holePin.y / 100;
  const masterX = (tf.tx + tf.a * u - tf.b * v) * 100;
  const masterY = (tf.ty + tf.c * u + tf.d * v) * 100;

  if (!Number.isFinite(masterX) || !Number.isFinite(masterY)) return null;
  return clampPin({ x: masterX, y: masterY });
}

/**
 * Raw unclamped inverse transform from master 7-8-9 map (0..100%) to an individual hole map's coordinate space (%).
 */
function rawMasterToHolePercent(
  courseKey: GolfCourseKey,
  holeNumber: LightingHoleNumber,
  masterPin: MapPinCoord
): { x: number; y: number } | null {
  const tf = GOLF_MAP_789_TRANSFORMS[courseKey]?.holes[holeNumber];
  if (!tf) return null;

  const det = tf.a * tf.d + tf.b * tf.c;
  if (Math.abs(det) < 1e-10) return null;

  const dx = masterPin.x / 100 - tf.tx;
  const dy = masterPin.y / 100 - tf.ty;
  const u = (tf.d * dx + tf.b * dy) / det;
  const v = (-tf.c * dx + tf.a * dy) / det;

  if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
  return { x: u * 100, y: v * 100 };
}

/**
 * Convert a pin on the 7-8-9 master map (0..100%) to an individual hole map coordinate (0..100%).
 * Returns null when the master pin is too far outside that hole's canvas bounds.
 */
export function masterPinToHolePin(
  courseKey: GolfCourseKey,
  holeNumber: number,
  masterPin: MapPinCoord,
  marginPercent = 18
): MapPinCoord | null {
  if (!isLightingHole(holeNumber)) return null;
  const raw = rawMasterToHolePercent(courseKey, holeNumber, masterPin);
  if (!raw) return null;

  if (
    raw.x < -marginPercent ||
    raw.x > 100 + marginPercent ||
    raw.y < -marginPercent ||
    raw.y > 100 + marginPercent
  ) {
    return null;
  }

  return clampPin(raw, 2, 98);
}

export interface DetectedMasterHoleResult {
  primaryHole: LightingHoleNumber;
  nearbyHoles: LightingHoleNumber[];
  projectedPins: Partial<Record<LightingHoleNumber, MapPinCoord>>;
}

/**
 * Given a click on the 7-8-9 master map, detect which hole (7, 8, or 9) was clicked
 * and whether the point lies right at a shared junction between 2 adjacent holes.
 */
export function detectHoleFromMasterPin(
  courseKey: GolfCourseKey,
  masterPin: MapPinCoord
): DetectedMasterHoleResult {
  const candidates: Array<{
    hole: LightingHoleNumber;
    outsideDist: number;
    centerDist: number;
    raw: { x: number; y: number };
  }> = [];

  for (const hole of [7, 8, 9] as const) {
    const raw = rawMasterToHolePercent(courseKey, hole, masterPin);
    if (!raw) continue;
    // Distance outside the core playable rectangle [10..90] x [5..95]
    const ox = raw.x < 10 ? 10 - raw.x : raw.x > 90 ? raw.x - 90 : 0;
    const oy = raw.y < 5 ? 5 - raw.y : raw.y > 95 ? raw.y - 95 : 0;
    const outsideDist = Math.hypot(ox, oy);
    const centerDist = Math.hypot((raw.x - 50) * 0.7, (raw.y - 50) * 0.5);
    candidates.push({ hole, outsideDist, centerDist, raw });
  }

  candidates.sort((a, b) => {
    if (Math.abs(a.outsideDist - b.outsideDist) > 2) return a.outsideDist - b.outsideDist;
    return a.centerDist - b.centerDist;
  });

  const primaryHole = candidates[0]?.hole ?? 7;
  const nearbyHoles: LightingHoleNumber[] = [];
  const projectedPins: Partial<Record<LightingHoleNumber, MapPinCoord>> = {};

  for (const c of candidates) {
    // A hole is considered nearby/reachable if the click is inside or within 22% margin of its cutout
    if (c.hole === primaryHole || c.outsideDist <= 22) {
      nearbyHoles.push(c.hole);
      const pin = masterPinToHolePin(courseKey, c.hole, masterPin, 24);
      if (pin) projectedPins[c.hole] = pin;
    }
  }

  return {
    primaryHole,
    nearbyHoles: nearbyHoles.sort((a, b) => a - b),
    projectedPins,
  };
}

/**
 * Resolve the display coordinate of a pole on either the master 7-8-9 map ('COURSE')
 * or an individual hole map (7, 8, 9), automatically deriving across views when only one side was pinned.
 */
export function resolvePolePinForView(
  pole: Pick<LightingPole, 'holeNumber' | 'sharedHoleNumbers' | 'courseMapPin' | 'holeMapPin' | 'holeMapPins'>,
  courseKey: GolfCourseKey,
  mapView: GolfMapView
): MapPinCoord | null {
  if (mapView === 'COURSE') {
    if (pole.courseMapPin) return pole.courseMapPin;

    // Fallback: derive master coordinate automatically from existing individual hole pin(s)
    if (isLightingHole(pole.holeNumber)) {
      const primaryHolePin = pole.holeMapPins?.[pole.holeNumber] || pole.holeMapPin;
      if (primaryHolePin) {
        return holePinToMasterPin(courseKey, pole.holeNumber, primaryHolePin);
      }
    }
    for (const sh of pole.sharedHoleNumbers || []) {
      if (isLightingHole(sh) && pole.holeMapPins?.[sh]) {
        return holePinToMasterPin(courseKey, sh, pole.holeMapPins[sh]);
      }
    }
    return null;
  }

  // Individual hole view (7 | 8 | 9)
  if (pole.holeMapPins?.[mapView]) {
    return pole.holeMapPins[mapView];
  }
  if (pole.holeNumber === mapView && pole.holeMapPin) {
    return pole.holeMapPin;
  }
  if (pole.courseMapPin) {
    return masterPinToHolePin(courseKey, mapView, pole.courseMapPin, 22);
  }
  // If pinned on another shared hole, bridge through master map
  if (isLightingHole(pole.holeNumber) && pole.holeNumber !== mapView) {
    const otherPin = pole.holeMapPins?.[pole.holeNumber] || pole.holeMapPin;
    if (otherPin) {
      const master = holePinToMasterPin(courseKey, pole.holeNumber, otherPin);
      if (master) return masterPinToHolePin(courseKey, mapView, master, 22);
    }
  }
  return null;
}

/**
 * Synchronize a pole's coordinates across BOTH the 7-8-9 master map and individual hole map(s)
 * whenever the user drops/moves a pin on any view.
 */
export function syncPolePinsFromMapClick<
  T extends Pick<LightingPole, 'holeNumber' | 'sharedHoleNumbers' | 'courseMapPin' | 'holeMapPin' | 'holeMapPins'>
>(
  pole: T,
  courseKey: GolfCourseKey,
  mapView: GolfMapView,
  clickedPin: MapPinCoord
): T {
  const safePin = clampPin(clickedPin, 2, 98);
  const nextHoleMapPins: Record<number, MapPinCoord> = { ...(pole.holeMapPins || {}) };

  const allLightingHoles = Array.from(
    new Set<LightingHoleNumber>(
      [pole.holeNumber, ...(pole.sharedHoleNumbers || [])].filter(isLightingHole)
    )
  );

  if (mapView === 'COURSE') {
    let nextHoleMapPin = pole.holeMapPin;
    for (const h of allLightingHoles) {
      const projected = masterPinToHolePin(courseKey, h, safePin, 24);
      if (projected) {
        nextHoleMapPins[h] = projected;
        if (h === pole.holeNumber) {
          nextHoleMapPin = projected;
        }
      }
    }
    return {
      ...pole,
      courseMapPin: safePin,
      holeMapPin: nextHoleMapPin,
      holeMapPins: Object.keys(nextHoleMapPins).length > 0 ? nextHoleMapPins : undefined,
    };
  }

  // Clicked on an individual hole map (7, 8, or 9)
  nextHoleMapPins[mapView] = safePin;
  const derivedMaster = holePinToMasterPin(courseKey, mapView, safePin) || pole.courseMapPin;

  // Also sync any other shared hole(s) via the master map
  if (derivedMaster) {
    for (const h of allLightingHoles) {
      if (h === mapView) continue;
      const projected = masterPinToHolePin(courseKey, h, derivedMaster, 24);
      if (projected) {
        nextHoleMapPins[h] = projected;
      }
    }
  }

  const nextPrimaryHolePin =
    pole.holeNumber === mapView
      ? safePin
      : isLightingHole(pole.holeNumber) && nextHoleMapPins[pole.holeNumber]
        ? nextHoleMapPins[pole.holeNumber]
        : pole.holeMapPin;

  return {
    ...pole,
    courseMapPin: derivedMaster,
    holeMapPin: nextPrimaryHolePin,
    holeMapPins: nextHoleMapPins,
  };
}
