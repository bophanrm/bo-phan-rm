import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultMatrixFaceForCount,
  buildSharedPolePresetFaces,
  computeFaceLampCount,
  computeTotalLampsFromFaces,
  formatFaceLayoutSummary,
  formatLightingSubLocation,
  getFaceTierCols,
  getGolfCourseMaps,
  getLampDisplayLabel,
  getLampMatrixPosition,
  getPoleHoleLabel,
  normalizeLampFaces,
  remapLampTypesForFaceChange,
  syncPoleLampStatuses,
} from '@/utils/assetHelper';
import {
  GOLF_MAP_789_TRANSFORMS,
  detectHoleFromMasterPin,
  holePinToMasterPin,
  masterPinToHolePin,
  resolvePolePinForView,
  syncPolePinsFromMapClick,
} from '@/utils/golfMapSync';
import type { LightingLampFace, LightingPole } from '@/types';

test('new 7-8-9 master maps replace 9-hole course maps while preserving individual hole maps', () => {
  assert.equal(getGolfCourseMaps('PALM')?.courseMapUrl, '/maps/golf/palm-789.png');
  assert.equal(getGolfCourseMaps('DESERT')?.courseMapUrl, '/maps/golf/desert-789.png');
  assert.equal(getGolfCourseMaps('LOTUS')?.courseMapUrl, '/maps/golf/lotus-789.png');

  assert.equal(getGolfCourseMaps('PALM')?.holeMaps[7], '/maps/golf/P7.png');
  assert.equal(getGolfCourseMaps('DESERT')?.holeMaps[8], '/maps/golf/D8.png');
  assert.equal(getGolfCourseMaps('LOTUS')?.holeMaps[9], '/maps/golf/L9.png');
});

test('2-way coordinate transforms between individual holes and 7-8-9 master maps round-trip accurately', () => {
  const courses = ['PALM', 'DESERT', 'LOTUS'] as const;
  const holes = [7, 8, 9] as const;

  for (const course of courses) {
    assert.ok(GOLF_MAP_789_TRANSFORMS[course], `Missing transform for ${course}`);
    for (const hole of holes) {
      // Sample interior points (Tee area, Fairway middle, Green area)
      const samples = [
        { x: 35, y: 85 },
        { x: 50, y: 50 },
        { x: 60, y: 20 },
      ];
      for (const sample of samples) {
        const master = holePinToMasterPin(course, hole, sample);
        assert.ok(master, `Forward transform returned null for ${course} H${hole}`);
        assert.ok(master.x >= 1 && master.x <= 99, `Master x out of range: ${master.x}`);
        assert.ok(master.y >= 1 && master.y <= 99, `Master y out of range: ${master.y}`);

        const back = masterPinToHolePin(course, hole, master);
        assert.ok(back, `Inverse transform returned null for ${course} H${hole}`);
        assert.ok(
          Math.abs(back.x - sample.x) <= 0.3 && Math.abs(back.y - sample.y) <= 0.3,
          `Round-trip drift too large for ${course} H${hole}: expected (${sample.x},${sample.y}), got (${back.x},${back.y})`
        );
      }
    }
  }
});

test('detectHoleFromMasterPin identifies clicked hole and nearby shared hole on master 7-8-9 map', () => {
  // Center of each hole on Palm, Desert, Lotus must detect itself as primaryHole
  for (const course of ['PALM', 'DESERT', 'LOTUS'] as const) {
    for (const hole of [7, 8, 9] as const) {
      const centerOnMaster = holePinToMasterPin(course, hole, { x: 50, y: 50 });
      assert.ok(centerOnMaster);
      const detected = detectHoleFromMasterPin(course, centerOnMaster);
      assert.equal(detected.primaryHole, hole, `Expected ${course} center to detect H${hole}`);
    }
  }

  // Midpoint between Palm Green 7 and Palm Tee 8 should detect one of {7,8} and suggest the other
  const palmGreen7 = holePinToMasterPin('PALM', 7, { x: 68, y: 15 })!;
  const palmTee8 = holePinToMasterPin('PALM', 8, { x: 33, y: 90 })!;
  const midGreen7Tee8 = {
    x: (palmGreen7.x + palmTee8.x) / 2,
    y: (palmGreen7.y + palmTee8.y) / 2,
  };
  const junction = detectHoleFromMasterPin('PALM', midGreen7Tee8);
  assert.ok(junction.primaryHole === 7 || junction.primaryHole === 8);
  assert.ok(
    junction.nearbyHoles.includes(7) && junction.nearbyHoles.includes(8),
    `Expected junction near Palm G7/T8 to list both 7 & 8, got ${JSON.stringify(junction)}`
  );
});

test('resolvePolePinForView and syncPolePinsFromMapClick synchronize pins automatically in both directions', () => {
  // Case A: Pole pinned only on Hole 7 auto-resolves on Master COURSE view
  const poleOnlyHole7: LightingPole = {
    id: 'p1',
    code: 'P7-F1',
    holeNumber: 7,
    zone: 'Fairway Trái',
    lampCount: 6,
    lampStatuses: syncPoleLampStatuses(6),
    holeMapPin: { x: 45, y: 55 },
  };
  const derivedCoursePin = resolvePolePinForView(poleOnlyHole7, 'PALM', 'COURSE');
  const expectedCoursePin = holePinToMasterPin('PALM', 7, { x: 45, y: 55 });
  assert.deepEqual(derivedCoursePin, expectedCoursePin);

  // Case B: Clicking on Hole 7 syncs both holeMapPin, holeMapPins[7], and courseMapPin
  const syncedFromHole = syncPolePinsFromMapClick(poleOnlyHole7, 'PALM', 7, { x: 40, y: 30 });
  assert.deepEqual(syncedFromHole.holeMapPin, { x: 40, y: 30 });
  assert.deepEqual(syncedFromHole.holeMapPins?.[7], { x: 40, y: 30 });
  assert.deepEqual(syncedFromHole.courseMapPin, holePinToMasterPin('PALM', 7, { x: 40, y: 30 }));

  // Case C: Shared Green 7 <-> Tee 8 pole pinned on Master COURSE view syncs back to both Hole 7 and Hole 8
  const palmGreen7 = holePinToMasterPin('PALM', 7, { x: 68, y: 15 })!;
  const palmTee8 = holePinToMasterPin('PALM', 8, { x: 33, y: 90 })!;
  const midPin = {
    x: Math.round(((palmGreen7.x + palmTee8.x) / 2) * 10) / 10,
    y: Math.round(((palmGreen7.y + palmTee8.y) / 2) * 10) / 10,
  };
  const sharedPole: LightingPole = {
    id: 'p-gt',
    code: 'P7/8-GT1',
    holeNumber: 7,
    sharedHoleNumbers: [8],
    zone: 'Giữa Green & Tee',
    lampCount: 12,
    lampStatuses: syncPoleLampStatuses(12),
  };
  const syncedFromMaster = syncPolePinsFromMapClick(sharedPole, 'PALM', 'COURSE', midPin);
  assert.deepEqual(syncedFromMaster.courseMapPin, midPin);
  assert.ok(syncedFromMaster.holeMapPin, 'Primary hole pin should be auto-synced from master click');
  assert.ok(syncedFromMaster.holeMapPins?.[7], 'Hole 7 pin should be synced');
  assert.ok(syncedFromMaster.holeMapPins?.[8], 'Shared Hole 8 pin should be synced');
  assert.deepEqual(resolvePolePinForView(syncedFromMaster, 'PALM', 8), syncedFromMaster.holeMapPins?.[8]);
});

test('variable bulb count per tier works cleanly and stays backward-compatible with uniform faces', () => {
  // Backward-compatible uniform face (no tierCols)
  const uniformFace: LightingLampFace = { id: 'u1', label: 'Mặt chính', rows: 2, cols: 3 };
  assert.deepEqual(getFaceTierCols(uniformFace), [3, 3]);
  assert.equal(computeFaceLampCount(uniformFace), 6);
  assert.equal(formatFaceLayoutSummary(uniformFace), '2 tầng × 3 bóng');

  // Variable tier face: Tier 1 = 4, Tier 2 = 3, Tier 3 = 2 (total = 9)
  const pyramidFace: LightingLampFace = {
    id: 'p1',
    label: 'Mặt hướng Hố 7',
    rows: 3,
    cols: 4,
    tierCols: [4, 3, 2],
  };
  assert.deepEqual(getFaceTierCols(pyramidFace), [4, 3, 2]);
  assert.equal(computeFaceLampCount(pyramidFace), 9);
  assert.equal(computeTotalLampsFromFaces([pyramidFace]), 9);
  assert.equal(formatFaceLayoutSummary(pyramidFace), '3 tầng (4-3-2 = 9 bóng)');

  const normalized = normalizeLampFaces([pyramidFace]);
  assert.deepEqual(normalized[0].tierCols, [4, 3, 2]);
  assert.equal(normalized[0].cols, 4);

  // Multi-face variable tier Green <-> Tee pole (Face 1: [4, 3] = 7, Face 2: [3, 2] = 5 -> total 12)
  const mixedPole: LightingPole = {
    id: 'p-var',
    code: 'P7/8-GT1',
    holeNumber: 7,
    sharedHoleNumbers: [8],
    zone: 'Giữa Green & Tee',
    lampCount: 12,
    lampStatuses: syncPoleLampStatuses(12),
    lampLayoutMode: 'MATRIX',
    lampFaces: [
      { id: 'f1', label: 'Mặt chiếu Green Hố 7', rows: 2, cols: 4, tierCols: [4, 3] },
      { id: 'f2', label: 'Mặt chiếu Tee Hố 8', rows: 2, cols: 3, tierCols: [3, 2] },
    ],
  };

  assert.equal(computeTotalLampsFromFaces(mixedPole.lampFaces), 12);
  assert.equal(getLampDisplayLabel(mixedPole, 1), 'Mặt chiếu Green Hố 7 · T1-1');
  assert.equal(getLampDisplayLabel(mixedPole, 4), 'Mặt chiếu Green Hố 7 · T1-4');
  assert.equal(getLampDisplayLabel(mixedPole, 5), 'Mặt chiếu Green Hố 7 · T2-1');
  assert.equal(getLampDisplayLabel(mixedPole, 7), 'Mặt chiếu Green Hố 7 · T2-3');
  assert.equal(getLampDisplayLabel(mixedPole, 8), 'Mặt chiếu Tee Hố 8 · T1-1');
  assert.equal(getLampDisplayLabel(mixedPole, 11), 'Mặt chiếu Tee Hố 8 · T2-1');
  assert.equal(getLampDisplayLabel(mixedPole, 12), 'Mặt chiếu Tee Hố 8 · T2-2');
  assert.equal(getLampMatrixPosition(mixedPole, 13), null);

  assert.equal(
    formatLightingSubLocation(7, 'P7/8-GT1', [7, 12], mixedPole),
    'Hố 7 & 8 • Trụ P7/8-GT1 • Bóng Mặt chiếu Green Hố 7 · T2-3, Mặt chiếu Tee Hố 8 · T2-2'
  );
  assert.equal(getPoleHoleLabel(mixedPole), 'Hố 7 & 8');
});

test('buildSharedPolePresetFaces creates accurate direction presets for Fairway-Fairway and Green-Tee poles', () => {
  const fwFaces = buildSharedPolePresetFaces(7, 8, 'FAIRWAY_FAIRWAY');
  assert.equal(fwFaces.length, 2);
  assert.equal(fwFaces[0].label, 'Mặt chiếu Fairway Hố 7');
  assert.equal(fwFaces[1].label, 'Mặt chiếu Fairway Hố 8');

  // Green -> Tee automatically puts Green on the lower hole (7) and Tee on the next hole (8), even if passed (8, 7)
  const gtFaces = buildSharedPolePresetFaces(8, 7, 'GREEN_TEE');
  assert.equal(gtFaces.length, 2);
  assert.equal(gtFaces[0].label, 'Mặt chiếu Green Hố 7');
  assert.equal(gtFaces[1].label, 'Mặt chiếu Tee Hố 8');

  const gfFaces = buildSharedPolePresetFaces(7, 8, 'GREEN_FAIRWAY');
  assert.equal(gfFaces.length, 2);
  assert.equal(gfFaces[0].label, 'Mặt chiếu Green Hố 7');
  assert.equal(gfFaces[1].label, 'Mặt chiếu Fairway Hố 8');
});

test('buildDefaultMatrixFaceForCount preserves exact bulb count for legacy poles', () => {
  for (const count of [1, 3, 5, 6, 7, 8, 9, 10, 12, 15]) {
    const face = buildDefaultMatrixFaceForCount('Mặt chính', count);
    assert.equal(computeFaceLampCount(face), count, `Expected exact sum ${count}`);
  }
  const seven = buildDefaultMatrixFaceForCount('Mặt hướng Hố 7', 7);
  assert.deepEqual(getFaceTierCols(seven), [4, 3]);
  assert.deepEqual(seven.tierCols, [4, 3]);
});

test('remapLampTypesForFaceChange keeps each bulb LED/Halogen aligned to its tier and position', () => {
  // Initial: Tier 1 has 3 bulbs [LED, HALOGEN, LED], Tier 2 has 3 bulbs [HALOGEN, HALOGEN, LED]
  const prevFaces: LightingLampFace[] = [{ id: 'f1', label: 'Mặt 1', rows: 2, cols: 3 }];
  const prevTypes: Array<'LED' | 'HALOGEN'> = [
    'LED',
    'HALOGEN',
    'LED',
    'HALOGEN',
    'HALOGEN',
    'LED',
  ];

  // Expand Tier 1 from 3 -> 4 bulbs; Tier 2 stays 3 bulbs
  const expandedFaces: LightingLampFace[] = [
    { id: 'f1', label: 'Mặt 1', rows: 2, cols: 4, tierCols: [4, 3] },
  ];
  const afterExpand = remapLampTypesForFaceChange(prevFaces, expandedFaces, prevTypes, 'LED 1000W');
  assert.deepEqual(afterExpand, [
    'LED',
    'HALOGEN',
    'LED',
    'LED', // newly added 4th bulb on Tier 1 inherits last bulb on Tier 1
    'HALOGEN', // Tier 2 preserved without shifting!
    'HALOGEN',
    'LED',
  ]);

  // Add Tier 3 with 2 bulbs -> inherits default LED while Tier 1 & Tier 2 stay untouched
  const addedTierFaces: LightingLampFace[] = [
    { id: 'f1', label: 'Mặt 1', rows: 3, cols: 4, tierCols: [4, 3, 2] },
  ];
  const afterAddTier = remapLampTypesForFaceChange(
    expandedFaces,
    addedTierFaces,
    afterExpand,
    'LED 1000W'
  );
  assert.deepEqual(afterAddTier, [
    'LED',
    'HALOGEN',
    'LED',
    'LED',
    'HALOGEN',
    'HALOGEN',
    'LED',
    'LED',
    'LED',
  ]);
});
